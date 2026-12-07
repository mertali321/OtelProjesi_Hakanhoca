# Otel Yönetim Sistemi API'si

Varsayılan yerel temel adres `http://127.0.0.1:3000` olur. Sağlık kontrolleri kimlik doğrulama gerektirmez. Üçüncü aşamada JWT ile giriş ve iki korumalı endpoint eklenir. Bu aşamadaki işlemler veritabanına kayıt yazmaz.

| Metot | Yol | Amaç | Başarılı durum |
|---|---|---|---|
| GET | `/` | Uygulamanın başlangıç yanıtı | 200 |
| GET | `/api/v1/health/live` | HTTP uygulamasının yanıt verdiğini kontrol etmek | 200 |
| GET | `/api/v1/health/ready` | MySQL bağlantısını ve `OdaTipi` tablosuna erişimi kontrol etmek | 200 |

Readiness sırasında MySQL'e veya beklenen tabloya erişilemiyorsa API `503 Service Unavailable` döndürür. Liveness veritabanına bağımlı değildir. Tanımsız yollar `404 Not Found` döndürür. Veritabanı parolası ve ayrıntılı bağlantı hataları API yanıtında paylaşılmaz.

Readiness `SELECT 1` ve `SELECT 1 FROM OdaTipi LIMIT 1` sorgularını çalıştırır. Boş `OdaTipi` tablosu başarılı kabul edilir. Diğer tabloların, trigger'ların ve procedure'lerin doğru kurulduğunu kanıtlamak için ayrı MySQL nesne incelemesi ve işlev testleri gerekir.

Başarılı liveness yanıtı `{"status":"ok"}`, başarılı readiness yanıtı `{"status":"ready"}` olur. Readiness hatasında gövde aşağıdaki biçimdedir.

```json
{
  "error": {
    "code": "DB_UNAVAILABLE",
    "message": "Veritabanı bağlantısı veya şema doğrulaması başarısız."
  }
}
```

## Postman ile deneme

1. `postman/OtelYonetim.postman_collection.json` ve `postman/OtelYonetim.local.postman_environment.json` dosyalarını Import ile içe aktarın.
2. Yerel environment'ı seçip `baseUrl` değerini `http://127.0.0.1:3000` yapın.
3. Uygulamayı başlatıp `Başlangıç ve sağlık` klasöründeki istekleri çalıştırın.
4. HTTP durum kodunu ve JSON yanıtını inceleyin. Collection testleri yanıt sözleşmesini kontrol eder.
5. Var olmayan bir yol isteğinde 404 sonucunu doğrulayın.

HTTP isteğinde GET metodu okumayı, URL kaynağı, durum kodu işlemin sonucunu, JSON gövdesi ise uygulamanın döndürdüğü veriyi belirtir. `Content-Type: application/json` yanıtın JSON biçiminde olduğunu gösterir.

API çalışırken sağlık klasörünü komut satırından da doğrulayabilirsiniz.

```powershell
npx --yes --package newman@6 newman run postman/OtelYonetim.postman_collection.json -e postman/OtelYonetim.local.postman_environment.json --folder "Başlangıç ve sağlık" --timeout-request 5000
```

## Test kapsamı

`npm test` otomatik testleri çalıştırır. `tests/health.test.js` içindeki dokuz test başlangıç yanıtını, liveness, readiness, boş tablo kabulünü, bağlantı ve şema hatalarını, 404, hatalı JSON için 400 ve boyut sınırı için 413 yanıtlarını kontrol eder. Testlerde kullanılan sahte veritabanı yanıtları HTTP ve hata akışını doğrular. Gerçek MySQL bağlantısı readiness isteğiyle ayrıca kontrol edilmelidir. Docker build, ilk SQL kurulumu ve transaction davranışı kendi çalışma ortamlarında ayrıca doğrulanır.

## Giriş ve yetkilendirme

| Metot | Yol | Erişim | Başarılı durum |
|---|---|---|---|
| POST | `/api/v1/auth/login` | Kullanıcı adı ve parola | 200 |
| GET | `/api/v1/auth/me` | Geçerli Bearer token | 200 |
| GET | `/api/v1/auth/admin` | Yönetici rolü ve geçerli Bearer token | 200 |

