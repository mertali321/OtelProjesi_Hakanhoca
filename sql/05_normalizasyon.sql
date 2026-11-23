USE OtelYonetimDB;
SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS otel_yukseltme_kontrolu;

DELIMITER $$
CREATE PROCEDURE otel_yukseltme_kontrolu()
BEGIN
    IF EXISTS (
        SELECT 1 FROM KonaklamaHizmetleri WHERE toplam_tutar <> COALESCE(adet, 1) * birim_fiyat
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Önce hesapla uyuşmayan eski hizmet toplamlarını kontrol edin.';
    END IF;

    IF EXISTS (
        SELECT oda_id FROM Konaklama
        WHERE fiili_cikis_zamani IS NULL AND COALESCE(durum, 'DevamEdiyor') <> 'Ayrildi'
        GROUP BY oda_id HAVING COUNT(*) > 1
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Önce aynı odadaki mükerrer açık konaklamaları düzeltin.';
    END IF;
END$$
DELIMITER ;

CALL otel_yukseltme_kontrolu();
DROP PROCEDURE otel_yukseltme_kontrolu;

DROP TRIGGER IF EXISTS rezervasyon_cakisma_insert;
DROP TRIGGER IF EXISTS rezervasyon_cakisma_update;
DROP TRIGGER IF EXISTS trg_rezervasyon_log_ai;
DROP TRIGGER IF EXISTS trg_rezervasyon_log_au;
DROP TRIGGER IF EXISTS trg_rezervasyon_log_ad;
DROP TRIGGER IF EXISTS trg_odeme_log_ai;
DROP TRIGGER IF EXISTS trg_odeme_log_au;
DROP TRIGGER IF EXISTS trg_odeme_log_ad;

CREATE TABLE IF NOT EXISTS RezervasyonOdaTalebi (
    rezervasyon_id INT PRIMARY KEY,
    oda_tipi_id INT NOT NULL,
    FOREIGN KEY (rezervasyon_id) REFERENCES Rezervasyon (rezervasyon_id) ON DELETE CASCADE,
    FOREIGN KEY (oda_tipi_id) REFERENCES OdaTipi (oda_tipi_id)
) ENGINE=InnoDB;

-- Yalnızca oda atanmamış eski kayıtlardaki tip bilgisini taşı.
INSERT INTO RezervasyonOdaTalebi (rezervasyon_id, oda_tipi_id)
SELECT rezervasyon_id, oda_tipi_id FROM Rezervasyon WHERE oda_id IS NULL;

SELECT CONSTRAINT_NAME INTO @otel_eski_tip_fk
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'rezervasyon'
  AND COLUMN_NAME = 'oda_tipi_id' AND LOWER(REFERENCED_TABLE_NAME) = 'odatipi';

SET @otel_ddl = CONCAT(
    'ALTER TABLE Rezervasyon DROP FOREIGN KEY fk_rezervasyon_oda, DROP FOREIGN KEY `',
    @otel_eski_tip_fk,
    '`, DROP COLUMN oda_tipi_id, ADD CONSTRAINT fk_rezervasyon_oda_id FOREIGN KEY (oda_id) REFERENCES Oda(oda_id)'
);
PREPARE otel_ddl_stmt FROM @otel_ddl;
EXECUTE otel_ddl_stmt;
DEALLOCATE PREPARE otel_ddl_stmt;

ALTER TABLE Oda DROP INDEX uq_oda_tip;
ALTER TABLE Misafir ADD INDEX idx_misafir_email (email);

ALTER TABLE Konaklama ADD UNIQUE INDEX uq_konaklama_aktif_oda
    ((CASE WHEN fiili_cikis_zamani IS NULL AND COALESCE(durum, 'DevamEdiyor') <> 'Ayrildi' THEN oda_id END));

RENAME TABLE EkHizmetler TO EkHizmet, KonaklamaHizmetleri TO KonaklamaHizmeti, IslemLogu TO IslemLog;

ALTER TABLE KonaklamaHizmeti
    DROP COLUMN toplam_tutar,
    ADD COLUMN toplam_tutar DECIMAL(20, 2)
        GENERATED ALWAYS AS (COALESCE(adet, 1) * birim_fiyat) VIRTUAL AFTER birim_fiyat;
