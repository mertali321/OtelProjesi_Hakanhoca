USE OtelYonetimDB;
SET NAMES utf8mb4 COLLATE utf8mb4_turkish_ci;

-- Şema yükseltmesi SQL09 sonrasında uygulanır. Demo katalog verisi SQL11'de tutulur.
-- Kademeli kilit: ilk 5 dk yalnız 1 kişi; ödenmeden sitede beklenirse her 5 dk'da
-- izin verilen bakan kotası 1 artar (1 -> 2 -> 3 -> 4 ...). Müşteri sayfayı kapatırsa
-- 45 sn içinde aktif bakan listesinden düşer ve kota/bakan sayısı kendiliğinden azalır.
CREATE TABLE IF NOT EXISTS OdaTipiUcretsizHizmet (
    oda_tipi_id INT NOT NULL,
    hizmet_id INT NOT NULL,
    PRIMARY KEY (oda_tipi_id, hizmet_id),
    CONSTRAINT fk_otuh_oda_tipi FOREIGN KEY (oda_tipi_id)
        REFERENCES OdaTipi (oda_tipi_id) ON DELETE CASCADE,
    CONSTRAINT fk_otuh_hizmet FOREIGN KEY (hizmet_id)
        REFERENCES EkHizmet (hizmet_id) ON DELETE CASCADE
) ENGINE=InnoDB;

DROP PROCEDURE IF EXISTS sp_mig_10_kampanya_ve_kilit;

DELIMITER $$

CREATE PROCEDURE sp_mig_10_kampanya_ve_kilit()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'odatipi'
          AND LOWER(COLUMN_NAME) = 'kampanya_etiketi'
    ) THEN
        ALTER TABLE OdaTipi
            ADD COLUMN kampanya_etiketi VARCHAR(80) NULL AFTER varsayilan_fiyat;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'rezervasyontutma'
          AND LOWER(COLUMN_NAME) = 'baslangic_zamani'
    ) THEN
        ALTER TABLE RezervasyonTutma
            ADD COLUMN baslangic_zamani DATETIME(6) NULL AFTER toplam_tutar;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'rezervasyontutma'
          AND LOWER(COLUMN_NAME) = 'son_gorulme_zamani'
    ) THEN
        ALTER TABLE RezervasyonTutma
            ADD COLUMN son_gorulme_zamani DATETIME(6) NULL AFTER bitis_zamani;
    END IF;

    -- SQL09 tutmalarının bitiş zamanı zaten UTC'dir; eksik alanlar UTC olarak tamamlanır.
    UPDATE RezervasyonTutma
    SET baslangic_zamani = bitis_zamani - INTERVAL 5 MINUTE
    WHERE baslangic_zamani IS NULL;

    UPDATE RezervasyonTutma
    SET son_gorulme_zamani = baslangic_zamani
    WHERE son_gorulme_zamani IS NULL;

    ALTER TABLE RezervasyonTutma
        MODIFY COLUMN baslangic_zamani DATETIME(6) NOT NULL,
        MODIFY COLUMN son_gorulme_zamani DATETIME(6) NOT NULL;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'rezervasyontutma'
          AND LOWER(INDEX_NAME) = 'idx_tutma_kademeli_kilit'
    ) THEN
        ALTER TABLE RezervasyonTutma
            ADD INDEX idx_tutma_kademeli_kilit (
                oda_id, rezervasyon_id, birakilma_zamani,
                son_gorulme_zamani, baslangic_zamani
            );
    END IF;
END$$

DELIMITER ;

CALL sp_mig_10_kampanya_ve_kilit();
DROP PROCEDURE IF EXISTS sp_mig_10_kampanya_ve_kilit;

-- Veritabanı güvenliği: sıfır/negatif ödeme ve kapalı konaklamaya ek hizmet engeli
DROP TRIGGER IF EXISTS trg_odeme_tutar_kontrol_bi;
DROP TRIGGER IF EXISTS trg_odeme_tutar_kontrol_bu;
DROP TRIGGER IF EXISTS trg_konaklama_hizmeti_kapali_bi;

DELIMITER $$

