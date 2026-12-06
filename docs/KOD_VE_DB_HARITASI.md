# Kod ve Veritabanı Haritası (Hızlı Başvuru Rehberi)

Bu tek sayfalık rehber; temel Node.js, Express ve MySQL bilgisiyle projeyi baştan sona anlamak ve hocaya kendi cümlelerinle anlatmak için hazırlanmıştır.

---

## Bölüm 1 — 5 Araç, 5 Tek Cümle

| Araç | Bu projede tam olarak ne yapar? |
|---|---|
| **Node.js** | Tarayıcı dışında JavaScript çalıştırarak arka uç sunucusunu (`src/server.js`) ve otomatik testleri ayakta tutar. |
| **Express** | Gelen HTTP isteklerini (`GET`, `POST`, `PATCH`, `DELETE`) doğru rotalara yönlendirir, JSON gövdesini okur ve hata/yetki ara yazılımlarını (`src/app.js`) çalıştırır. |
| **MySQL (`mysql2`)** | Verileri tablolarda kalıcı tutar; `mysql2` sürücüsü (`src/config/database.js`) parametreli `?` sorgularını ve transaction bağlantı havuzunu Node.js'ten MySQL'e taşır. |
| **Docker Compose** | Node.js uygulamasını ve MySQL 8.4 veritabanını birbirine bağlı izole container'lar olarak tek komutla ayağa kaldırır (`compose.yaml`). |
| **Postman** | Web arayüzüne ihtiyaç duymadan API uçlarına doğrudan istek atıp dönen HTTP durum kodunu ve JSON yanıtını görmemizi sağlayan test aracıdır (`postman/`). |

---

## Bölüm 2 — 4 Katman Nasıl Çalışır? (`route → controller → service → model → MySQL`)

Personel uçlarında istek 4 katmandan geçer. Müşteri rezervasyon (`booking`) uçlarında ise ayrı bir `controller` dosyası yoktur; doğrulama doğrudan `bookingService.js` içinde yapılır.

### Örnek 1: `GET /api/v1/rooms` (Personel Oda Listeleme — Tam 4 Katman)

1. **Route (`src/routes/roomRoutes.js`):** İsteği karşılar; `createAuthenticate` ile JWT'yi, `requireRole('Yonetici', 'Resepsiyon')` ile personel rolünü kontrol edip `roomController.list` fonksiyonuna geçirir.
2. **Controller (`src/controllers/roomController.js`):** URL sorgu parametrelerini (`roomTypeId`, `status`, `floor`) doğrular (`validateListQuery`) ve `roomService.listRooms(filters)` çağrısını yapar.
3. **Service (`src/services/roomService.js`):** İş mantığını koordine eder (`listRooms`), modelden gelen diziyi `{ items }` sözleşmesine sarar ve MySQL hata kodlarını (`1062`, `1451`, `1452`) HTTP hatalarına çevirir.
4. **Model (`src/models/roomModel.js`):** `Oda` ve `OdaTipi` tablolarını `INNER JOIN` ile birleştiren parametreli `SELECT` sorgusunu `pool.execute(...)` üzerinden MySQL'e gönderir ve satırları JSON nesnesine dönüştürür.

### Örnek 2: `POST /api/v1/booking/holds` (Müşteri 5 Dakikalık Oda Ayırma — Controllersız Akış)

1. **Route (`src/routes/bookingRoutes.js`):** `createCustomerAuthenticate` ile müşteri JWT'sini doğrular ve `service.createHold(request.customer, request.body)` çağrısını doğrudan çalıştırır.
2. **Service (`src/services/bookingService.js`):** Ayrı controller olmadığı için `validateBookingInput(body, { hold: true })` ile `roomId`, `checkIn`, `checkOut`, `adults`, `children` ve `services` alanlarını burada doğrular, ardından `model.createHold(...)` çağırır.
3. **Model & Envanter (`src/models/bookingModel.js` + `src/models/roomInventory.js`):** `withInventoryTransaction` içinde `Oda` satırını `FOR UPDATE OF o` ile kilitler, çakışma kontrolü (`assertRoomBookable`) yapar, `fn_oda_tutari` ile fiyatı hesaplar ve `RezervasyonTutma` + `RezervasyonTutmaHizmeti` tablolarına `bitis_zamani = UTC_TIMESTAMP(6) + INTERVAL 5 MINUTE` kaydını yazar.

---

## Bölüm 3 — Büyük Eşleştirme Tablosu

