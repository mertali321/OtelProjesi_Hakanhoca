USE OtelYonetimDB;
SET NAMES utf8mb4 COLLATE utf8mb4_turkish_ci;

-- Yalnızca SQL08 ile hazırlanmış sahte demo kataloğunu zenginleştirir.
-- docker/mysql-init.sh bu dosyayı sadece DB_SEED_DEMO=1 olduğunda çalıştırır.
-- Gerçek veritabanı yükseltmesinin parçası değildir. Şema SQL10 ile kurulur.
START TRANSACTION;

-- a) Mevcut ilk 3 oda tipinin ad, açıklama ve kampanya etiketini güncelle
UPDATE OdaTipi
SET tip_adi = 'Standart Akdeniz Taş Oda',
    aciklama = 'Zeytin avlusuna bakan dingin taş mimari ve doğal keten dokulu çift kişilik oda',
    kampanya_etiketi = NULL
WHERE tip_adi IN ('Standart', 'Standart Akdeniz Taş Oda');

UPDATE OdaTipi
SET tip_adi = 'Deluxe Deniz Manzaralı Oda',
    aciklama = 'Kemerli taş balkonlu, Akdeniz ufuk manzaralı ferah lüks oda',
    kampanya_etiketi = 'Kahvaltı & Otopark Ücretsiz'
WHERE tip_adi IN ('Deluxe', 'Deluxe Deniz Manzaralı Oda');

UPDATE OdaTipi
SET tip_adi = 'Panoramik Teras Suit',
    aciklama = 'Ayrı oturma salonu ve geniş özel taş terasıyla üst düzey konfor',
    kampanya_etiketi = '4 Seçkin Hizmet Ücretsiz'
WHERE tip_adi IN ('Suit', 'Panoramik Teras Suit');

-- b) 2 yeni kampanya / lüks oda tipi ekle (yoksa)
INSERT INTO OdaTipi (tip_adi, kapasite, yatak_sayisi, aciklama, metrekare, varsayilan_fiyat, kampanya_etiketi)
SELECT 'Kampanyalı Akdeniz Paketi', 2, 1,
       'Bahar & yaz kampanyasına özel taş spa, serpme kahvaltı ve geç çıkış ayrıcalıklı oda',
       32, 1550.00, 'Kampanya · Spa & Kahvaltı Bedava'
FROM DUAL
WHERE NOT EXISTS (
    SELECT 1 FROM OdaTipi WHERE tip_adi = 'Kampanyalı Akdeniz Paketi'
);

INSERT INTO OdaTipi (tip_adi, kapasite, yatak_sayisi, aciklama, metrekare, varsayilan_fiyat, kampanya_etiketi)
SELECT 'Kral Dairesi', 5, 3,
       'Özel sonsuzluk terası, panoramik deniz manzarası ve VIP transfer ayrıcalıklı en üst süit',
       85, 4200.00, 'VIP · 6 Ayrıcalık Ücretsiz'
FROM DUAL
WHERE NOT EXISTS (
    SELECT 1 FROM OdaTipi WHERE tip_adi = 'Kral Dairesi'
);

-- c) Demo oda numaraları yoksa eklenir. Mevcut odaların numarası veya katı değiştirilmez.
INSERT IGNORE INTO Oda (oda_tipi_id, oda_numarasi, kat, manzara)
SELECT oda_tipi_id, '201', 2, 'Deniz' FROM OdaTipi WHERE tip_adi = 'Deluxe Deniz Manzaralı Oda' LIMIT 1;

INSERT IGNORE INTO Oda (oda_tipi_id, oda_numarasi, kat, manzara)
SELECT oda_tipi_id, '202', 2, 'Deniz' FROM OdaTipi WHERE tip_adi = 'Deluxe Deniz Manzaralı Oda' LIMIT 1;

INSERT IGNORE INTO Oda (oda_tipi_id, oda_numarasi, kat, manzara)
SELECT oda_tipi_id, '203', 2, 'Deniz' FROM OdaTipi WHERE tip_adi = 'Panoramik Teras Suit' LIMIT 1;

