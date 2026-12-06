# Aşama 4 Eğitim Notları — Oda Türü, Oda ve Misafir Yönetimi

Bu belge Hedef 4 kapsamında eklenen `OdaTipi`, `Oda` ve `Misafir` REST API’lerinin mimarisini, SQL sorgularını, en az yetki (least-privilege) veritabanı tasarımını, rol bazlı yetkilendirmeyi ve olası sözlü sınav sorularını özetler.

## 1. Eklenen ve Güncellenen Dosyalar

- **Ortak hata yardımcısı:** `src/utils/errors.js` (`createAppError`), `src/middlewares/errorHandler.js`
- **Oda türleri (`OdaTipi`):** `src/models/roomTypeModel.js`, `src/services/roomTypeService.js`, `src/controllers/roomTypeController.js`, `src/routes/roomTypeRoutes.js`, `tests/roomTypes.test.js`
- **Odalar (`Oda`):** `src/models/roomModel.js`, `src/services/roomService.js`, `src/controllers/roomController.js`, `src/routes/roomRoutes.js`, `tests/rooms.test.js`
- **Misafirler (`Misafir`):** `src/models/guestModel.js`, `src/services/guestService.js`, `src/controllers/guestController.js`, `src/routes/guestRoutes.js`, `tests/guests.test.js`
- **Uygulama girişi:** `src/app.js` (üç rota modülü `/api/v1/room-types`, `/api/v1/rooms`, `/api/v1/guests` adreslerine bağlandı)
- **Altyapı ve Postman:** `docker/mysql-init.sh`, `postman/OtelYonetim.postman_collection.json`, `postman/OtelYonetim.local.postman_environment.json`

## 2. İstek Akışı (MVC + Middleware)

```text
HTTP İsteği
  → Express Router (createRoomTypeRoutes / createRoomRoutes / createGuestRoutes)
    → authenticate (JWT doğrulama + DB'den güncel rol ve aktiflik kontrolü)
    → requireRole(...) (Yonetici / Resepsiyon yetki sınırı)
    → Controller (parametre / sorgu / gövde doğrulama, bilinmeyen alan reddi)
    → Service (iş kuralları, MySQL hata kodlarını 404/409 domain hatalarına çevirme)
    → Model (parametreli mysql2 SQL sorguları)
    → MySQL 8 (en az yetkili otel_app hesabı)
  → Hata varsa merkezi errorHandler ({ error: { code, message } })
```

## 3. Veritabanı ve SQL Kararları

- **Parametreli Sorgular:** Tüm `SELECT`, `INSERT`, `UPDATE`, `DELETE` ve `LIKE` aramaları `?` yer tutucularıyla `pool.execute(...)` üzerinden çalışır. Kullanıcı girdisi hiçbir zaman SQL metnine eklenmez.
- **JOIN Kullanımı:** `Oda` sorguları `INNER JOIN OdaTipi ON ot.oda_tipi_id = o.oda_tipi_id` ile oda türü adını (`roomTypeName`) tek sorguda getirir (N+1 sorgu problemi önlenir).
- **Yabancı Anahtar (FK) ve Benzersizlik Hataları:**
  - `ER_DUP_ENTRY` (`1062`, örn. aynı `oda_numarasi`) → `409 CONFLICT`
  - `ER_NO_REFERENCED_ROW_2` (`1452`, örn. var olmayan `oda_tipi_id` ile oda ekleme) → `404 RESOURCE_NOT_FOUND`
  - `ER_ROW_IS_REFERENCED_2` (`1451`, örn. bağlı odası olan oda türünü veya rezervasyonu olan odayı/misafiri silme) → `409 CONFLICT`
- **En Az Yetki (Least Privilege):** `otel_app` veritabanı kullanıcısına yalnızca `OtelYonetimDB.*` üzerinde `SELECT` ve Hedef 4’ün yazdığı üç tabloda (`OdaTipi`, `Oda`, `Misafir`) `INSERT, UPDATE, DELETE` izni verildi. Diğer tablolara (`EkHizmet`, `Rezervasyon`, `Odeme`, `Kullanici` vb.) yazma girişimleri MySQL tarafından `ERROR 1142` ile engellenir.

## 4. Rol Bazlı Yetkilendirme (RBAC)

- **Oda Türleri (`/api/v1/room-types`):** Okuma `Yonetici` ve `Resepsiyon`; oluşturma (`POST`), güncelleme (`PATCH`) ve silme (`DELETE`) yalnızca `Yonetici`.
- **Odalar (`/api/v1/rooms`):** Okuma ve oda durumu güncelleme (`PATCH /:id/status`) `Yonetici` ve `Resepsiyon`; oda ekleme (`POST`), ana bilgi düzenleme (`PATCH /:id`) ve silme (`DELETE`) yalnızca `Yonetici`.
- **Misafirler (`/api/v1/guests`):** Okuma, arama, yeni misafir kaydı (`POST`) ve bilgi güncelleme (`PATCH`) `Yonetici` ve `Resepsiyon`; silme (`DELETE`) yalnızca `Yonetici`.

## 5. Olası Sözlü Sınav Soruları ve Kısa Yanıtlar

1. **Neden `otel_app` kullanıcısına tüm veritabanında `ALL PRIVILEGES` vermek yerine tablo bazlı `GRANT` verdiniz?**
   Çünkü en az yetki (least privilege) ilkesi gereği uygulama yalnızca o aşamada gerçekten yazması gereken tablolara (`OdaTipi`, `Oda`, `Misafir`) erişebilmelidir. Uygulama katmanında bir açık veya hata olsa bile `Kullanici`, `Odeme` veya `IslemLog` gibi kritik tablolar değiştirilemez.
2. **İçinde aktif odalar bulunan bir `OdaTipi` silinmeye çalışıldığında sistem ne yapar?**
   `Oda.oda_tipi_id` yabancı anahtarı `RESTRICT/NO ACTION` olduğundan MySQL silmeyi reddeder (`errno 1451`). Servis katmanı bu veritabanı hatasını yakalayıp kullanıcıya ham SQL hatası yerine anlaşılır Türkçe bir `409 CONFLICT` yanıtı döndürür.
3. **Resepsiyonist neden oda silemez ama oda durumunu (`PATCH /api/v1/rooms/:id/status`) güncelleyebilir?**
   Oda envanteri tanımlama/silme yönetsel yetkidir (`Yonetici`). Ancak günlük operasyonda resepsiyonistin bir odayı `Temizlikte`, `Bos` veya `Arizali` olarak işaretlemesi gerekir; bu yüzden ayrı ve dar kapsamlı bir durum güncelleme ucu tasarlanmıştır.
4. **`PATCH` ile `PUT` arasındaki fark nedir, neden `PATCH` seçtiniz?**
   `PUT` kaynağın tamamının değiştirilmesini bekler; `PATCH` ise yalnızca değişen alanların (kısmi güncelleme) gönderilmesine izin verir. Böylece örneğin yalnızca bir oda türünün `defaultPrice` alanı veya misafirin `phone` alanı diğer alanları tekrar göndermeden güncellenebilir.
5. **Misafir aramasında (`GET /api/v1/guests?search=...`) SQL Injection nasıl önleniyor?**
   Arama metni `LIKE ?` parametresi olarak `mysql2` sürücüsüne ayrı veri olarak geçilir (`%${search}%`). Böylece girdideki tırnak veya SQL anahtar sözcükleri komut olarak değil düz metin olarak işlenir.
