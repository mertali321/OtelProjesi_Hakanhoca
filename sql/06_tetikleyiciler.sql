USE OtelYonetimDB;
SET NAMES utf8mb4;

DROP TRIGGER IF EXISTS rezervasyon_cakisma_insert;
DROP TRIGGER IF EXISTS rezervasyon_cakisma_update;
DROP TRIGGER IF EXISTS konaklama_baglama_insert;
DROP TRIGGER IF EXISTS konaklama_baglama_update;
DROP TRIGGER IF EXISTS konaklama_aktif_silme;
DROP TRIGGER IF EXISTS kullanici_kimlik_insert;
DROP TRIGGER IF EXISTS kullanici_kimlik_update;

DELIMITER $$

CREATE TRIGGER rezervasyon_cakisma_insert
BEFORE INSERT ON Rezervasyon FOR EACH ROW
BEGIN
    DECLARE kilitli_oda INT;
    DECLARE cakisma INT;

    IF NEW.oda_id IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Rezervasyon için oda seçilmelidir.';
    END IF;

    IF NEW.giris_tarihi >= NEW.cikis_tarihi THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Çıkış tarihi giriş tarihinden sonra olmalı.';
    END IF;

    IF COALESCE(NEW.durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi') THEN
        SELECT oda_id INTO kilitli_oda FROM Oda WHERE oda_id = NEW.oda_id FOR UPDATE;
        SELECT COUNT(*) INTO cakisma
        FROM Rezervasyon
        WHERE oda_id = NEW.oda_id
          AND COALESCE(durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi')
          AND giris_tarihi < NEW.cikis_tarihi AND cikis_tarihi > NEW.giris_tarihi
        FOR SHARE;
        IF cakisma > 0 THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Oda bu tarihlerde rezerve edilmiş.';
        END IF;
    END IF;
END$$

CREATE TRIGGER rezervasyon_cakisma_update
BEFORE UPDATE ON Rezervasyon FOR EACH ROW
BEGIN
    DECLARE kilitli_oda INT;
    DECLARE cakisma INT;
    DECLARE bagli_konaklama INT;

    IF NEW.oda_id IS NULL THEN
        IF OLD.oda_id IS NOT NULL OR COALESCE(NEW.durum, 'Onaylandi') IN ('Onaylandi', 'GirisYapildi') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Rezervasyon için oda seçilmelidir.';
        END IF;
    END IF;

    IF NEW.giris_tarihi >= NEW.cikis_tarihi THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Çıkış tarihi giriş tarihinden sonra olmalı.';
    END IF;

    IF NOT (NEW.oda_id <=> OLD.oda_id) OR NEW.misafir_id <> OLD.misafir_id
       OR (NEW.durum = 'Iptal' AND NOT (OLD.durum <=> 'Iptal')) THEN
        SELECT COUNT(*) INTO bagli_konaklama
        FROM Konaklama
        WHERE rezervasyon_id = OLD.rezervasyon_id
          AND (NOT (NEW.oda_id <=> oda_id) OR NEW.misafir_id <> misafir_id
               OR (NEW.durum = 'Iptal' AND fiili_cikis_zamani IS NULL AND COALESCE(durum, 'DevamEdiyor') <> 'Ayrildi'))
        FOR SHARE;
        IF bagli_konaklama > 0 THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Değişiklik mevcut konaklama ile çelişiyor.';
        END IF;
    END IF;

    IF NEW.oda_id IS NOT NULL AND COALESCE(NEW.durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi') THEN
        SELECT oda_id INTO kilitli_oda FROM Oda WHERE oda_id = NEW.oda_id FOR UPDATE;
        SELECT COUNT(*) INTO cakisma
        FROM Rezervasyon
        WHERE oda_id = NEW.oda_id AND rezervasyon_id <> OLD.rezervasyon_id
          AND COALESCE(durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi')
          AND giris_tarihi < NEW.cikis_tarihi AND cikis_tarihi > NEW.giris_tarihi
        FOR SHARE;
        IF cakisma > 0 THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Oda bu tarihlerde rezerve edilmiş.';
        END IF;
    END IF;
END$$

CREATE TRIGGER konaklama_baglama_insert
BEFORE INSERT ON Konaklama FOR EACH ROW
BEGIN
    DECLARE r_oda INT;
    DECLARE r_misafir INT;
    DECLARE r_durum VARCHAR(20);

    IF NEW.fiili_cikis_zamani IS NOT NULL THEN
        IF NEW.fiili_cikis_zamani < NEW.fiili_giris_zamani THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Çıkış zamanı girişten önce olamaz.';
        END IF;
        SET NEW.durum = 'Ayrildi';
    ELSEIF NEW.durum = 'Ayrildi' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Kapanmış konaklama için çıkış zamanı girilmelidir.';
    END IF;

    IF NEW.rezervasyon_id IS NOT NULL THEN
        SELECT oda_id, misafir_id, durum INTO r_oda, r_misafir, r_durum
        FROM Rezervasyon WHERE rezervasyon_id = NEW.rezervasyon_id FOR SHARE;

        IF NOT (r_oda <=> NEW.oda_id) OR NOT (r_misafir <=> NEW.misafir_id) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Oda ve misafir rezervasyonla eşleşmeli.';
        END IF;
        IF NEW.fiili_cikis_zamani IS NULL AND COALESCE(r_durum, '') NOT IN ('Onaylandi', 'GirisYapildi') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Check-in için onaylanmış rezervasyon gerekir.';
        END IF;
    END IF;
END$$

CREATE TRIGGER konaklama_baglama_update
BEFORE UPDATE ON Konaklama FOR EACH ROW
BEGIN
    DECLARE r_oda INT;
    DECLARE r_misafir INT;
    DECLARE r_durum VARCHAR(20);

    IF NEW.durum = 'Ayrildi' AND NEW.fiili_cikis_zamani IS NULL THEN
        SET NEW.fiili_cikis_zamani = CURRENT_TIMESTAMP;
    END IF;
    IF NEW.fiili_cikis_zamani IS NOT NULL THEN
        IF NEW.fiili_cikis_zamani < NEW.fiili_giris_zamani THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Çıkış zamanı girişten önce olamaz.';
        END IF;
        SET NEW.durum = 'Ayrildi';
    END IF;

    IF NEW.rezervasyon_id IS NOT NULL AND (
        NOT (NEW.rezervasyon_id <=> OLD.rezervasyon_id) OR NEW.oda_id <> OLD.oda_id
        OR NEW.misafir_id <> OLD.misafir_id OR (NEW.fiili_cikis_zamani IS NULL AND OLD.fiili_cikis_zamani IS NOT NULL)
    ) THEN
        SELECT oda_id, misafir_id, durum INTO r_oda, r_misafir, r_durum
        FROM Rezervasyon WHERE rezervasyon_id = NEW.rezervasyon_id FOR SHARE;

        IF NOT (r_oda <=> NEW.oda_id) OR NOT (r_misafir <=> NEW.misafir_id) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Oda ve misafir rezervasyonla eşleşmeli.';
        END IF;
        IF NEW.fiili_cikis_zamani IS NULL AND COALESCE(r_durum, '') NOT IN ('Onaylandi', 'GirisYapildi') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Check-in için onaylanmış rezervasyon gerekir.';
        END IF;
    END IF;
END$$

CREATE TRIGGER konaklama_aktif_silme
BEFORE DELETE ON Konaklama FOR EACH ROW
BEGIN
    IF OLD.fiili_cikis_zamani IS NULL AND COALESCE(OLD.durum, 'DevamEdiyor') <> 'Ayrildi' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Açık konaklama önce kapatılmalıdır.';
    END IF;
END$$

CREATE TRIGGER kullanici_kimlik_insert
BEFORE INSERT ON Kullanici FOR EACH ROW
BEGIN
    IF NEW.personel_id IS NOT NULL AND NEW.misafir_id IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Kullanıcı bir misafire veya personele bağlanabilir.';
    END IF;
END$$

CREATE TRIGGER kullanici_kimlik_update
BEFORE UPDATE ON Kullanici FOR EACH ROW
BEGIN
    IF NEW.personel_id IS NOT NULL AND NEW.misafir_id IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Kullanıcı bir misafire veya personele bağlanabilir.';
    END IF;
END$$

DELIMITER ;

USE OtelYonetimDB;
SET NAMES utf8mb4;

DROP TRIGGER IF EXISTS trg_rezervasyon_log_ai;
DROP TRIGGER IF EXISTS trg_rezervasyon_log_au;
DROP TRIGGER IF EXISTS trg_rezervasyon_log_ad;
DROP TRIGGER IF EXISTS trg_odeme_log_ai;
DROP TRIGGER IF EXISTS trg_odeme_log_au;
DROP TRIGGER IF EXISTS trg_odeme_log_ad;

DELIMITER $$

CREATE TRIGGER trg_rezervasyon_log_ai
AFTER INSERT ON Rezervasyon FOR EACH ROW
INSERT INTO IslemLog (kullanici_id, islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
VALUES (NEW.olusturan_kullanici_id, 'INSERT', 'Rezervasyon', NEW.rezervasyon_id, JSON_OBJECT(
    'sonra', JSON_OBJECT(
        'rezervasyon_id', NEW.rezervasyon_id,
        'rezervasyon_kodu', NEW.rezervasyon_kodu,
        'misafir_id', NEW.misafir_id,
        'oda_id', NEW.oda_id,
        'giris_tarihi', NEW.giris_tarihi,
        'cikis_tarihi', NEW.cikis_tarihi,
        'yetiskin_sayisi', NEW.yetiskin_sayisi,
        'cocuk_sayisi', NEW.cocuk_sayisi,
        'durum', NEW.durum,
        'toplam_tutar', NEW.toplam_tutar,
        'on_odeme_tutari', NEW.on_odeme_tutari,
        'olusturan_kullanici_id', NEW.olusturan_kullanici_id,
        'created_at', NEW.created_at
    )
))$$

CREATE TRIGGER trg_rezervasyon_log_au
AFTER UPDATE ON Rezervasyon FOR EACH ROW
INSERT INTO IslemLog (islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
VALUES ('UPDATE', 'Rezervasyon', NEW.rezervasyon_id, JSON_OBJECT(
    'once', JSON_OBJECT(
        'rezervasyon_id', OLD.rezervasyon_id,
        'rezervasyon_kodu', OLD.rezervasyon_kodu,
        'misafir_id', OLD.misafir_id,
        'oda_id', OLD.oda_id,
        'giris_tarihi', OLD.giris_tarihi,
        'cikis_tarihi', OLD.cikis_tarihi,
        'yetiskin_sayisi', OLD.yetiskin_sayisi,
        'cocuk_sayisi', OLD.cocuk_sayisi,
        'durum', OLD.durum,
        'toplam_tutar', OLD.toplam_tutar,
        'on_odeme_tutari', OLD.on_odeme_tutari,
        'olusturan_kullanici_id', OLD.olusturan_kullanici_id,
        'created_at', OLD.created_at
    ),
    'sonra', JSON_OBJECT(
        'rezervasyon_id', NEW.rezervasyon_id,
        'rezervasyon_kodu', NEW.rezervasyon_kodu,
        'misafir_id', NEW.misafir_id,
        'oda_id', NEW.oda_id,
        'giris_tarihi', NEW.giris_tarihi,
        'cikis_tarihi', NEW.cikis_tarihi,
        'yetiskin_sayisi', NEW.yetiskin_sayisi,
        'cocuk_sayisi', NEW.cocuk_sayisi,
        'durum', NEW.durum,
        'toplam_tutar', NEW.toplam_tutar,
        'on_odeme_tutari', NEW.on_odeme_tutari,
        'olusturan_kullanici_id', NEW.olusturan_kullanici_id,
        'created_at', NEW.created_at
    )
))$$

CREATE TRIGGER trg_rezervasyon_log_ad
AFTER DELETE ON Rezervasyon FOR EACH ROW
INSERT INTO IslemLog (islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
VALUES ('DELETE', 'Rezervasyon', OLD.rezervasyon_id, JSON_OBJECT(
    'once', JSON_OBJECT(
        'rezervasyon_id', OLD.rezervasyon_id,
        'rezervasyon_kodu', OLD.rezervasyon_kodu,
        'misafir_id', OLD.misafir_id,
        'oda_id', OLD.oda_id,
        'giris_tarihi', OLD.giris_tarihi,
        'cikis_tarihi', OLD.cikis_tarihi,
        'yetiskin_sayisi', OLD.yetiskin_sayisi,
        'cocuk_sayisi', OLD.cocuk_sayisi,
        'durum', OLD.durum,
        'toplam_tutar', OLD.toplam_tutar,
        'on_odeme_tutari', OLD.on_odeme_tutari,
        'olusturan_kullanici_id', OLD.olusturan_kullanici_id,
        'created_at', OLD.created_at
    )
))$$

CREATE TRIGGER trg_odeme_log_ai
AFTER INSERT ON Odeme FOR EACH ROW
INSERT INTO IslemLog (kullanici_id, islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
VALUES (NEW.tahsil_eden_kullanici_id, 'INSERT', 'Odeme', NEW.odeme_id, JSON_OBJECT(
    'sonra', JSON_OBJECT(
        'odeme_id', NEW.odeme_id,
        'rezervasyon_id', NEW.rezervasyon_id,
        'konaklama_id', NEW.konaklama_id,
        'odeme_zamani', NEW.odeme_zamani,
        'tutar', NEW.tutar,
        'odeme_yontemi', NEW.odeme_yontemi,
        'odeme_durumu', NEW.odeme_durumu,
        'dekont_veya_pos_kodu', NEW.dekont_veya_pos_kodu,
        'tahsil_eden_kullanici_id', NEW.tahsil_eden_kullanici_id
    )
))$$

CREATE TRIGGER trg_odeme_log_au
AFTER UPDATE ON Odeme FOR EACH ROW
INSERT INTO IslemLog (islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
VALUES ('UPDATE', 'Odeme', NEW.odeme_id, JSON_OBJECT(
    'once', JSON_OBJECT(
        'odeme_id', OLD.odeme_id,
        'rezervasyon_id', OLD.rezervasyon_id,
        'konaklama_id', OLD.konaklama_id,
        'odeme_zamani', OLD.odeme_zamani,
        'tutar', OLD.tutar,
        'odeme_yontemi', OLD.odeme_yontemi,
        'odeme_durumu', OLD.odeme_durumu,
        'dekont_veya_pos_kodu', OLD.dekont_veya_pos_kodu,
        'tahsil_eden_kullanici_id', OLD.tahsil_eden_kullanici_id
    ),
    'sonra', JSON_OBJECT(
        'odeme_id', NEW.odeme_id,
        'rezervasyon_id', NEW.rezervasyon_id,
        'konaklama_id', NEW.konaklama_id,
        'odeme_zamani', NEW.odeme_zamani,
        'tutar', NEW.tutar,
        'odeme_yontemi', NEW.odeme_yontemi,
        'odeme_durumu', NEW.odeme_durumu,
        'dekont_veya_pos_kodu', NEW.dekont_veya_pos_kodu,
        'tahsil_eden_kullanici_id', NEW.tahsil_eden_kullanici_id
    )
))$$

CREATE TRIGGER trg_odeme_log_ad
AFTER DELETE ON Odeme FOR EACH ROW
INSERT INTO IslemLog (islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
VALUES ('DELETE', 'Odeme', OLD.odeme_id, JSON_OBJECT(
    'once', JSON_OBJECT(
        'odeme_id', OLD.odeme_id,
        'rezervasyon_id', OLD.rezervasyon_id,
        'konaklama_id', OLD.konaklama_id,
        'odeme_zamani', OLD.odeme_zamani,
        'tutar', OLD.tutar,
        'odeme_yontemi', OLD.odeme_yontemi,
        'odeme_durumu', OLD.odeme_durumu,
        'dekont_veya_pos_kodu', OLD.dekont_veya_pos_kodu,
        'tahsil_eden_kullanici_id', OLD.tahsil_eden_kullanici_id
    )
))$$

DELIMITER ;
