# Aşama 5–8 Eğitim Notları — Rezervasyon, Konaklama, Panel ve Yayın

Bu belge Hedef 5, 6, 7 ve 8 kapsamında tamamlanan tüm iş akışlarını, kritik veritabanı kararlarını ve sözlü sınavda gelebilecek soruları Türkçe özetler.

## 1. Rezervasyon ve Eşzamanlılık (Hedef 5)

- **Müsaitlik ve Fiyat:** `GET /api/v1/reservations/availability` doğrudan `CALL sp_musait_odalar(?, ?, ?)` prosedürünü çağırır; `POST /api/v1/reservations` ise `SELECT fn_oda_tutari(?, ?, ?)` ile sezon fiyatlarını (`SezonFiyati`) otomatik hesaplar.
- **Tarih Çakışması ve Yarış Durumu (Race Condition):** `sql/06_tetikleyiciler.sql` içindeki `rezervasyon_cakisma_insert` trigger’ı ilgili `Oda` satırını `FOR UPDATE` ile kilitler ve çakışan rezervasyonları `FOR SHARE` ile denetler. Aynı odaya milisaniye farkıyla iki paralel `POST /api/v1/reservations` gönderildiğinde biri `201 Created`, diğeri MySQL `SQLSTATE '45000'` üzerinden `409 CONFLICT` alır.

## 2. Konaklama, Transaction Sahipliği ve Ödeme (Hedef 6)

- **Check-in Transaction’ı:** `POST /api/v1/stays/check-in` hem rezervasyonlu hem rezervasyonsuz (walk-in) girişi destekler. `pool.getConnection()` üzerinden açılan tek bir transaction içinde `Konaklama` kaydı eklenir, `Oda.durum = 'Dolu'` yapılır ve rezervasyon varsa `Rezervasyon.durum = 'GirisYapildi'` olarak güncellenir. Hata halinde `ROLLBACK` yapılır. Aynı odada ikinci aktif konaklama `uq_konaklama_aktif_oda` unique indeksiyle engellenir (`409 CONFLICT`).
- **Check-out ve `sp_check_out` Sahipliği:** `sp_check_out` prosedürü kendi içinde `START TRANSACTION ... COMMIT` ve `EXIT HANDLER FOR SQLEXCEPTION` (`ROLLBACK; RESIGNAL;`) yönetir. Bu nedenle Node.js tarafında dışarıdan ikinci bir transaction açılmaz; doğrudan `CALL sp_check_out(...)` çağrılır. Zaten kapanmış bir konaklamaya tekrar çıkış yapıldığında prosedür hata verir ve `409 CONFLICT` döner.
- **Ek Hizmet Fiyat Güvenliği:** `POST /api/v1/stays/:id/services` istemciden fiyat almaz; `birim_fiyat` değerini doğrudan `EkHizmet` kataloğundan okur. `KonaklamaHizmeti.toplam_tutar` sanal (generated) sütun olduğu için MySQL tarafından `adet * birim_fiyat` olarak hesaplanır.

## 3. Raporlar, İşlem Geçmişi ve Düz HTML/CSS/JS Panel (Hedef 7)

- **View ve Prosedür Kullanımı:** `vw_gunluk_giris_cikis` (artı rezervasyonsuz/gecikmiş aktif konaklama sorgusu), `vw_oda_durumu` ve `sp_aylik_rapor` doğrudan API’ye bağlandı. `IslemLog` kayıtları `Rezervasyon` ve `Odeme` üzerindeki `AFTER INSERT/UPDATE/DELETE` trigger’larıyla otomatik oluşur; uygulama hesabının `IslemLog` üzerinde yazma yetkisi yoktur.
- **Web Paneli (`/panel/`):** `DESIGN.md` renkleri, sekmeli rakamlar (`tabular-nums`), `tr-TR` tarih / `TRY` para biçimi, 2 px klavye odak halkası ve `prefers-reduced-motion` desteğiyle sıfır framework ve sıfır inline script (CSP uyumlu) olarak geliştirildi.

## 4. Yayın ve En Az Yetki (Hedef 8)

- **En Az Yetki:** `otel_app` hesabı yalnızca 8 iş tablosuna (`OdaTipi`, `Oda`, `Misafir`, `Rezervasyon`, `RezervasyonOdaTalebi`, `Konaklama`, `KonaklamaHizmeti`, `Odeme`) yazabilir ve 1 function + 5 procedure çalıştırabilir (`EXECUTE`). `Personel`, `Kullanici`, `EkHizmet`, `SezonFiyati` ve `IslemLog` salt okunurdur.
- **Vercel ve Ubuntu/Nginx:** `api/index.js`, `vercel.json`, `DB_SSL=1` TLS bağlantısı ve `DB_CONNECTION_LIMIT` ayarı ile Vercel serverless yayınına; `docs/DEPLOYMENT.md` ile de Ubuntu + Docker + Nginx HTTPS yayınına hazırdır.

## 5. Olası Sözlü Sınav Soruları

1. **Aynı anda iki resepsiyonist aynı odayı aynı tarihlere rezerve etmeye çalışırsa çifte rezervasyonu ne engeller?**
   `BEFORE INSERT` trigger’ındaki `SELECT ... FROM Oda WHERE oda_id = NEW.oda_id FOR UPDATE` satır kilidi iki işlemi sıraya sokar; ilk işlem kaydı bitirdiğinde ikinci işlem çakışmayı görüp `SQLSTATE '45000'` fırlatır ve API `409 CONFLICT` döndürür.
2. **Neden `sp_check_out` çağırırken Node.js tarafında `BEGIN TRANSACTION` başlatmadınız?**
   MySQL’de `START TRANSACTION` iç içe (nested) transaction açmaz, mevcut açık transaction’ı örtük olarak commit eder. `sp_check_out` kendi atomik transaction ve `ROLLBACK` bloğuna sahip olduğu için transaction sahipliği prosedüre bırakılmıştır.
3. **`otel_app` hesabının `IslemLog` tablosuna `INSERT` yetkisi yokken rezervasyon ve ödeme logları nasıl yazılıyor?**
   MySQL trigger’ları varsayılan olarak `DEFINER` (kurulumu yapan `root`) yetkisiyle çalışır. Böylece uygulama kodu `IslemLog` tablosunu doğrudan silemez veya değiştiremez, ama yaptığı her `Rezervasyon` ve `Odeme` işlemi otomatik olarak denetim kaydına düşer.
4. **Vercel serverless ortamında neden `DB_SSL=1` ve düşük `DB_CONNECTION_LIMIT` öneriliyor?**
   Uzak MySQL bağlantısı internette şifreli (TLS) olmalıdır; ayrıca serverless fonksiyonlar aynı anda çok sayıda kısa ömürlü örnek açabildiği için her örneğin küçük bir havuz (3–5 bağlantı) kullanması MySQL bağlantı limitinin dolmasını önler.