CREATE TRIGGER trg_odeme_tutar_kontrol_bi
BEFORE INSERT ON Odeme FOR EACH ROW
BEGIN
    IF NEW.tutar IS NULL OR NEW.tutar <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ödeme tutarı sıfırdan büyük olmalıdır.';
    END IF;
END$$

CREATE TRIGGER trg_odeme_tutar_kontrol_bu
BEFORE UPDATE ON Odeme FOR EACH ROW
BEGIN
    IF NEW.tutar IS NULL OR NEW.tutar <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ödeme tutarı sıfırdan büyük olmalıdır.';
    END IF;
END$$

CREATE TRIGGER trg_konaklama_hizmeti_kapali_bi
BEFORE INSERT ON KonaklamaHizmeti FOR EACH ROW
BEGIN
    DECLARE v_durum VARCHAR(20);
    DECLARE v_cikis DATETIME;

    SELECT durum, fiili_cikis_zamani INTO v_durum, v_cikis
    FROM Konaklama
    WHERE konaklama_id = NEW.konaklama_id
    FOR SHARE;

    IF v_cikis IS NOT NULL OR v_durum <=> 'Ayrildi' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Kapanmış konaklamaya ek hizmet eklenemez.';
    END IF;
END$$

DELIMITER ;

-- Aktif ödeme bekleyen ve kademeli ortak havuzdaki tutmaların görünümü.
-- Yarı-açık tarih örtüşmesi kullanır; müşteri sitede kaldığı sürece (45 sn heartbeat)
-- aktif sayılır ve en eski aktif tutmadan geçen her 5 dakikada kota +1 artar.
CREATE OR REPLACE VIEW vw_secili_odeme_bekleyen_odalar AS
WITH aktif_tutmalar AS (
    SELECT tutma_id, oda_id, misafir_id, giris_tarihi, cikis_tarihi,
           toplam_tutar, baslangic_zamani, bitis_zamani, son_gorulme_zamani
    FROM RezervasyonTutma
    WHERE rezervasyon_id IS NULL
      AND birakilma_zamani IS NULL
      AND (
          bitis_zamani > UTC_TIMESTAMP(6)
          OR son_gorulme_zamani > UTC_TIMESTAMP(6) - INTERVAL 45 SECOND
      )
), sayilan_tutmalar AS (
    SELECT a.*,
           (
               SELECT COUNT(*) FROM aktif_tutmalar AS diger
               WHERE diger.oda_id = a.oda_id
                 AND diger.giris_tarihi < a.cikis_tarihi
                 AND diger.cikis_tarihi > a.giris_tarihi
           ) AS odadaki_aktif_bakan_sayisi,
           (
               SELECT MIN(diger.baslangic_zamani) FROM aktif_tutmalar AS diger
               WHERE diger.oda_id = a.oda_id
                 AND diger.giris_tarihi < a.cikis_tarihi
                 AND diger.cikis_tarihi > a.giris_tarihi
           ) AS en_eski_baslangic
    FROM aktif_tutmalar AS a
)
SELECT a.tutma_id, a.oda_id, o.oda_numarasi, ot.oda_tipi_id, ot.tip_adi,
       a.misafir_id, m.ad, m.soyad, a.giris_tarihi, a.cikis_tarihi, a.toplam_tutar,
       a.baslangic_zamani, a.bitis_zamani, a.son_gorulme_zamani,
       GREATEST(0, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(6), a.bitis_zamani)) AS kalan_tekil_saniye,
       a.odadaki_aktif_bakan_sayisi,
       1 + FLOOR(GREATEST(0, TIMESTAMPDIFF(SECOND, a.en_eski_baslangic, UTC_TIMESTAMP(6))) / 300) AS izin_verilen_bakan_kotasi,
       CASE
           WHEN a.bitis_zamani > UTC_TIMESTAMP(6) AND a.odadaki_aktif_bakan_sayisi = 1
               THEN 'Secildi_OdemeBekliyor'
           ELSE 'Kademeli_OrtakHavuz'
       END AS kilit_durumu
FROM sayilan_tutmalar AS a
JOIN Oda AS o ON o.oda_id = a.oda_id
JOIN OdaTipi AS ot ON ot.oda_tipi_id = o.oda_tipi_id
JOIN Misafir AS m ON m.misafir_id = a.misafir_id;