Login isteğinin JSON gövdesi tam olarak `username` ve `password` alanlarını içerir. Kullanıcı adı kırpıldıktan sonra boş olmamalı ve gelen değer 50 karakteri aşmamalıdır. Parola 1–1024 karakter olmalıdır. Hazır ve aktif bir personel hesabı kullanılmalıdır. Desteklenen roller `Yonetici` ve `Resepsiyon` olur. Hem kullanıcının hem bağlı personelin aktif olması gerekir. Örnek veri dosyasındaki hash'lerden giriş parolası çıkarılamaz. Hesap hazırlama adımları proje sorumlusunun açık olarak oluşturduğu yerel deneme hesabı yönergesini izler.

Başarılı login yanıtının alanları aşağıdaki gibidir. Token değeri çalışma sırasında üretilir.

```json
{
  "token": "<çalışma sırasında üretilen JWT>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "user": {
    "id": 1,
    "username": "<hazır hesabın kullanıcı adı>",
    "role": "<hazır hesabın rolü>"
  }
}
```

Korumalı isteklerde `Authorization: Bearer <token>` başlığı gönderilir. `/me` ve `/admin` yanıtı yalnızca `user` nesnesini içerir. `/admin` için `Yonetici` rolü gerekir. Her korumalı istekte hesap ve personel aktifliği ile güncel rol veritabanından yeniden okunur. Parola hash'i yanıta eklenmez. Login, `son_giris_tarihi` veya `IslemLog` yazmaz. Uygulama hesabı bu aşamada SELECT yetkisiyle çalışır.

| Durum | HTTP kodu | Hata kodu |
|---|---|---|
| Eksik veya geçersiz giriş alanları | 400 | `INVALID_INPUT` |
| Kimlik bilgileriyle giriş yapılamaması | 401 | `INVALID_CREDENTIALS` |
| Eksik, geçersiz veya süresi dolmuş token | 401 | `UNAUTHORIZED` |
| Endpoint için rolün yeterli olmaması | 403 | `FORBIDDEN` |
| Login istek sınırının aşılması | 429 | `TOO_MANY_REQUESTS` |

Login IP başına 15 dakikada 10 istekle sınırlandırılır. Sayaç uygulama sürecinin belleğinde tutulur ve yeniden başlatmada sıfırlanır. Sık koleksiyon çalıştırmak da bu sayaca dahildir. Sınır testi yapılırken normal deneme oturumuna etkisi dikkate alınmalıdır. Token ömrü 900 saniyedir. JWT, HS256 imzasıyla `otel-yonetim-sistemi` issuer ve `otel-management-api` audience değerlerini kullanır. Kimlik doğrulama yanıtları `Cache-Control: no-store` başlığı taşır.

## Postman ile kimlik doğrulama

`Kimlik doğrulama` klasörünün ilk üç isteği hesaba ihtiyaç duymaz. Eksik giriş alanları için 400, tokensız `/me` ve `/admin` için 401 bekler. Her istek kendi hata sözleşmesini kontrol eder.

Environment dosyasında `username`, `password`, `accessToken` ve `managerAccessToken` boş ve devre dışıdır. Hazır hesapla test için gerekli değerleri yalnızca yerel environment'a girip etkinleştirin. Hazır hesapla giriş isteği kullanıcı adı ve parola eksikse atlanır. Başarılı yanıttaki tokenı elle `accessToken` alanına koyarak `/me` isteğini çalıştırın. Yönetici hesabının tokenını `managerAccessToken` alanına koyarak yönetici isteğini çalıştırın. Bu alanlar boşsa ilgili istekler atlanır.

Test betikleri tokenı environment'a veya collection'a kaydetmez. Doldurulmuş parola ve token alanlarını paylaşılacak export dosyasına veya Git'e eklemeyin. Hatalı parola, süresi dolmuş JWT, resepsiyonist için 403 ve rate limit senaryoları otomatik testlerde kontrollü girdilerle doğrulanır. Gerçek hesapla doğrulanan sonuçlar `PROGRESS.md` dosyasına kaydedilir.

