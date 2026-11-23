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
INSERT INTO IslemLogu (kullanici_id, islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
VALUES (NEW.olusturan_kullanici_id, 'INSERT', 'Rezervasyon', NEW.rezervasyon_id, JSON_OBJECT(
    'sonra', JSON_OBJECT(
        'rezervasyon_id', NEW.rezervasyon_id,
        'rezervasyon_kodu', NEW.rezervasyon_kodu,
        'misafir_id', NEW.misafir_id,
        'oda_tipi_id', NEW.oda_tipi_id,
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
INSERT INTO IslemLogu (islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
VALUES ('UPDATE', 'Rezervasyon', NEW.rezervasyon_id, JSON_OBJECT(
    'once', JSON_OBJECT(
        'rezervasyon_id', OLD.rezervasyon_id,
        'rezervasyon_kodu', OLD.rezervasyon_kodu,
        'misafir_id', OLD.misafir_id,
        'oda_tipi_id', OLD.oda_tipi_id,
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
        'oda_tipi_id', NEW.oda_tipi_id,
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
INSERT INTO IslemLogu (islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
VALUES ('DELETE', 'Rezervasyon', OLD.rezervasyon_id, JSON_OBJECT(
    'once', JSON_OBJECT(
        'rezervasyon_id', OLD.rezervasyon_id,
        'rezervasyon_kodu', OLD.rezervasyon_kodu,
        'misafir_id', OLD.misafir_id,
        'oda_tipi_id', OLD.oda_tipi_id,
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
INSERT INTO IslemLogu (kullanici_id, islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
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
INSERT INTO IslemLogu (islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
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
INSERT INTO IslemLogu (islem_turu, etkilenen_tablo, kayit_id, yapilan_islem_detayi)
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