INSERT IGNORE INTO Oda (oda_tipi_id, oda_numarasi, kat, manzara)
SELECT oda_tipi_id, '204', 2, 'Deniz' FROM OdaTipi WHERE tip_adi = 'Panoramik Teras Suit' LIMIT 1;

INSERT IGNORE INTO Oda (oda_tipi_id, oda_numarasi, kat, manzara)
SELECT oda_tipi_id, '205', 2, 'Bahçe & Deniz' FROM OdaTipi WHERE tip_adi = 'Kampanyalı Akdeniz Paketi' LIMIT 1;

INSERT IGNORE INTO Oda (oda_tipi_id, oda_numarasi, kat, manzara)
SELECT oda_tipi_id, '206', 2, 'Bahçe & Deniz' FROM OdaTipi WHERE tip_adi = 'Kampanyalı Akdeniz Paketi' LIMIT 1;

INSERT IGNORE INTO Oda (oda_tipi_id, oda_numarasi, kat, manzara)
SELECT oda_tipi_id, '207', 2, 'Bahçe & Deniz' FROM OdaTipi WHERE tip_adi = 'Kampanyalı Akdeniz Paketi' LIMIT 1;

INSERT IGNORE INTO Oda (oda_tipi_id, oda_numarasi, kat, manzara)
SELECT oda_tipi_id, '208', 3, 'Panoramik Deniz' FROM OdaTipi WHERE tip_adi = 'Kral Dairesi' LIMIT 1;

INSERT IGNORE INTO Oda (oda_tipi_id, oda_numarasi, kat, manzara)
SELECT oda_tipi_id, '209', 3, 'Panoramik Deniz' FROM OdaTipi WHERE tip_adi = 'Kral Dairesi' LIMIT 1;

-- d) EkHizmet kataloğunu 10 zengin hizmete genişlet
UPDATE EkHizmet
SET kategori = 'Yeme içme', birim_fiyat = 250.00,
    aciklama = 'Taş terasta serpme Akdeniz kahvaltısı'
WHERE hizmet_adi = 'Kahvaltı';

INSERT INTO EkHizmet (hizmet_adi, kategori, birim_fiyat, aciklama)
SELECT 'Kahvaltı', 'Yeme içme', 250.00, 'Taş terasta serpme Akdeniz kahvaltısı'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM EkHizmet WHERE hizmet_adi = 'Kahvaltı');

UPDATE EkHizmet
SET kategori = 'Sağlık & Spa', birim_fiyat = 650.00,
    aciklama = 'Doğal taş spa, hamam ve dinlenme havuzu girişi'
WHERE hizmet_adi = 'Spa';

INSERT INTO EkHizmet (hizmet_adi, kategori, birim_fiyat, aciklama)
SELECT 'Spa', 'Sağlık & Spa', 650.00, 'Doğal taş spa, hamam ve dinlenme havuzu girişi'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM EkHizmet WHERE hizmet_adi = 'Spa');

UPDATE EkHizmet
SET kategori = 'Ulaşım', birim_fiyat = 150.00,
    aciklama = 'Vale karşılama ve güvenlikli kapalı otopark'
WHERE hizmet_adi = 'Otopark';

INSERT INTO EkHizmet (hizmet_adi, kategori, birim_fiyat, aciklama)
SELECT 'Otopark', 'Ulaşım', 150.00, 'Vale karşılama ve güvenlikli kapalı otopark'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM EkHizmet WHERE hizmet_adi = 'Otopark');

INSERT INTO EkHizmet (hizmet_adi, kategori, birim_fiyat, aciklama)
SELECT 'Havalimanı VIP Transfer', 'Ulaşım', 1200.00,
       'Özel araçla havalimanı–otel çift yön VIP karşılama'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM EkHizmet WHERE hizmet_adi = 'Havalimanı VIP Transfer');

INSERT INTO EkHizmet (hizmet_adi, kategori, birim_fiyat, aciklama)
SELECT 'Odaya Romantik Akşam Yemeği', 'Yeme içme', 850.00,
       'Özel terasınızda mum ışığında 3 aşamalı Ege menüsü'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM EkHizmet WHERE hizmet_adi = 'Odaya Romantik Akşam Yemeği');