## Oda türleri, odalar ve misafirler (Hedef 4)

Tüm Hedef 4 uçları `Authorization: Bearer <token>` başlığı gerektirir. Hata yanıtları merkezi `{ error: { code, message } }` biçimindedir (`400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 RESOURCE_NOT_FOUND`, `409 CONFLICT`).

### Oda türleri (`/api/v1/room-types`)

| Metot | Yol | Rol yetkisi | Başarılı durum |
|---|---|---|---|
| GET | `/api/v1/room-types` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| GET | `/api/v1/room-types/:id` | `Yonetici`, `Resepsiyon` | 200 (`{ roomType }`) |
| POST | `/api/v1/room-types` | `Yonetici` | 201 (`{ roomType }`) |
| PATCH | `/api/v1/room-types/:id` | `Yonetici` | 200 (`{ roomType }`) |
| DELETE | `/api/v1/room-types/:id` | `Yonetici` | 204 |
| GET | `/api/v1/room-types/:id/included-services` | `Yonetici`, `Resepsiyon` | 200 (`{ roomTypeId, serviceIds, items }`) |
| PUT | `/api/v1/room-types/:id/included-services` | `Yonetici` | 200 (`{ roomTypeId, serviceIds, items }`) |

`POST /api/v1/room-types` örnek gövdesi:

```json
{
  "name": "Kral Dairesi",
  "capacity": 4,
  "bedCount": 2,
  "description": "Panoramik teraslı süit",
  "squareMeters": 85,
  "defaultPrice": 5500
}
```

#### Oda tipine dahil ücretsiz ek hizmetler (`/api/v1/room-types/:id/included-services`)

`PUT /api/v1/room-types/:id/included-services` isteği `{ "serviceIds": [1, 3] }` gövdesini alır; `serviceIds: []` gönderildiğinde o oda tipine tanımlı tüm ücretsiz hizmet eşleşmeleri temizlenir. İşlem tek transaction içinde `OdaTipi` satırını `FOR UPDATE`, seçilen `EkHizmet` satırlarını `FOR SHARE` ile kilitleyerek `OdaTipiUcretsizHizmet` ara tablosunu atomik olarak günceller. Var olmayan oda tipi veya ek hizmet kimliğinde `404 RESOURCE_NOT_FOUND` döner.

### Ek hizmet kataloğu (`/api/v1/extra-services`)

| Metot | Yol | Rol yetkisi | Başarılı durum |
|---|---|---|---|
| GET | `/api/v1/extra-services` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| POST | `/api/v1/extra-services` | `Yonetici` | 201 (`{ service }`) |
| PATCH | `/api/v1/extra-services/:id` | `Yonetici` | 200 (`{ service }`) |
| DELETE | `/api/v1/extra-services/:id` | `Yonetici` | 204 |

`POST /api/v1/extra-services` gövdesinde `name` ve `unitPrice` zorunludur; `category`, `vatRate` (varsayılan `20`) ve `description` isteğe bağlıdır. Geçmiş konaklama (`KonaklamaHizmeti`) veya rezervasyon tutma (`RezervasyonTutmaHizmeti`) kayıtlarında referanslanan bir ek hizmet silinmek istendiğinde MySQL `1451` (`ER_ROW_IS_REFERENCED_2`) hatası `409 CONFLICT` olarak döner.

### Sezon fiyatları (`/api/v1/season-prices`)

| Metot | Yol | Rol yetkisi | Başarılı durum |
|---|---|---|---|
| GET | `/api/v1/season-prices` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| POST | `/api/v1/season-prices` | `Yonetici` | 201 (`{ seasonPrice }`) |
| PATCH | `/api/v1/season-prices/:id` | `Yonetici` | 200 (`{ seasonPrice }`) |
| DELETE | `/api/v1/season-prices/:id` | `Yonetici` | 204 |

