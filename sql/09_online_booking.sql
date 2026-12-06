USE OtelYonetimDB;
SET NAMES utf8mb4;

-- 01–08 dosyalarının ardından uygulanır. DATETIME alanlarındaki UTC değerleri
-- uygulama UTC_TIMESTAMP(6) ile yazar. Oturumun yerel saat dilimine bağlı değildir.
CREATE TABLE IF NOT EXISTS RezervasyonTutma (
    tutma_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    misafir_id INT NOT NULL,
    oda_id INT NOT NULL,
    giris_tarihi DATE NOT NULL,
    cikis_tarihi DATE NOT NULL,
    yetiskin_sayisi INT NOT NULL,
    cocuk_sayisi INT NOT NULL DEFAULT 0,
    oda_tutari DECIMAL(10, 2) NOT NULL,
    toplam_tutar DECIMAL(10, 2) NOT NULL,
    bitis_zamani DATETIME(6) NOT NULL,
    birakilma_zamani DATETIME(6) NULL,
    rezervasyon_id INT NULL,
    UNIQUE INDEX uq_tutma_rezervasyon (rezervasyon_id),
    INDEX idx_tutma_oda_tarih_bitis (oda_id, giris_tarihi, cikis_tarihi, bitis_zamani),
    INDEX idx_tutma_misafir_uygunluk (misafir_id, rezervasyon_id, birakilma_zamani, bitis_zamani),
    CONSTRAINT fk_tutma_misafir FOREIGN KEY (misafir_id)
        REFERENCES Misafir (misafir_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_tutma_oda FOREIGN KEY (oda_id)
        REFERENCES Oda (oda_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_tutma_rezervasyon FOREIGN KEY (rezervasyon_id)
        REFERENCES Rezervasyon (rezervasyon_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT chk_tutma_tarihler CHECK (giris_tarihi < cikis_tarihi),
    CONSTRAINT chk_tutma_kisiler CHECK (yetiskin_sayisi >= 1 AND cocuk_sayisi >= 0),
    CONSTRAINT chk_tutma_tutarlar CHECK (oda_tutari >= 0 AND toplam_tutar >= oda_tutari)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS RezervasyonTutmaHizmeti (
    tutma_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    hizmet_id INT NOT NULL,
    adet INT NOT NULL,
    birim_fiyat DECIMAL(10, 2) NOT NULL,
    PRIMARY KEY (tutma_id, hizmet_id),
    CONSTRAINT fk_tutma_hizmeti_tutma FOREIGN KEY (tutma_id)
        REFERENCES RezervasyonTutma (tutma_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_tutma_hizmeti_hizmet FOREIGN KEY (hizmet_id)
        REFERENCES EkHizmet (hizmet_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT chk_tutma_hizmeti_adet CHECK (adet >= 1),
    CONSTRAINT chk_tutma_hizmeti_fiyat CHECK (birim_fiyat >= 0)
) ENGINE=InnoDB;

-- Onaylanan tutma fiyat ve hizmet geçmişidir. Silinmesi veya değiştirilmesi
-- sonradan yapılan fiyat güncellemelerinin eski faturayı etkilemesine yol açar.
DROP TRIGGER IF EXISTS tutma_onayli_guncelleme;
DROP TRIGGER IF EXISTS tutma_onayli_silme;
DROP TRIGGER IF EXISTS tutma_hizmeti_onayli_ekleme;
DROP TRIGGER IF EXISTS tutma_hizmeti_onayli_guncelleme;
DROP TRIGGER IF EXISTS tutma_hizmeti_onayli_silme;

DELIMITER $$

CREATE TRIGGER tutma_onayli_guncelleme
BEFORE UPDATE ON RezervasyonTutma FOR EACH ROW
BEGIN
    IF OLD.rezervasyon_id IS NOT NULL AND (
        NOT (NEW.tutma_id <=> OLD.tutma_id)
        OR NOT (NEW.misafir_id <=> OLD.misafir_id)
        OR NOT (NEW.oda_id <=> OLD.oda_id)
        OR NOT (NEW.giris_tarihi <=> OLD.giris_tarihi)
        OR NOT (NEW.cikis_tarihi <=> OLD.cikis_tarihi)
        OR NOT (NEW.yetiskin_sayisi <=> OLD.yetiskin_sayisi)
        OR NOT (NEW.cocuk_sayisi <=> OLD.cocuk_sayisi)
        OR NOT (NEW.oda_tutari <=> OLD.oda_tutari)
        OR NOT (NEW.toplam_tutar <=> OLD.toplam_tutar)
        OR NOT (NEW.bitis_zamani <=> OLD.bitis_zamani)
        OR NOT (NEW.birakilma_zamani <=> OLD.birakilma_zamani)
        OR NOT (NEW.rezervasyon_id <=> OLD.rezervasyon_id)
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Onaylanmış rezervasyon tutma kaydı değiştirilemez.';
    END IF;
END$$

CREATE TRIGGER tutma_onayli_silme
BEFORE DELETE ON RezervasyonTutma FOR EACH ROW
BEGIN
    IF OLD.rezervasyon_id IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Onaylanmış rezervasyon tutma kaydı silinemez.';
    END IF;
END$$

CREATE TRIGGER tutma_hizmeti_onayli_ekleme
BEFORE INSERT ON RezervasyonTutmaHizmeti FOR EACH ROW
BEGIN
    DECLARE v_rezervasyon_id INT;
    SELECT rezervasyon_id INTO v_rezervasyon_id
    FROM RezervasyonTutma WHERE tutma_id = NEW.tutma_id FOR SHARE;
    IF v_rezervasyon_id IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Onaylanmış tutmaya hizmet eklenemez.';
    END IF;
END$$

CREATE TRIGGER tutma_hizmeti_onayli_guncelleme
BEFORE UPDATE ON RezervasyonTutmaHizmeti FOR EACH ROW
BEGIN
    DECLARE v_eski_rezervasyon_id INT;
    DECLARE v_yeni_rezervasyon_id INT;
    SELECT rezervasyon_id INTO v_eski_rezervasyon_id
    FROM RezervasyonTutma WHERE tutma_id = OLD.tutma_id FOR SHARE;
    SELECT rezervasyon_id INTO v_yeni_rezervasyon_id
    FROM RezervasyonTutma WHERE tutma_id = NEW.tutma_id FOR SHARE;
    IF v_eski_rezervasyon_id IS NOT NULL OR v_yeni_rezervasyon_id IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Onaylanmış tutmanın hizmetleri değiştirilemez.';
    END IF;
END$$

CREATE TRIGGER tutma_hizmeti_onayli_silme
BEFORE DELETE ON RezervasyonTutmaHizmeti FOR EACH ROW
BEGIN
    DECLARE v_rezervasyon_id INT;
    SELECT rezervasyon_id INTO v_rezervasyon_id
    FROM RezervasyonTutma WHERE tutma_id = OLD.tutma_id FOR SHARE;
    IF v_rezervasyon_id IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Onaylanmış tutmanın hizmetleri silinemez.';
    END IF;
END$$

DELIMITER ;

-- MySQL, prosedür gövdesini ALTER ile değiştiremez. Bu bölüm bakım sırasında
-- çalıştırılır. DROP sonrası prosedüre özel EXECUTE yetkileri yeniden verilir
-- (temiz Docker kurulumunda mysql-init.sh bunu bütün importlardan sonra yapar).
DROP PROCEDURE IF EXISTS sp_konaklama_hesapla;

DELIMITER $$

CREATE PROCEDURE sp_konaklama_hesapla(
    IN p_konaklama_id INT, IN p_cikis_zamani DATETIME,
    OUT p_gece_sayisi INT, OUT p_oda_tutari DECIMAL(14, 2), OUT p_hizmet_tutari DECIMAL(14, 2)
)
READS SQL DATA
BEGIN
    DECLARE v_oda_tipi_id INT;
    DECLARE v_giris_zamani DATETIME;
    DECLARE v_cikis_zamani DATETIME;
    DECLARE v_cikis_tarihi DATE;
    DECLARE v_sabit_oda_tutari DECIMAL(10, 2);

    SELECT o.oda_tipi_id, k.fiili_giris_zamani,
           COALESCE(k.fiili_cikis_zamani, p_cikis_zamani, GREATEST(CURRENT_TIMESTAMP, k.fiili_giris_zamani)),
           t.oda_tutari
    INTO v_oda_tipi_id, v_giris_zamani, v_cikis_zamani, v_sabit_oda_tutari
    FROM Konaklama AS k
    JOIN Oda AS o ON o.oda_id = k.oda_id
    LEFT JOIN RezervasyonTutma AS t ON t.rezervasyon_id = k.rezervasyon_id
    WHERE k.konaklama_id = p_konaklama_id;

    IF v_giris_zamani IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Konaklama bulunamadı.';
    END IF;
    IF v_cikis_zamani < v_giris_zamani THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Çıkış zamanı girişten önce olamaz.';
    END IF;

    SET v_cikis_tarihi = GREATEST(DATE(v_cikis_zamani), DATE(v_giris_zamani) + INTERVAL 1 DAY);
    SET p_gece_sayisi = DATEDIFF(v_cikis_tarihi, DATE(v_giris_zamani));

    -- Sabit tutar varsa güncel fiyat fonksiyonu çağrılmaz. Eski rezervasyonlar
    -- ve rezervasyonsuz konaklamalar mevcut hesaplama yolunu kullanır.
    IF v_sabit_oda_tutari IS NOT NULL THEN
        SET p_oda_tutari = v_sabit_oda_tutari;
    ELSE
        SET p_oda_tutari = fn_oda_tutari(v_oda_tipi_id, DATE(v_giris_zamani), v_cikis_tarihi);
    END IF;

    -- Onaylanan paketin hizmetleri check-in sırasında KonaklamaHizmeti'ne
    -- kopyalanır. Burada yalnızca bu tablo toplanır, aynı hizmet iki kez sayılmaz.
    SELECT COALESCE(SUM(toplam_tutar), 0) INTO p_hizmet_tutari
    FROM KonaklamaHizmeti
    WHERE konaklama_id = p_konaklama_id
    FOR SHARE;
END$$

DELIMITER ;