INSERT INTO EkHizmet (hizmet_adi, kategori, birim_fiyat, aciklama)
SELECT 'Geç Çıkış Ayrıcalığı (16:00)', 'Konaklama', 450.00,
       'Çıkış günü odanızı saat 16:00’ya kadar kullanma imkânı'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM EkHizmet WHERE hizmet_adi = 'Geç Çıkış Ayrıcalığı (16:00)');

INSERT INTO EkHizmet (hizmet_adi, kategori, birim_fiyat, aciklama)
SELECT 'Özel Tekne & Koy Turu', 'Deneyim', 1900.00,
       'Gün batımında koyları keşfeden özel ahşap tekne turu'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM EkHizmet WHERE hizmet_adi = 'Özel Tekne & Koy Turu');

INSERT INTO EkHizmet (hizmet_adi, kategori, birim_fiyat, aciklama)
SELECT 'Zenginleştirilmiş Minibar Paketi', 'Yeme içme', 400.00,
       'Yerel içecekler, soğuk sıkım meyve suları ve gurme atıştırmalıklar'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM EkHizmet WHERE hizmet_adi = 'Zenginleştirilmiş Minibar Paketi');

INSERT INTO EkHizmet (hizmet_adi, kategori, birim_fiyat, aciklama)
SELECT 'Karşılama Meyve & İkram Tabağı', 'İkram', 350.00,
       'Giriş gününde odaya özel mevsim meyveleri ve el yapımı ikramlar'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM EkHizmet WHERE hizmet_adi = 'Karşılama Meyve & İkram Tabağı');

INSERT INTO EkHizmet (hizmet_adi, kategori, birim_fiyat, aciklama)
SELECT 'Ütü & Kuru Temizleme', 'Hizmet', 300.00,
       'Gün içi hızlı tekstil bakım ve ütü servisi'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM EkHizmet WHERE hizmet_adi = 'Ütü & Kuru Temizleme');

-- e) Oda tipi ücretsiz hizmet eşleşmelerini doldur (INSERT IGNORE)
INSERT IGNORE INTO OdaTipiUcretsizHizmet (oda_tipi_id, hizmet_id)
SELECT ot.oda_tipi_id, eh.hizmet_id
FROM OdaTipi AS ot
JOIN EkHizmet AS eh
  ON eh.hizmet_adi IN ('Kahvaltı', 'Otopark')
WHERE ot.tip_adi = 'Deluxe Deniz Manzaralı Oda';

INSERT IGNORE INTO OdaTipiUcretsizHizmet (oda_tipi_id, hizmet_id)
SELECT ot.oda_tipi_id, eh.hizmet_id
FROM OdaTipi AS ot
JOIN EkHizmet AS eh
  ON eh.hizmet_adi IN ('Kahvaltı', 'Spa', 'Geç Çıkış Ayrıcalığı (16:00)')
WHERE ot.tip_adi = 'Kampanyalı Akdeniz Paketi';

INSERT IGNORE INTO OdaTipiUcretsizHizmet (oda_tipi_id, hizmet_id)
SELECT ot.oda_tipi_id, eh.hizmet_id
FROM OdaTipi AS ot
JOIN EkHizmet AS eh
  ON eh.hizmet_adi IN ('Kahvaltı', 'Spa', 'Otopark', 'Karşılama Meyve & İkram Tabağı')
WHERE ot.tip_adi = 'Panoramik Teras Suit';

INSERT IGNORE INTO OdaTipiUcretsizHizmet (oda_tipi_id, hizmet_id)
SELECT ot.oda_tipi_id, eh.hizmet_id
FROM OdaTipi AS ot
JOIN EkHizmet AS eh
  ON eh.hizmet_adi IN (
      'Kahvaltı',
      'Spa',
      'Otopark',
      'Havalimanı VIP Transfer',
      'Geç Çıkış Ayrıcalığı (16:00)',
      'Karşılama Meyve & İkram Tabağı'
  )
WHERE ot.tip_adi = 'Kral Dairesi';

COMMIT;