`GET /api/v1/season-prices` isteğe bağlı `?roomTypeId=` filtresini destekler ve her kayıt için `isActiveToday` (`CURRENT_DATE BETWEEN baslangic_tarihi AND bitis_tarihi`) alanını döndürür. Para birimi (`currency`) yalnızca `TRY` olabilir. Aynı oda tipi ve para birimi için mevcut bir sezonla tarih aralığı çakışan (`baslangic_tarihi <= yeni_bitis AND bitis_tarihi >= yeni_baslangic`) `POST` veya `PATCH` istekleri `409 CONFLICT` döner.

### Odalar (`/api/v1/rooms`)

| Metot | Yol | Rol yetkisi | Başarılı durum |
|---|---|---|---|
| GET | `/api/v1/rooms` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| GET | `/api/v1/rooms/:id` | `Yonetici`, `Resepsiyon` | 200 (`{ room }`) |
| POST | `/api/v1/rooms` | `Yonetici` | 201 (`{ room }`) |
| PATCH | `/api/v1/rooms/:id` | `Yonetici` | 200 (`{ room }`) |
| PATCH | `/api/v1/rooms/:id/status` | `Yonetici`, `Resepsiyon` | 200 (`{ room }`) |
| DELETE | `/api/v1/rooms/:id` | `Yonetici` | 204 |

`GET /api/v1/rooms` isteğe bağlı `roomTypeId`, `status` (`Bos`, `Dolu`, `Temizlikte`, `Tadilatta`, `Arizali`) ve `floor` sorgu parametrelerini destekler. `POST /api/v1/rooms` örnek gövdesi:

```json
{
  "roomTypeId": 1,
  "roomNumber": "205",
  "floor": 2,
  "status": "Bos",
  "view": "Deniz",
  "smokingAllowed": false
}
```

### Misafirler (`/api/v1/guests`)

| Metot | Yol | Rol yetkisi | Başarılı durum |
|---|---|---|---|
| GET | `/api/v1/guests` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| GET | `/api/v1/guests/:id` | `Yonetici`, `Resepsiyon` | 200 (`{ guest }`) |
| POST | `/api/v1/guests` | `Yonetici`, `Resepsiyon` | 201 (`{ guest }`) |
| PATCH | `/api/v1/guests/:id` | `Yonetici`, `Resepsiyon` | 200 (`{ guest }`) |
| DELETE | `/api/v1/guests/:id` | `Yonetici` | 204 |

`GET /api/v1/guests` isteğe bağlı `search`, `blacklisted` (`true`/`false`), `limit` (1–100, varsayılan 50) ve `offset` (varsayılan 0) parametrelerini destekler. `POST /api/v1/guests` örnek gövdesi:

```json
{
  "firstName": "Zeynep",
  "lastName": "Kaya",
  "phone": "05321112233",
  "email": "zeynep@otel.example",
  "birthDate": "1995-06-15",
  "nationality": "T.C.",
  "gender": "Kadin"
}
```

### Postman ile Hedef 4 doğrulaması

`postman/OtelYonetim.postman_collection.json` içine `Oda türleri`, `Odalar` ve `Misafirler` klasörleri eklendi. Her klasörün ilk isteği tokensız `401 UNAUTHORIZED` davranışını doğrudan doğrular; `POST`, `PATCH` ve `DELETE` istekleri yerel environment’taki `accessToken` / `managerAccessToken` ve ilgili `roomTypeId`, `roomId`, `guestId` alanları doldurulana kadar güvenli biçimde atlanır.

## Rezervasyonlar (Hedef 5)

| Metot | Yol | Rol yetkisi | Başarılı durum |
|---|---|---|---|
| GET | `/api/v1/reservations/availability?checkIn&checkOut&roomTypeId` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| GET | `/api/v1/reservations` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| GET | `/api/v1/reservations/:id` | `Yonetici`, `Resepsiyon` | 200 (`{ reservation }`) |
| POST | `/api/v1/reservations` | `Yonetici`, `Resepsiyon` | 201 (`{ reservation }`) |
| PATCH | `/api/v1/reservations/:id` | `Yonetici`, `Resepsiyon` | 200 (`{ reservation }`) |
| POST | `/api/v1/reservations/:id/approve` | `Yonetici`, `Resepsiyon` | 200 (`{ reservation }`) |
| POST | `/api/v1/reservations/:id/cancel` | `Yonetici`, `Resepsiyon` | 200 (`{ reservation }`) |

