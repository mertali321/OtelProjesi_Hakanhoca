USE OtelYonetimDB;
SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS sp_check_out;
DROP PROCEDURE IF EXISTS sp_aylik_rapor;
DROP PROCEDURE IF EXISTS sp_konaklama_tutari;
DROP PROCEDURE IF EXISTS sp_konaklama_hesapla;
DROP PROCEDURE IF EXISTS sp_musait_odalar;
DROP FUNCTION IF EXISTS fn_oda_tutari;

DELIMITER $$

CREATE FUNCTION fn_oda_tutari(p_oda_tipi_id INT, p_giris_tarihi DATE, p_cikis_tarihi DATE)
RETURNS DECIMAL(14, 2)
READS SQL DATA
BEGIN
    DECLARE v_varsayilan_fiyat DECIMAL(10, 2);
    DECLARE v_toplam DECIMAL(14, 2);

    IF p_giris_tarihi IS NULL OR p_cikis_tarihi IS NULL OR p_giris_tarihi >= p_cikis_tarihi THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Çıkış tarihi giriş tarihinden sonra olmalı.';
    END IF;

    SET v_varsayilan_fiyat = (
        SELECT varsayilan_fiyat FROM OdaTipi WHERE oda_tipi_id = p_oda_tipi_id
    );
    IF v_varsayilan_fiyat IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Oda tipi bulunamadı.';
    END IF;

    -- Gecelik fiyatın değişebileceği tarihler arasındaki geceleri birlikte hesapla.
    WITH sezonlar AS (
        SELECT sezon_fiyati_id, baslangic_tarihi, bitis_tarihi, gecelik_fiyat
        FROM SezonFiyati
        WHERE oda_tipi_id = p_oda_tipi_id
          AND COALESCE(para_birimi, 'TRY') = 'TRY'
          AND baslangic_tarihi < p_cikis_tarihi
          AND bitis_tarihi >= p_giris_tarihi
    ), sinirlar AS (
        SELECT p_giris_tarihi AS tarih
        UNION DISTINCT SELECT p_cikis_tarihi
        UNION DISTINCT SELECT baslangic_tarihi FROM sezonlar WHERE baslangic_tarihi > p_giris_tarihi
        UNION DISTINCT SELECT bitis_tarihi + INTERVAL 1 DAY FROM sezonlar
            WHERE bitis_tarihi < p_cikis_tarihi - INTERVAL 1 DAY
    ), donemler AS (
        SELECT tarih, LEAD(tarih) OVER (ORDER BY tarih) AS sonraki_tarih
        FROM sinirlar
    )
    SELECT SUM(DATEDIFF(d.sonraki_tarih, d.tarih) * COALESCE((
        SELECT s.gecelik_fiyat
        FROM sezonlar AS s
        WHERE d.tarih BETWEEN s.baslangic_tarihi AND s.bitis_tarihi
        ORDER BY s.baslangic_tarihi DESC, s.sezon_fiyati_id DESC
        LIMIT 1
    ), v_varsayilan_fiyat)) INTO v_toplam
    FROM donemler AS d
    WHERE d.sonraki_tarih IS NOT NULL;

    RETURN v_toplam;
END$$

