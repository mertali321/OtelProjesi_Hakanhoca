USE OtelYonetimDB;
SET NAMES utf8mb4 COLLATE utf8mb4_turkish_ci;

-- Şema yükseltmesi SQL09 sonrasında uygulanır. Demo katalog değişiklikleri SQL11'de tutulur.
-- Tutma süresini yalnız bitis_zamani belirler. Heartbeat bu süreyi uzatmaz.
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

    -- Önce nullable eklemek, eski satırlara migration anındaki yerel zamanı yazmayı önler.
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

    -- SQL09 tutmalarının bitiş zamanı zaten UTC'dir. Bu alan değiştirilmez.
    -- Kesintiden sonra yeniden çalıştırma yalnız eksik yeni alanları tamamlar.
    UPDATE RezervasyonTutma
    SET baslangic_zamani = bitis_zamani - INTERVAL 5 MINUTE
    WHERE baslangic_zamani IS NULL;

    UPDATE RezervasyonTutma
    SET son_gorulme_zamani = baslangic_zamani
    WHERE son_gorulme_zamani IS NULL;

    -- Uygulama iki alanı da UTC_TIMESTAMP(6) ile açıkça yazar. Yerel saat default'u yoktur.
    ALTER TABLE RezervasyonTutma
        MODIFY COLUMN baslangic_zamani DATETIME(6) NOT NULL,
        MODIFY COLUMN son_gorulme_zamani DATETIME(6) NOT NULL;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'rezervasyontutma'
          AND LOWER(INDEX_NAME) = 'idx_tutma_aktif_aralik'
    ) THEN
        ALTER TABLE RezervasyonTutma
            ADD INDEX idx_tutma_aktif_aralik (
                oda_id, rezervasyon_id, birakilma_zamani,
                bitis_zamani, giris_tarihi, cikis_tarihi
            );
    END IF;
END$$

DELIMITER ;

CALL sp_mig_10_kampanya_ve_kilit();
DROP PROCEDURE sp_mig_10_kampanya_ve_kilit;

-- Her tutmanın sayacı, aynı odada kendi tarihleriyle kesişen aktif tutmaları sayar.
-- Çıkış ve sonraki giriş aynı gün olabilir. Süresi dolan kayıt heartbeat ile geri dönmez.
CREATE OR REPLACE VIEW vw_secili_odeme_bekleyen_odalar AS
WITH aktif_tutmalar AS (
    SELECT tutma_id, oda_id, misafir_id, giris_tarihi, cikis_tarihi,
           toplam_tutar, baslangic_zamani, bitis_zamani, son_gorulme_zamani
    FROM RezervasyonTutma
    WHERE rezervasyon_id IS NULL AND birakilma_zamani IS NULL
      AND bitis_zamani > UTC_TIMESTAMP(6)
), sayilan_tutmalar AS (
    SELECT a.*,
           (
               SELECT COUNT(*) FROM aktif_tutmalar AS diger
               WHERE diger.oda_id = a.oda_id
                 AND diger.giris_tarihi < a.cikis_tarihi
                 AND diger.cikis_tarihi > a.giris_tarihi
           ) AS odadaki_aktif_bakan_sayisi
    FROM aktif_tutmalar AS a
)
SELECT a.tutma_id, a.oda_id, o.oda_numarasi, ot.oda_tipi_id, ot.tip_adi,
       a.misafir_id, m.ad, m.soyad, a.giris_tarihi, a.cikis_tarihi, a.toplam_tutar,
       a.baslangic_zamani, a.bitis_zamani, a.son_gorulme_zamani,
       GREATEST(0, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(6), a.bitis_zamani)) AS kalan_tekil_saniye,
       a.odadaki_aktif_bakan_sayisi,
       1 AS izin_verilen_bakan_kotasi,
       CASE WHEN a.odadaki_aktif_bakan_sayisi = 1 THEN 'Secildi_OdemeBekliyor'
            ELSE 'Cakisan_Tutma' END AS kilit_durumu
FROM sayilan_tutmalar AS a
JOIN Oda AS o ON o.oda_id = a.oda_id
JOIN OdaTipi AS ot ON ot.oda_tipi_id = o.oda_tipi_id
JOIN Misafir AS m ON m.misafir_id = a.misafir_id;