Tarih çakışması veya aktif konaklama çelişkisi trigger’ları (`SQLSTATE '45000'`) `409 CONFLICT` olarak döner.

Onay isteği gövdesiz gönderilir. `Beklemede` kaydını `Onaylandi` durumuna alır. Çevrimiçi bir talepte onay ve demo ödeme aynı transaction’da kaydedilir. Onay tekrar gönderildiğinde aynı kayıt döner. İptal, giriş yapılmış veya tamamlanmış kayıtları onaylama isteği `409` döner.

## Müşteri rezervasyonu

Bu yollar, `ONLINE_BOOKING_ENABLED=1` ile hazırlanmış veritabanında açılır.

| Metot ve yol | İşlem | Başarı |
| --- | --- | --- |
| `POST /api/v1/customer-auth/register` | Müşteri hesabı ve token oluştur | `201` |
| `POST /api/v1/customer-auth/login` | Müşteri girişi | `200` |
| `GET /api/v1/customer-auth/me` | Müşteri profili | `200` |
| `GET /api/v1/booking/room-types` | Vitrin ve tarihli oda türü müsaitliği (`campaignBadge`, `includedServices`) | `200` |
| `GET /api/v1/booking/availability` | Tarih ve kişi sayısıyla oda ara | `200` |
| `GET /api/v1/booking/services` | 10 zengin ek hizmeti listele (`category`, `description`) | `200` |
| `POST /api/v1/booking/holds` | Odayı (`roomTypeId` veya `roomId`) en fazla beş dakika tut | `201` |
| `GET /api/v1/booking/holds/current` | Müşterinin aktif tutma kaydını getir | `200` |
| `POST /api/v1/booking/holds/:id/heartbeat` | Müşteri sitede kaldıkça 20 sn'de bir `son_gorulme_zamani` güncelle | `200` |
| `POST /api/v1/booking/holds/:id/confirm` | Tutmayı `Beklemede` durumunda talebe dönüştür | `200` |
| `DELETE /api/v1/booking/holds/:id` | Gönderilmemiş tutmayı bırak | `204` |
| `GET /api/v1/booking/reservations` | Müşterinin kendi talepleri ve durumları | `200` |
| `POST /api/v1/booking/reservations/:id/cancel` | Müşterinin kendi `Beklemede` talebini iptal etmesi | `200` |

Profil, oda tutma ve geçmiş isteklerinde `Authorization: Bearer <customerAccessToken>` kullanılır. Oda türü vitrini, müsaitlik ve ek hizmet araması herkese açıktır. Aynı fiziksel odayı çakışan tarihlerle tutma `409`, süresi dolmuş talebi gönderme `410`, başka bir müşteriye ait tutma `404` döner.

### Müşteri vitrini, kampanya ve oda tutma

- **`GET /api/v1/booking/room-types`:** İsteğe bağlı `checkIn`, `checkOut`, `roomTypeId`, `adults`, `children` parametrelerini alır. Müşteriye fiziksel **oda numarası ve boş oda sayısı döndürmez**; yalnızca `available` (`true`/`false` veya tarihsiz vitrinde `null`), `roomPrice`, `campaignBadge` ve `includedServices` (normal fiyatı ve oda tipine özel ücretsiz olduğu bilgisi) alanlarını döndürür.
- **`GET /api/v1/booking/services`:** `EkHizmet` tablosundaki 10 zengin ek hizmeti `id`, `name`, `category`, `unitPrice` ve `description` alanlarıyla döndürür.
- **`POST /api/v1/booking/holds`:** Gövdede `roomTypeId` veya `roomId` kabul eder. Oda türüyle arandığında uygun fiziksel oda seçilir. Kampanya hizmetleri `0.00 ₺` (`complimentary: true`) olarak fiyatlanır. Tarayıcı, sunucudan dönen `expiresAt` ile geri sayımı gösterir.
- **`POST /api/v1/booking/holds/:id/heartbeat`:** Etkin ayırmanın son görülme bilgisini günceller. İlk belirlenen `expiresAt` sabit kalır. Süresi dolmuş ya da bırakılmış ayırmada `410 HOLD_EXPIRED`, talebe dönüşmüş ayırmada `409 CONFLICT` döner.

