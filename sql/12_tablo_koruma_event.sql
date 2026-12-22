USE OtelYonetimDB;
SET NAMES utf8mb4 COLLATE utf8mb4_turkish_ci;

-- MySQL'de DDL Trigger (ON DROP TABLE) yoktur ve trigger içinde CREATE TABLE yasaktır.
-- Bu dosya, MySQL 8.4 Event Scheduler (CREATE EVENT) kullanarak kritik yardımcı/uç
-- tablolar yanlışlıkla DROP TABLE ile silindiğinde uygulamanın kilitlenmemesi için
-- tabloyu boş şemasıyla 10 saniye içinde otomatik olarak yeniden oluşturur.
--
-- Not: Normal çalışmada yalnızca information_schema.TABLES kontrolü yapılır (DDL kilidi
-- oluşturmaz). Ana tablolar (Oda, Misafir, Rezervasyon, Konaklama, Kullanici, OdaTipi,
-- EkHizmet, Personel) zaten Foreign Key kısıtları ve otel_app en-az-yetki politikası
-- (DROP yetkisi yok) ile korunur.

DROP EVENT IF EXISTS ev_kritik_tablo_onarim;

DELIMITER $$

CREATE EVENT ev_kritik_tablo_onarim
ON SCHEDULE EVERY 10 SECOND
ON COMPLETION PRESERVE
ENABLE
COMMENT 'Yanlislikla DROP edilen uc tablolari bos semasiyla otomatik yeniden olusturur'
DO
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'IslemLog'
    ) THEN
        CREATE TABLE IF NOT EXISTS IslemLog (
            log_id BIGINT NOT NULL AUTO_INCREMENT,
            kullanici_id INT NULL,
            islem_turu ENUM('INSERT', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT') NOT NULL,
            etkilenen_tablo VARCHAR(50) NOT NULL,
            kayit_id INT NULL,
            islem_zamani DATETIME DEFAULT CURRENT_TIMESTAMP,
            ip_adresi VARCHAR(45) NULL,
            yapilan_islem_detayi TEXT NOT NULL,
            PRIMARY KEY (log_id),
            KEY idx_islem_log_kullanici (kullanici_id),
            CONSTRAINT fk_islem_log_kullanici FOREIGN KEY (kullanici_id)
                REFERENCES Kullanici (kullanici_id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

        INSERT INTO IslemLog (kullanici_id, islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
        VALUES (
            NULL,
            'INSERT',
            'IslemLog',
            NULL,
            JSON_OBJECT(
                'olay', 'tablo_otomatik_onarildi',
                'tablo', 'IslemLog',
                'kaynak', 'ev_kritik_tablo_onarim'
            )
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'TemizlikKaydi'
    ) THEN
        CREATE TABLE IF NOT EXISTS TemizlikKaydi (
            temizlik_id INT NOT NULL AUTO_INCREMENT,
            oda_id INT NOT NULL,
            personel_id INT NOT NULL,
            baslangic_zamani DATETIME NOT NULL,
            bitis_zamani DATETIME NULL,
            durum ENUM('Basladi', 'Tamamlandi', 'Denetlendi') DEFAULT 'Basladi',
            temizlendimi TINYINT(1) DEFAULT 1,
            eksik_hasar_notu TEXT NULL,
            PRIMARY KEY (temizlik_id),
            KEY idx_temizlik_oda (oda_id),
            KEY idx_temizlik_personel (personel_id),
            CONSTRAINT fk_temizlik_oda FOREIGN KEY (oda_id) REFERENCES Oda (oda_id),
            CONSTRAINT fk_temizlik_personel FOREIGN KEY (personel_id) REFERENCES Personel (personel_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

        INSERT INTO IslemLog (kullanici_id, islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
        VALUES (
            NULL,
            'INSERT',
            'TemizlikKaydi',
            NULL,
            JSON_OBJECT(
                'olay', 'tablo_otomatik_onarildi',
                'tablo', 'TemizlikKaydi',
                'kaynak', 'ev_kritik_tablo_onarim'
            )
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'SezonFiyati'
    ) THEN
        CREATE TABLE IF NOT EXISTS SezonFiyati (
            sezon_fiyati_id INT NOT NULL AUTO_INCREMENT,
            oda_tipi_id INT NOT NULL,
            sezon_adi VARCHAR(50) NOT NULL,
            baslangic_tarihi DATE NOT NULL,
            bitis_tarihi DATE NOT NULL,
            gecelik_fiyat DECIMAL(10, 2) NOT NULL,
            para_birimi VARCHAR(10) DEFAULT 'TRY',
            PRIMARY KEY (sezon_fiyati_id),
            KEY idx_sezon_oda_tipi (oda_tipi_id),
            CONSTRAINT fk_sezon_oda_tipi FOREIGN KEY (oda_tipi_id)
                REFERENCES OdaTipi (oda_tipi_id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

        INSERT INTO IslemLog (kullanici_id, islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
        VALUES (
            NULL,
            'INSERT',
            'SezonFiyati',
            NULL,
            JSON_OBJECT(
                'olay', 'tablo_otomatik_onarildi',
                'tablo', 'SezonFiyati',
                'kaynak', 'ev_kritik_tablo_onarim'
            )
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'OdaTipiUcretsizHizmet'
    ) THEN
        CREATE TABLE IF NOT EXISTS OdaTipiUcretsizHizmet (
            oda_tipi_id INT NOT NULL,
            hizmet_id INT NOT NULL,
            PRIMARY KEY (oda_tipi_id, hizmet_id),
            KEY fk_otuh_hizmet (hizmet_id),
            CONSTRAINT fk_otuh_oda_tipi FOREIGN KEY (oda_tipi_id)
                REFERENCES OdaTipi (oda_tipi_id) ON DELETE CASCADE,
            CONSTRAINT fk_otuh_hizmet FOREIGN KEY (hizmet_id)
                REFERENCES EkHizmet (hizmet_id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

        INSERT INTO IslemLog (kullanici_id, islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
        VALUES (
            NULL,
            'INSERT',
            'OdaTipiUcretsizHizmet',
            NULL,
            JSON_OBJECT(
                'olay', 'tablo_otomatik_onarildi',
                'tablo', 'OdaTipiUcretsizHizmet',
                'kaynak', 'ev_kritik_tablo_onarim'
            )
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'RezervasyonOdaTalebi'
    ) THEN
        CREATE TABLE IF NOT EXISTS RezervasyonOdaTalebi (
            rezervasyon_id INT NOT NULL,
            oda_tipi_id INT NOT NULL,
            PRIMARY KEY (rezervasyon_id),
            KEY idx_rot_oda_tipi (oda_tipi_id),
            CONSTRAINT fk_rot_rezervasyon FOREIGN KEY (rezervasyon_id)
                REFERENCES Rezervasyon (rezervasyon_id) ON DELETE CASCADE,
            CONSTRAINT fk_rot_oda_tipi FOREIGN KEY (oda_tipi_id)
                REFERENCES OdaTipi (oda_tipi_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

        INSERT INTO IslemLog (kullanici_id, islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
        VALUES (
            NULL,
            'INSERT',
            'RezervasyonOdaTalebi',
            NULL,
            JSON_OBJECT(
                'olay', 'tablo_otomatik_onarildi',
                'tablo', 'RezervasyonOdaTalebi',
                'kaynak', 'ev_kritik_tablo_onarim'
            )
        );
    END IF;
END$$

DELIMITER ;
