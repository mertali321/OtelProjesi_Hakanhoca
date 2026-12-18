USE OtelYonetimDB;
SET NAMES utf8mb4 COLLATE utf8mb4_turkish_ci;

-- RFID kart envanteri, oda içi anlık doluluk durumu, erişim logları ve kayıt modu ayarları.
-- Tekrar çalıştırılabilir (idempotent) MySQL 8 migrasyonu.

CREATE TABLE IF NOT EXISTS RfidKart (
    kart_id INT AUTO_INCREMENT PRIMARY KEY,
    kart_uid VARCHAR(50) NOT NULL,
    kart_tipi ENUM('OdaKarti', 'Master') NOT NULL DEFAULT 'OdaKarti',
    oda_id INT NULL,
    etiket VARCHAR(100) NULL,
    aktif_mi BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_rfid_kart_uid (kart_uid),
    KEY idx_rfid_kart_oda (oda_id),
    CONSTRAINT fk_rfid_kart_oda FOREIGN KEY (oda_id)
        REFERENCES Oda (oda_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS OdaRfidDurum (
    oda_id INT PRIMARY KEY,
    odada_mi BOOLEAN NOT NULL DEFAULT FALSE,
    aktif_konaklama_id INT NULL,
    son_kart_uid VARCHAR(50) NULL,
    son_islem_turu ENUM('Giris', 'Cikis', 'MasterGiris', 'MasterCikis') NULL,
    son_okutma_zamani DATETIME NULL,
    guncelleme_zamani TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_oda_rfid_durum_konaklama (aktif_konaklama_id),
    CONSTRAINT fk_oda_rfid_durum_oda FOREIGN KEY (oda_id)
        REFERENCES Oda (oda_id) ON DELETE CASCADE,
    CONSTRAINT fk_oda_rfid_durum_konaklama FOREIGN KEY (aktif_konaklama_id)
        REFERENCES Konaklama (konaklama_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS RfidErisimLog (
    rfid_log_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    kart_uid VARCHAR(50) NOT NULL,
    kart_id INT NULL,
    oda_id INT NULL,
    konaklama_id INT NULL,
    sonuc ENUM('ALLOW', 'DENY', 'ENROLL_CAPTURED') NOT NULL,
    aksiyon ENUM(
        'OdayaGiris',
        'OdadanCikis',
        'OtomatikCheckOut',
        'MasterErisim',
        'KayitModuYakalama',
        'Reddedildi'
    ) NOT NULL,
    detay VARCHAR(255) NOT NULL,
    okutma_zamani DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_rfid_log_okutma_zamani (okutma_zamani),
    KEY idx_rfid_log_oda_zaman (oda_id, okutma_zamani),
    KEY idx_rfid_log_uid_zaman (kart_uid, okutma_zamani),
    CONSTRAINT fk_rfid_log_kart FOREIGN KEY (kart_id)
        REFERENCES RfidKart (kart_id) ON DELETE SET NULL,
    CONSTRAINT fk_rfid_log_oda FOREIGN KEY (oda_id)
        REFERENCES Oda (oda_id) ON DELETE SET NULL,
    CONSTRAINT fk_rfid_log_konaklama FOREIGN KEY (konaklama_id)
        REFERENCES Konaklama (konaklama_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS RfidAyar (
    ayar_id TINYINT PRIMARY KEY DEFAULT 1,
    tanimlama_modu_aktif BOOLEAN NOT NULL DEFAULT FALSE,
    tanimlama_modu_bitis DATETIME NULL,
    son_yakalanan_uid VARCHAR(50) NULL,
    son_yakalanan_zaman DATETIME NULL,
    guncelleyen_kullanici_id INT NULL,
    KEY idx_rfid_ayar_kullanici (guncelleyen_kullanici_id),
    CONSTRAINT fk_rfid_ayar_kullanici FOREIGN KEY (guncelleyen_kullanici_id)
        REFERENCES Kullanici (kullanici_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

-- Idempotent başlangıç verileri
INSERT IGNORE INTO RfidKart (kart_uid, kart_tipi, oda_id, etiket, aktif_mi)
SELECT 'AC:9F:1A:06', 'OdaKarti', o.oda_id, 'Oda 201 Kartı', TRUE
FROM Oda AS o
WHERE o.oda_numarasi = '201'
LIMIT 1;

INSERT IGNORE INTO RfidKart (kart_uid, kart_tipi, oda_id, etiket, aktif_mi)
SELECT '99:99:A5:05', 'OdaKarti', o.oda_id, 'Oda 202 Kartı', TRUE
FROM Oda AS o
WHERE o.oda_numarasi = '202'
LIMIT 1;

INSERT IGNORE INTO RfidAyar (ayar_id, tanimlama_modu_aktif)
VALUES (1, FALSE);

INSERT IGNORE INTO OdaRfidDurum (oda_id, odada_mi)
SELECT oda_id, FALSE FROM Oda;