Postman’de **Müşteri rezervasyonu** klasörünü ve yerel environment dosyasını içe aktar. `onlineBookingBaseUrl` değerini izole demo adresiyle doldur. Önce müşteri girişi, oda arama ve oda ayırma isteklerini sırayla gönder. Yanıtlardan müşteri tokenını, `bookingHoldId` ve `bookingReservationId` değerlerini not et. Personel onayı için aynı ortamda personel hesabının tokenını `bookingStaffToken` alanına gir. Ayırmayı bırakma isteği için `bookingReleaseHoldId` alanında henüz gönderilmemiş bir ayırma kullan.

## Konaklama, ek hizmet ve ödeme (Hedef 6)

| Metot | Yol | Rol yetkisi | Başarılı durum |
|---|---|---|---|
| GET | `/api/v1/stays/extra-services` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| GET | `/api/v1/stays` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| GET | `/api/v1/stays/:id` | `Yonetici`, `Resepsiyon` | 200 (`{ stay, summary, services, payments }`) |
| POST | `/api/v1/stays/check-in` | `Yonetici`, `Resepsiyon` | 201 (`{ stay }`) |
| POST | `/api/v1/stays/:id/services` | `Yonetici`, `Resepsiyon` | 201 (`{ item }`) |
| POST | `/api/v1/stays/:id/check-out` | `Yonetici`, `Resepsiyon` | 200 (`{ checkout }`) |
| GET | `/api/v1/payments` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| POST | `/api/v1/payments` | `Yonetici`, `Resepsiyon` | 201 (`{ payment }`) |

## Raporlar, işlem geçmişi ve web paneli (Hedef 7)

| Metot | Yol | Rol yetkisi | Başarılı durum |
|---|---|---|---|
| GET | `/api/v1/reports/daily-movements` | `Yonetici`, `Resepsiyon` | 200 (`{ checkIns, checkOuts, overdueOrWalkIn }`) |
| GET | `/api/v1/reports/today-arrivals` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| GET | `/api/v1/reports/room-status` | `Yonetici`, `Resepsiyon` | 200 (`{ summary, items }`) |
| GET | `/api/v1/reports/active-holds` | `Yonetici`, `Resepsiyon` | 200 (`{ items }`) |
| GET | `/api/v1/reports/monthly?year&month` | `Yonetici` | 200 (`{ report }`) |
| GET | `/api/v1/reports/audit-logs` | `Yonetici` | 200 (`{ items }`) |
| GET | `/panel/` | Tarayıcı (JWT giriş ekranlı) | 200 (`text/html`) |
| GET | `/panel/rooms/` | Tarayıcı (Oda Panosu, Sezon Fiyatları, Ekstralar & Dahil Hizmetler) | 200 (`text/html`) |

`GET /api/v1/reports/today-arrivals`, otel takvimine göre bugünkü planlı veya gerçekleşen gelişleri getirir. Öğe `guestFullName`, `roomNumber`, `reservationCode`, `plannedArrivalDate`, `actualArrivalTime`, `reservationId`, `stayId` ve `status` bilgilerini taşır. Fiili giriş zamanı yerel MySQL `YYYY-MM-DD HH:mm:ss` metnidir ve henüz check-in yapılmadıysa `null` gelir. Panel uygun satırda mevcut `POST /api/v1/stays/check-in` işlemini kullanır.

`GET /api/v1/reports/active-holds` son saati geçmemiş oda ayırmalarını listeler. Müşteri rezervasyonu kapalıysa boş liste döner.