| Ekran | HTTP İsteği | İlgili JS Dosyaları | Dokunduğu MySQL Tabloları | Devreye Giren Trigger / Prosedür / İndeks |
|---|---|---|---|---|
| `/booking/` Müşteri Giriş & Kayıt | `POST /api/v1/customer-auth/register`, `POST /api/v1/customer-auth/login` | `customerAuthRoutes.js` → `customerAuthService.js` → `customerAuthModel.js` | `Misafir`, `Kullanici` | `uq_kullanici_misafir`, `idx_misafir_email`, `kullanici_kimlik_insert` |
| `/booking/` Müsait Oda & Hizmet Arama | `GET /api/v1/booking/availability`, `GET /api/v1/booking/services` | `bookingRoutes.js` → `bookingService.js` → `bookingModel.js` | `Oda`, `OdaTipi`, `Rezervasyon`, `RezervasyonTutma`, `Konaklama`, `EkHizmet` | `fn_oda_tutari`, `idx_rezervasyon_oda_tarih`, `idx_tutma_oda_tarih_bitis` |
| `/booking/` 5 Dk Oda Tutma | `POST /api/v1/booking/holds`, `DELETE /api/v1/booking/holds/:id` | `bookingRoutes.js` → `bookingService.js` → `bookingModel.js`, `roomInventory.js` | `Misafir`, `Oda`, `EkHizmet`, `RezervasyonTutma`, `RezervasyonTutmaHizmeti` | `fn_oda_tutari`, `idx_tutma_misafir_uygunluk`, `tutma_onayli_guncelleme` |
| `/booking/` Talep Gönderme | `POST /api/v1/booking/holds/:id/confirm` | `bookingRoutes.js` → `bookingService.js` → `bookingModel.js`, `roomInventory.js` | `RezervasyonTutma`, `Rezervasyon`, `Oda`, `Konaklama` | `rezervasyon_cakisma_insert`, `trg_rezervasyon_log_ai`, `uq_tutma_rezervasyon` |
| `/panel/` Personel Girişi | `POST /api/v1/auth/login`, `GET /api/v1/auth/me` | `authRoutes.js` → `authController.js` → `authService.js` → `authModel.js` | `Kullanici`, `Personel` | PBKDF2 (`password.js`) + JWT (`token.js`) |
| `/panel/` Oda & Misafir Yönetimi | `GET/POST/PATCH/DELETE` `/api/v1/rooms`, `/room-types`, `/guests` | `roomRoutes/Controller/Service/Model.js`, `guestRoutes...`, `roomTypeRoutes...` | `Oda`, `OdaTipi`, `Misafir` | `idx_misafir_email` (FK hatası `1451` → `409 CONFLICT`) |
| `/panel/` Rezervasyon Oluşturma & Onay | `POST /api/v1/reservations`, `POST /api/v1/reservations/:id/approve`, `.../cancel` | `reservationRoutes/Controller/Service/Model.js`, `roomInventory.js` | `Rezervasyon`, `RezervasyonTutma`, `Odeme`, `Oda` | `sp_musait_odalar`, `fn_oda_tutari`, `rezervasyon_cakisma_insert/update`, `trg_rezervasyon_log_ai/au`, `trg_odeme_log_ai` |
| `/panel/` Check-in, Ek Hizmet, Ödeme & Check-out | `POST /api/v1/stays/check-in`, `.../services`, `.../check-out`, `POST /api/v1/payments` | `stayRoutes/Controller/Service/Model.js`, `roomInventory.js` | `Konaklama`, `Rezervasyon`, `Oda`, `KonaklamaHizmeti`, `Odeme`, `RezervasyonTutmaHizmeti` | `uq_konaklama_aktif_oda`, `konaklama_baglama_insert/update`, `sp_konaklama_tutari`, `sp_check_out`, `trg_odeme_log_ai` |
| `/panel/` Raporlar & İşlem Geçmişi | `GET /api/v1/reports/daily-movements`, `room-status`, `monthly`, `audit-logs` | `reportRoutes/Controller/Service/Model.js` | `Konaklama`, `Rezervasyon`, `Odeme`, `Oda`, `IslemLog` | `vw_gunluk_giris_cikis`, `vw_oda_durumu`, `sp_aylik_rapor` |

---

## Bölüm 4 — 5 Dakikalık Oda Kilidi ve Çakışma Nasıl Çalışır?

Buradaki en kritik ayrım şudur: **MySQL satır kilidi (`FOR UPDATE`) 5 dakika boyunca tutulmaz.** Satır kilidi yalnızca birkaç milisaniyelik `transaction` süresince iki kişinin aynı anda aynı odayı yazmasını engeller; **5 dakikalık süreyi** ise `RezervasyonTutma` tablosundaki UTC `bitis_zamani` sütunu belirler.

