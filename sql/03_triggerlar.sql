USE OtelYonetimDB;
SET NAMES utf8mb4;

DROP TRIGGER IF EXISTS rezervasyon_cakisma_insert;
DROP TRIGGER IF EXISTS rezervasyon_cakisma_update;
DROP TRIGGER IF EXISTS konaklama_oda_insert;
DROP TRIGGER IF EXISTS konaklama_oda_update;

DELIMITER $$

CREATE TRIGGER rezervasyon_cakisma_insert
BEFORE INSERT ON Rezervasyon
FOR EACH ROW
BEGIN
    DECLARE kilitli_oda INT;
    DECLARE cakisma INT DEFAULT 0;

    IF NEW.giris_tarihi >= NEW.cikis_tarihi THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Çıkış tarihi giriş tarihinden sonra olmalı.';
    END IF;

    IF NEW.oda_id IS NOT NULL AND COALESCE(NEW.durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi') THEN
        -- Aynı oda için eşzamanlı rezervasyonları sıraya al.
        SELECT oda_id INTO kilitli_oda FROM Oda WHERE oda_id = NEW.oda_id FOR UPDATE;

        SELECT COUNT(*) INTO cakisma
        FROM Rezervasyon
        WHERE oda_id = NEW.oda_id
          AND COALESCE(durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi')
          AND giris_tarihi < NEW.cikis_tarihi
          AND cikis_tarihi > NEW.giris_tarihi
        FOR SHARE;

        IF cakisma > 0 THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Oda bu tarihlerde rezerve edilmiş.';
        END IF;
    END IF;
END$$

CREATE TRIGGER rezervasyon_cakisma_update
BEFORE UPDATE ON Rezervasyon
FOR EACH ROW
BEGIN
    DECLARE kilitli_oda INT;
    DECLARE cakisma INT DEFAULT 0;

    IF NEW.giris_tarihi >= NEW.cikis_tarihi THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Çıkış tarihi giriş tarihinden sonra olmalı.';
    END IF;

    IF NEW.oda_id IS NOT NULL AND COALESCE(NEW.durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi') THEN
        SELECT oda_id INTO kilitli_oda FROM Oda WHERE oda_id = NEW.oda_id FOR UPDATE;

        SELECT COUNT(*) INTO cakisma
        FROM Rezervasyon
        WHERE oda_id = NEW.oda_id
          AND rezervasyon_id <> OLD.rezervasyon_id
          AND COALESCE(durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi')
          AND giris_tarihi < NEW.cikis_tarihi
          AND cikis_tarihi > NEW.giris_tarihi
        FOR SHARE;

        IF cakisma > 0 THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Oda bu tarihlerde rezerve edilmiş.';
        END IF;
    END IF;
END$$

CREATE TRIGGER konaklama_oda_insert
AFTER INSERT ON Konaklama
FOR EACH ROW
BEGIN
    IF NEW.fiili_cikis_zamani IS NULL AND NOT (NEW.durum <=> 'Ayrildi') THEN
        UPDATE Oda SET durum = 'Dolu' WHERE oda_id = NEW.oda_id AND durum = 'Bos';

        IF ROW_COUNT() = 0 THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Giriş için oda boş olmalı.';
        END IF;
    END IF;
END$$

CREATE TRIGGER konaklama_oda_update
AFTER UPDATE ON Konaklama
FOR EACH ROW
BEGIN
    DECLARE eski_aktif BOOLEAN;
    DECLARE yeni_aktif BOOLEAN;

    SET eski_aktif = OLD.fiili_cikis_zamani IS NULL AND NOT (OLD.durum <=> 'Ayrildi');
    SET yeni_aktif = NEW.fiili_cikis_zamani IS NULL AND NOT (NEW.durum <=> 'Ayrildi');

    IF yeni_aktif AND (NOT eski_aktif OR NEW.oda_id <> OLD.oda_id) THEN
        UPDATE Oda SET durum = 'Dolu' WHERE oda_id = NEW.oda_id AND durum = 'Bos';

        IF ROW_COUNT() = 0 THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Giriş için oda boş olmalı.';
        END IF;
    END IF;

    IF eski_aktif AND (NOT yeni_aktif OR NEW.oda_id <> OLD.oda_id) THEN
        UPDATE Oda SET durum = 'Temizlikte' WHERE oda_id = OLD.oda_id;
    END IF;
END$$

DELIMITER ;
