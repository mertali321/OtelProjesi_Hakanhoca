USE OtelYonetimDB;
SET NAMES utf8mb4 COLLATE utf8mb4_turkish_ci;

DROP PROCEDURE IF EXISTS otel_ornek_veri;

DELIMITER $$
CREATE PROCEDURE otel_ornek_veri()
BEGIN
    DECLARE sira INT DEFAULT 1;
    DECLARE tip_id INT;
    DECLARE oda INT;
    DECLARE misafir INT;
    DECLARE rezervasyon INT;
    DECLARE konaklama INT;
    DECLARE resepsiyon INT;
    DECLARE calisan INT;
    DECLARE hizmet INT;
    DECLARE fiyat DECIMAL(10,2);
    DECLARE konaklama_fiyati DECIMAL(10,2);
    DECLARE giris DATE;
    DECLARE cikis DATE;
    DECLARE rez_durum VARCHAR(20);
    DECLARE demo_sifre VARCHAR(255) DEFAULT 'pbkdf2:sha256:600000$OtelDemoProj2026$064619f0062e2cd5b848b403e38248e67c5bb044181f49692a71212f9bc9fb2b';

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    IF EXISTS (SELECT 1 FROM OdaTipi) OR EXISTS (SELECT 1 FROM Misafir)
        OR EXISTS (SELECT 1 FROM Personel) OR EXISTS (SELECT 1 FROM Kullanici)
        OR EXISTS (SELECT 1 FROM EkHizmet) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Örnek veriyi boş bir kurulumda çalıştırın.';
    END IF;

    START TRANSACTION;

    INSERT INTO Personel (tc_kimlik_no, ad, soyad, departman, gorev_tanimi, maas, ise_baslama_tarihi)
    VALUES ('99000000001', 'Deniz', 'Örnek', 'Yönetim', 'Yönetici', 42000, CURRENT_DATE - INTERVAL 365 DAY),
           ('99000000002', 'Eylül', 'Örnek', 'Resepsiyon', 'Resepsiyon', 31000, CURRENT_DATE - INTERVAL 200 DAY),
           ('99000000003', 'Bora', 'Örnek', 'Kat Hizmetleri', 'Kat görevlisi', 29000, CURRENT_DATE - INTERVAL 150 DAY);

    INSERT INTO Kullanici (personel_id, kullanici_adi, sifre_hash, rol)
    SELECT personel_id, 'yonetici', demo_sifre, 'Yonetici' FROM Personel WHERE tc_kimlik_no = '99000000001';
    INSERT INTO Kullanici (personel_id, kullanici_adi, sifre_hash, rol)
    SELECT personel_id, 'resepsiyon', demo_sifre, 'Resepsiyon' FROM Personel WHERE tc_kimlik_no = '99000000002';
    SET resepsiyon = LAST_INSERT_ID();
    SELECT personel_id INTO calisan FROM Personel WHERE tc_kimlik_no = '99000000002';

    INSERT INTO OdaTipi (tip_adi, kapasite, yatak_sayisi, aciklama, metrekare, varsayilan_fiyat)
    VALUES ('Standart', 2, 1, 'Çift kişilik oda', 22, 1200),
           ('Deluxe', 3, 2, 'Manzaralı oda', 30, 1750),
           ('Suit', 4, 3, 'Oturma alanı olan oda', 42, 2450);

    WHILE sira <= 20 DO
        SELECT oda_tipi_id INTO tip_id FROM OdaTipi
        WHERE tip_adi = CASE WHEN sira <= 10 THEN 'Standart' WHEN sira <= 17 THEN 'Deluxe' ELSE 'Suit' END;
        INSERT INTO Oda (oda_tipi_id, oda_numarasi, kat, manzara)
        VALUES (tip_id, CAST(100 + sira AS CHAR), 1 + ((sira - 1) DIV 7), 'Şehir');
        SET sira = sira + 1;
    END WHILE;

    INSERT INTO SezonFiyati (oda_tipi_id, sezon_adi, baslangic_tarihi, bitis_tarihi, gecelik_fiyat)
    SELECT oda_tipi_id, 'Yoğun sezon', CURRENT_DATE - INTERVAL 10 DAY, CURRENT_DATE + INTERVAL 8 DAY,
           varsayilan_fiyat * 1.25 FROM OdaTipi;

    SET sira = 1;
    WHILE sira <= 50 DO
        INSERT INTO Misafir (ad, soyad, telefon, email, dogum_tarihi)
        VALUES (
            ELT(1 + MOD(sira - 1, 10), 'Ada', 'Bora', 'Ceren', 'Deniz', 'Ece', 'Fırat', 'Güneş', 'Işıl', 'Kerem', 'Lale'),
            ELT(1 + ((sira - 1) DIV 10), 'Akarsu', 'Aydın', 'Çınar', 'Demir', 'Kaya'),
            CONCAT('0500000', LPAD(sira, 4, '0')), CONCAT('misafir', sira, '@otel.example'),
            DATE_ADD('1982-01-01', INTERVAL (sira * 110) DAY)
        );
        SET sira = sira + 1;
    END WHILE;

    INSERT INTO Kullanici (misafir_id, kullanici_adi, sifre_hash, rol)
    SELECT misafir_id, 'misafir', demo_sifre, 'Misafir' FROM Misafir WHERE email = 'misafir1@otel.example';

    INSERT INTO EkHizmet (hizmet_adi, kategori, birim_fiyat)
    VALUES ('Kahvaltı', 'Yeme içme', 250), ('Spa', 'Sağlık', 650), ('Otopark', 'Ulaşım', 150);

    INSERT INTO TemizlikKaydi (oda_id, personel_id, baslangic_zamani, bitis_zamani, durum)
    SELECT Oda.oda_id, Personel.personel_id, CURRENT_DATE - INTERVAL 1 DAY + INTERVAL 9 HOUR,
           CURRENT_DATE - INTERVAL 1 DAY + INTERVAL 10 HOUR, 'Tamamlandi'
    FROM Oda JOIN Personel ON Personel.tc_kimlik_no = '99000000003';

    SET sira = 1;
    WHILE sira <= 240 DO
        SELECT oda_id, oda_tipi_id INTO oda, tip_id FROM Oda
        WHERE oda_numarasi = CAST((101 + MOD(sira - 1, 20)) AS CHAR);
        SELECT misafir_id INTO misafir FROM Misafir
        WHERE email = CONCAT('misafir', (1 + MOD(sira - 1, 50)), '@otel.example');

        SET giris = DATE_ADD(CURRENT_DATE, INTERVAL (((sira - 1) DIV 20) * 7 - 63) DAY);
        SET cikis = giris + INTERVAL 3 DAY;
        SET rez_durum = CASE
            WHEN MOD(sira, 17) = 0 THEN 'Iptal'
            WHEN cikis < CURRENT_DATE THEN 'Tamamlandi'
            ELSE 'Onaylandi'
        END;

        SET konaklama_fiyati = fn_oda_tutari(tip_id, giris, cikis);

        INSERT INTO Rezervasyon
            (misafir_id, oda_id, rezervasyon_kodu, giris_tarihi, cikis_tarihi, durum, toplam_tutar, olusturan_kullanici_id)
        VALUES (misafir, oda, CONCAT('ORNEK-', LPAD(sira, 4, '0')), giris, cikis, rez_durum, konaklama_fiyati, resepsiyon);
        SET rezervasyon = LAST_INSERT_ID();

        IF rez_durum = 'Tamamlandi' THEN
            INSERT INTO Konaklama (rezervasyon_id, misafir_id, oda_id, personel_id, fiili_giris_zamani, fiili_cikis_zamani)
            VALUES (rezervasyon, misafir, oda, calisan, giris + INTERVAL 14 HOUR, cikis + INTERVAL 10 HOUR);
            SET konaklama = LAST_INSERT_ID();

            SELECT hizmet_id, birim_fiyat INTO hizmet, fiyat FROM EkHizmet
            WHERE hizmet_adi = ELT(1 + MOD(sira, 3), 'Kahvaltı', 'Spa', 'Otopark');
            INSERT INTO KonaklamaHizmeti (konaklama_id, hizmet_id, adet, birim_fiyat, ekleyen_personel_id, eklenme_zamani)
            VALUES (konaklama, hizmet, 1, fiyat, calisan, giris + INTERVAL 18 HOUR);

            INSERT INTO Odeme (rezervasyon_id, konaklama_id, odeme_zamani, tutar, odeme_yontemi, tahsil_eden_kullanici_id)
            VALUES (rezervasyon, konaklama, cikis + INTERVAL 10 HOUR, konaklama_fiyati + fiyat, 'KrediKarti', resepsiyon);
        END IF;

        SET sira = sira + 1;
    END WHILE;

    SET sira = 1;
    WHILE sira <= 2 DO
        SELECT oda_id INTO oda FROM Oda WHERE oda_numarasi = CAST((100 + sira) AS CHAR);
        SELECT misafir_id INTO misafir FROM Misafir WHERE email = CONCAT('misafir', sira, '@otel.example');

        INSERT INTO Rezervasyon
            (misafir_id, oda_id, rezervasyon_kodu, giris_tarihi, cikis_tarihi, durum, toplam_tutar, olusturan_kullanici_id)
        VALUES (misafir, oda, CONCAT('ORNEK-AKTIF-', sira), CURRENT_DATE - INTERVAL 2 DAY,
                CURRENT_DATE, 'GirisYapildi', 3000, resepsiyon);
        SET rezervasyon = LAST_INSERT_ID();

        INSERT INTO Konaklama (rezervasyon_id, misafir_id, oda_id, personel_id, fiili_giris_zamani)
        VALUES (rezervasyon, misafir, oda, calisan, CURRENT_DATE - INTERVAL 2 DAY + INTERVAL 14 HOUR);

        SET sira = sira + 1;
    END WHILE;

    COMMIT;
END$$
DELIMITER ;

CALL otel_ornek_veri();
DROP PROCEDURE otel_ornek_veri;