```mermaid
flowchart TD
    A["Müşteri Oda Seçer: POST /api/v1/booking/holds"] --> B["withInventoryTransaction Başlar (READ COMMITTED)"]
    B --> C["roomInventory.js: SELECT ... FROM Oda o FOR UPDATE OF o"]
    C --> D{"assertRoomBookable: Çakışma Var mı?"}
    D -- "Evet (Rezervasyon / Aktif Tutma / Konaklama)" --> E["409 ROOM_UNAVAILABLE + ROLLBACK"]
    D -- "Hayır" --> F["RezervasyonTutma Yazılır: bitis_zamani = UTC_TIMESTAMP(6) + 5 dk"]
    F --> G["COMMIT: Satır Kilidi Anında Bırakılır"]
    G --> H{"5 Dakika İçinde Ne Olur?"}
    H -- "Süre Dolar (Sayfa Kapansa Bile)" --> I["bitis_zamani <= UTC_TIMESTAMP(6) olur"]
    I --> J["Müsaitlik Sorgusu Süresi Dolmuş Satırı Yok Sayar (Oda Kilitli Kalmaz)"]
    I --> K["Geç Gelen Confirm İsteği: 410 HOLD_EXPIRED Döner"]
    H -- "Süre Dolmadan Confirm: POST /holds/:id/confirm" --> L["bookingModel.submitRequest: RezervasyonTablosuna 'Beklemede' Yazar"]
    L --> M["RezervasyonTutma.rezervasyon_id Bağlanır (Idempotent)"]
    M --> N["Personel Onayı: POST /api/v1/reservations/:id/approve"]
    N --> O["Tek Transaction (reservationModel.approve): Oda Kilidi + Rezervasyon 'Onaylandi' + Odeme (DEMO-...)"]
```

**Neden sonsuza kadar kilitli kalmaz?**
- `roomInventory.js` ve `bookingModel.js` içindeki müsaitlik sorguları her zaman `h.bitis_zamani > UTC_TIMESTAMP(6)` ve `h.birakilma_zamani IS NULL` şartını arar. Süre geçtiği anda eski tutma satırı veritabanından silinmese bile yeni aramalarda görünmez olur; oda otomatik olarak yeniden müsait hale gelir.
- Müşteri talebi gönderdiğinde (`POST /api/v1/booking/holds/:id/confirm`) ödeme hemen yazılmaz; `Rezervasyon` satırı `Beklemede` olarak açılır. Personel `/panel/` üzerinden **Onayla** dediğinde `reservationModel.js` (`approve`) tek bir transaction içinde hem `Rezervasyon.durum = 'Onaylandi'` güncellemesini hem de `Odeme` tablosuna `DEMO-<tutma_id>` kaydını birlikte yazar.

---

## Bölüm 5 — 5 Adımda Postman Rehberi

**Postman nedir ve neden tutuyoruz?** Postman, frontend (tarayıcı) olmadan doğrudan Express API uçlarına HTTP isteği gönderip durum kodlarını (`200`, `201`, `401`, `409`, `410`) ve JSON yanıtlarını test etmemizi sağlar. `postman/` klasöründeki koleksiyon, projenin tüm uçlarının canlı sözleşmesidir ve `newman` ile otomatik olarak da çalıştırılabilir.

1. **Dosyaları İçe Aktar:** Postman'de **Import** düğmesine tıkla ve şu iki dosyayı seç:
   - `postman/OtelYonetim.postman_collection.json`
   - `postman/OtelYonetim.local.postman_environment.json`
2. **Environment Seç:** Sağ üstten `Otel Yönetim — Yerel` ortamını seç. `baseUrl` varsayılan olarak `http://127.0.0.1:3000` (veya müşteri demosu için `onlineBookingBaseUrl` `http://127.0.0.1:3003`) gelir.
3. **Sunucuyu Hazırla:** Docker Compose veya `npm start` ile API ve MySQL'in ayakta olduğundan emin ol.
4. **Hocaya Gösterilecek 3 Temel İstek:**
   - **1) `Başlangıç ve sağlık` → `Readiness — MySQL ve şema hazır` (`GET /api/v1/health/ready`):** Node.js + Express + MySQL bağlantısının ve `OdaTipi` tablosunun canlı çalıştığını tek tıkla kanıtlar (`200 OK`, `{"status":"ready"}`).
   - **2) `Kimlik doğrulama` → `Token olmadan kendi hesabım` (`GET /api/v1/auth/me`) veya `Hazır hesapla giriş` (`POST /api/v1/auth/login`):** Korumalı uçların tokensız `401 UNAUTHORIZED` döndüğünü, doğru bilgilerle `200 OK` + JWT ürettiğini gösterir.
   - **3) `Müşteri rezervasyonu` → `Oda tutma (5 dakika)` (`POST /api/v1/booking/holds`):** Gerçek MySQL transaction kilidiyle 5 dakikalık `RezervasyonTutma` kaydının oluştuğunu (`201 Created`) ve çakışmada `409` döndüğünü gösterir.
5. **Güvenlik Notu:** Yerel environment dosyasına yazdığın gerçek şifreleri ve JWT tokenlarını paylaşma veya Git'e ekleme.