CREATE PROCEDURE sp_musait_odalar(IN p_giris_tarihi DATE, IN p_cikis_tarihi DATE, IN p_oda_tipi_id INT)
READS SQL DATA
BEGIN
    DECLARE v_toplam_tutar DECIMAL(14, 2);
    SET v_toplam_tutar = fn_oda_tutari(p_oda_tipi_id, p_giris_tarihi, p_cikis_tarihi);

    SELECT o.oda_id, o.oda_numarasi, o.oda_tipi_id, t.tip_adi, t.kapasite, o.kat, o.durum,
           v_toplam_tutar AS toplam_tutar
    FROM Oda AS o
    JOIN OdaTipi AS t ON t.oda_tipi_id = o.oda_tipi_id
    WHERE o.oda_tipi_id = p_oda_tipi_id
      AND COALESCE(o.durum, 'Bos') NOT IN ('Tadilatta', 'Arizali')
      AND NOT EXISTS (
          SELECT 1 FROM Rezervasyon AS r
          WHERE r.oda_id = o.oda_id
            AND COALESCE(r.durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi')
            AND r.giris_tarihi < p_cikis_tarihi
            AND r.cikis_tarihi > p_giris_tarihi
      )
      AND NOT EXISTS (
          SELECT 1
          FROM Konaklama AS k
          LEFT JOIN Rezervasyon AS r ON r.rezervasyon_id = k.rezervasyon_id
          WHERE k.oda_id = o.oda_id
            AND k.fiili_cikis_zamani IS NULL
            AND NOT (k.durum <=> 'Ayrildi')
            AND k.fiili_giris_zamani < p_cikis_tarihi
            AND p_giris_tarihi < GREATEST(CURRENT_DATE + INTERVAL 1 DAY,
                                         COALESCE(r.cikis_tarihi, CURRENT_DATE))
      )
    ORDER BY o.oda_numarasi;
END$$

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

    SELECT o.oda_tipi_id, k.fiili_giris_zamani,
           COALESCE(k.fiili_cikis_zamani, p_cikis_zamani, GREATEST(CURRENT_TIMESTAMP, k.fiili_giris_zamani))
    INTO v_oda_tipi_id, v_giris_zamani, v_cikis_zamani
    FROM Konaklama AS k
    JOIN Oda AS o ON o.oda_id = k.oda_id
    WHERE k.konaklama_id = p_konaklama_id;

    IF v_giris_zamani IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Konaklama bulunamadı.';
    END IF;
    IF v_cikis_zamani < v_giris_zamani THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Çıkış zamanı girişten önce olamaz.';
    END IF;

    SET v_cikis_tarihi = GREATEST(DATE(v_cikis_zamani), DATE(v_giris_zamani) + INTERVAL 1 DAY);
    SET p_gece_sayisi = DATEDIFF(v_cikis_tarihi, DATE(v_giris_zamani));
    SET p_oda_tutari = fn_oda_tutari(v_oda_tipi_id, DATE(v_giris_zamani), v_cikis_tarihi);

    SELECT COALESCE(SUM(toplam_tutar), 0) INTO p_hizmet_tutari
    FROM KonaklamaHizmeti
    WHERE konaklama_id = p_konaklama_id
    FOR SHARE;
END$$

CREATE PROCEDURE sp_konaklama_tutari(IN p_konaklama_id INT)
READS SQL DATA
BEGIN
    DECLARE v_gece_sayisi INT;
    DECLARE v_oda_tutari DECIMAL(14, 2);
    DECLARE v_hizmet_tutari DECIMAL(14, 2);

    CALL sp_konaklama_hesapla(p_konaklama_id, NULL, v_gece_sayisi, v_oda_tutari, v_hizmet_tutari);
    SELECT p_konaklama_id AS konaklama_id, v_gece_sayisi AS gece_sayisi, v_oda_tutari AS oda_tutari,
           v_hizmet_tutari AS hizmet_tutari, v_oda_tutari + v_hizmet_tutari AS toplam_tutar;
END$$

CREATE PROCEDURE sp_aylik_rapor(IN p_yil SMALLINT, IN p_ay TINYINT)
READS SQL DATA
BEGIN
    DECLARE v_ay_baslangici DATE;
    DECLARE v_sonraki_ay DATE;
    DECLARE v_oda_sayisi INT;
    DECLARE v_kapasite_gece INT;
    DECLARE v_dolu_gece INT;
    DECLARE v_gelir DECIMAL(14, 2);

    IF p_yil IS NULL OR p_yil NOT BETWEEN 1000 AND 9999
       OR p_ay IS NULL OR p_ay NOT BETWEEN 1 AND 12 OR (p_yil = 9999 AND p_ay = 12) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Geçerli yıl ve ay girilmeli.';
    END IF;

    SET v_ay_baslangici = DATE_ADD(MAKEDATE(p_yil, 1), INTERVAL (p_ay - 1) MONTH);
    SET v_sonraki_ay = v_ay_baslangici + INTERVAL 1 MONTH;
    SELECT COUNT(*) INTO v_oda_sayisi FROM Oda;
    SET v_kapasite_gece = v_oda_sayisi * DATEDIFF(v_sonraki_ay, v_ay_baslangici);

    WITH RECURSIVE ay_geceleri AS (
        SELECT v_ay_baslangici AS gece
        UNION ALL
        SELECT gece + INTERVAL 1 DAY FROM ay_geceleri WHERE gece + INTERVAL 1 DAY < v_sonraki_ay
    )
    SELECT COUNT(DISTINCT g.gece, k.oda_id) INTO v_dolu_gece
    FROM ay_geceleri AS g
    JOIN Konaklama AS k ON k.fiili_giris_zamani < g.gece + INTERVAL 1 DAY
        AND COALESCE(k.fiili_cikis_zamani, CURRENT_DATE + INTERVAL 1 DAY) >= g.gece + INTERVAL 1 DAY
    WHERE g.gece <= CURRENT_DATE
      AND (k.fiili_cikis_zamani IS NOT NULL OR NOT (k.durum <=> 'Ayrildi'));

    SELECT COALESCE(SUM(tutar), 0) INTO v_gelir
    FROM Odeme
    WHERE odeme_durumu = 'Tamamlandi'
      AND odeme_zamani >= v_ay_baslangici
      AND odeme_zamani < v_sonraki_ay;

    SELECT v_ay_baslangici AS ay_baslangici, v_oda_sayisi AS oda_sayisi, v_kapasite_gece AS kapasite_gece,
           v_dolu_gece AS dolu_gece, COALESCE(ROUND(100.0 * v_dolu_gece / NULLIF(v_kapasite_gece, 0), 2), 0)
               AS doluluk_yuzdesi, v_gelir AS gelir;
END$$

-- Check-out kendi transaction'ını açar. Tek başına çağrılır.
CREATE PROCEDURE sp_check_out(
    IN p_konaklama_id INT, IN p_odeme_yontemi VARCHAR(15), IN p_tahsil_eden_kullanici_id INT,
    IN p_cikis_zamani DATETIME, IN p_dekont_veya_pos_kodu VARCHAR(100)
)
BEGIN
    DECLARE v_rezervasyon_id INT;
    DECLARE v_kilitli_rezervasyon INT;
    DECLARE v_giris_zamani DATETIME;
    DECLARE v_cikis_zamani DATETIME;
    DECLARE v_gece_sayisi INT;
    DECLARE v_oda_tutari DECIMAL(14, 2);
    DECLARE v_hizmet_tutari DECIMAL(14, 2);
    DECLARE v_toplam_tutar DECIMAL(14, 2);
    DECLARE v_onceki_odeme DECIMAL(14, 2);
    DECLARE v_on_odeme DECIMAL(14, 2) DEFAULT 0;
    DECLARE v_bakiye DECIMAL(14, 2);
    DECLARE v_odeme_id INT DEFAULT NULL;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    IF p_odeme_yontemi IS NULL OR p_odeme_yontemi NOT IN ('Nakit', 'KrediKarti', 'HavaleEFT', 'Doviz') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Geçerli bir ödeme yöntemi seçilmeli.';
    END IF;

    SELECT rezervasyon_id, fiili_giris_zamani INTO v_rezervasyon_id, v_giris_zamani
    FROM Konaklama
    WHERE konaklama_id = p_konaklama_id AND fiili_cikis_zamani IS NULL AND NOT (durum <=> 'Ayrildi')
    FOR UPDATE;

    IF v_giris_zamani IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Aktif konaklama bulunamadı.';
    END IF;

    SET v_cikis_zamani = COALESCE(p_cikis_zamani, CURRENT_TIMESTAMP);
    CALL sp_konaklama_hesapla(p_konaklama_id, v_cikis_zamani, v_gece_sayisi, v_oda_tutari, v_hizmet_tutari);
    SET v_toplam_tutar = v_oda_tutari + v_hizmet_tutari;

    SELECT COALESCE(SUM(tutar), 0) INTO v_onceki_odeme
    FROM Odeme
    WHERE konaklama_id = p_konaklama_id AND odeme_durumu = 'Tamamlandi'
    FOR SHARE;

    IF v_rezervasyon_id IS NOT NULL THEN
        SELECT rezervasyon_id INTO v_kilitli_rezervasyon
        FROM Rezervasyon WHERE rezervasyon_id = v_rezervasyon_id FOR UPDATE;

        SELECT COALESCE(SUM(tutar), 0) INTO v_on_odeme
        FROM Odeme
        WHERE rezervasyon_id = v_rezervasyon_id AND konaklama_id IS NULL AND odeme_durumu = 'Tamamlandi'
        FOR SHARE;
    END IF;

    SET v_onceki_odeme = v_onceki_odeme + v_on_odeme;
    SET v_bakiye = GREATEST(v_toplam_tutar - v_onceki_odeme, 0);

    UPDATE Konaklama
    SET durum = 'Ayrildi', fiili_cikis_zamani = v_cikis_zamani
    WHERE konaklama_id = p_konaklama_id;

    IF v_rezervasyon_id IS NOT NULL THEN
        UPDATE Rezervasyon SET durum = 'Tamamlandi' WHERE rezervasyon_id = v_rezervasyon_id;
    END IF;

    IF v_bakiye > 0 THEN
        INSERT INTO Odeme (rezervasyon_id, konaklama_id, odeme_zamani, tutar, odeme_yontemi,
                           odeme_durumu, tahsil_eden_kullanici_id, dekont_veya_pos_kodu)
        VALUES (v_rezervasyon_id, p_konaklama_id, v_cikis_zamani, v_bakiye, p_odeme_yontemi,
                'Tamamlandi', p_tahsil_eden_kullanici_id, p_dekont_veya_pos_kodu);
        SET v_odeme_id = LAST_INSERT_ID();
    END IF;

    COMMIT;

    SELECT p_konaklama_id AS konaklama_id, v_odeme_id AS odeme_id, v_toplam_tutar AS toplam_tutar,
           v_onceki_odeme AS onceki_odeme, v_bakiye AS bakiye;
END$$

DELIMITER ;

CREATE OR REPLACE VIEW vw_gunluk_giris_cikis AS
SELECT 'Giris' AS hareket, r.rezervasyon_id, NULL AS konaklama_id, m.misafir_id, m.ad, m.soyad,
       o.oda_id, o.oda_numarasi, r.giris_tarihi AS planlanan_tarih
FROM Rezervasyon AS r
JOIN Misafir AS m ON m.misafir_id = r.misafir_id
LEFT JOIN Oda AS o ON o.oda_id = r.oda_id
WHERE r.giris_tarihi = CURRENT_DATE
  AND COALESCE(r.durum, 'Onaylandi') = 'Onaylandi'
  AND NOT EXISTS (SELECT 1 FROM Konaklama AS k WHERE k.rezervasyon_id = r.rezervasyon_id)
UNION ALL
SELECT 'Cikis', r.rezervasyon_id, k.konaklama_id, m.misafir_id, m.ad, m.soyad,
       o.oda_id, o.oda_numarasi, r.cikis_tarihi
FROM Rezervasyon AS r
JOIN Konaklama AS k ON k.rezervasyon_id = r.rezervasyon_id
JOIN Misafir AS m ON m.misafir_id = k.misafir_id
JOIN Oda AS o ON o.oda_id = k.oda_id
WHERE r.cikis_tarihi = CURRENT_DATE
  AND k.fiili_cikis_zamani IS NULL
  AND NOT (k.durum <=> 'Ayrildi');

CREATE OR REPLACE VIEW vw_oda_durumu AS
SELECT o.oda_id, o.oda_numarasi, o.kat, o.oda_tipi_id, t.tip_adi, o.durum, tk.son_temizlik_zamani
FROM Oda AS o
JOIN OdaTipi AS t ON t.oda_tipi_id = o.oda_tipi_id
LEFT JOIN (
    SELECT oda_id, MAX(bitis_zamani) AS son_temizlik_zamani
    FROM TemizlikKaydi
    WHERE durum IN ('Tamamlandi', 'Denetlendi') AND temizlendimi = TRUE
    GROUP BY oda_id
) AS tk ON tk.oda_id = o.oda_id;
