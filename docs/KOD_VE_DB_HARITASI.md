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

### Örnek 2: `POST /api/v1/booking/holds` (Müşteri Oda Seçimi ve 5 Dakikalık Kademeli Kilit — Controllersız Akış)

1. **Route (`src/routes/bookingRoutes.js`):** `createCustomerAuthenticate` ile müşteri JWT'sini doğrular ve `service.createHold(request.customer, request.body)` çağrısını doğrudan çalıştırır.
2. **Service (`src/services/bookingService.js`):** Ayrı controller olmadığı için `validateBookingInput(body, { hold: true })` ile `roomTypeId` (veya `roomId`), `checkIn`, `checkOut`, `adults`, `children` ve `services` alanlarını burada doğrular, ardından `model.createHold(...)` çağırır.
3. **Model & Envanter (`src/models/bookingModel.js` + `src/models/roomInventory.js`):** `withInventoryTransaction` (`READ COMMITTED`) içinde önce `lockCustomer` ile müşteri satırını, ardından `selectRoomForHold` + `lockRoom` (`FOR UPDATE OF o`) ile uygun fiziksel `Oda` satırını kilitler. `assertRoomBookable` ve `getRoomHoldQuota` ile kademeli bakan kişi kotasını (`activeViewers < allowedViewers`) doğrular; `fn_oda_tutari` yalnızca gece/sezon bazlı **oda bedelini** hesaplar. `OdaTipiUcretsizHizmet` kapsamındaki hizmetler `0.00 ₺`, seçilen ücretli hizmetler `EkHizmet ... FOR SHARE` üzerinden okunup güncel fiyatıyla `RezervasyonTutmaHizmeti` tablosuna yazılır ve `RezervasyonTutma` tablosuna `baslangic_zamani`, `bitis_zamani = UTC_TIMESTAMP(6) + INTERVAL 5 MINUTE`, `son_gorulme_zamani` sütunları kaydedilir.

---

## Bölüm 3 — Büyük Eşleştirme Tablosu

| Ekran | HTTP İsteği | İlgili JS Dosyaları | Dokunduğu MySQL Tabloları | Devreye Giren Trigger / Prosedür / İndeks |
|---|---|---|---|---|
| `/booking/` Müşteri Giriş & Kayıt | `POST /api/v1/customer-auth/register`, `POST /api/v1/customer-auth/login` | `customerAuthRoutes.js` → `customerAuthService.js` → `customerAuthModel.js` | `Misafir`, `Kullanici` | `uq_kullanici_misafir`, `idx_misafir_email`, `kullanici_kimlik_insert` |
| `/booking/` Müsait Oda Türü & Hizmet Arama | `GET /api/v1/booking/room-types`, `GET /api/v1/booking/availability`, `GET /api/v1/booking/services` | `bookingRoutes.js` → `bookingService.js` → `bookingModel.js` | `Oda`, `OdaTipi`, `OdaTipiUcretsizHizmet`, `Rezervasyon`, `RezervasyonTutma`, `Konaklama`, `EkHizmet` | `fn_oda_tutari`, `idx_rezervasyon_oda_tarih`, `idx_tutma_oda_tarih_bitis`, `idx_tutma_kademeli_kilit` |
| `/booking/` 5 Dakikalık Kademeli Oda Tutma & Heartbeat | `POST /api/v1/booking/holds`, `GET /api/v1/booking/holds/current`, `POST /api/v1/booking/holds/:id/heartbeat`, `DELETE /api/v1/booking/holds/:id` | `bookingRoutes.js` → `bookingService.js` → `bookingModel.js`, `roomInventory.js` | `Misafir`, `Oda`, `OdaTipiUcretsizHizmet`, `EkHizmet`, `RezervasyonTutma`, `RezervasyonTutmaHizmeti` | `fn_oda_tutari`, `idx_tutma_misafir_uygunluk`, `idx_tutma_kademeli_kilit`, `tutma_onayli_guncelleme` |
| `/booking/` Talep Gönderme & İptal | `POST /api/v1/booking/holds/:id/confirm`, `GET /api/v1/booking/reservations`, `POST /api/v1/booking/reservations/:id/cancel` | `bookingRoutes.js` → `bookingService.js` → `bookingModel.js`, `roomInventory.js` | `RezervasyonTutma`, `Rezervasyon`, `Oda`, `Konaklama` | `rezervasyon_cakisma_insert/update`, `trg_rezervasyon_log_ai/au`, `uq_tutma_rezervasyon` |
| `/panel/` Personel Girişi | `POST /api/v1/auth/login`, `GET /api/v1/auth/me` | `authRoutes.js` → `authController.js` → `authService.js` → `authModel.js` | `Kullanici`, `Personel` | PBKDF2 (`password.js`) + JWT (`token.js`) |
| `/panel/` Oda & Misafir Yönetimi (Kara Liste/Düzenle) | `GET/POST/PATCH/DELETE` `/api/v1/rooms`, `/room-types`, `/guests` (`PATCH /api/v1/guests/:id`) | `roomRoutes/Controller/Service/Model.js`, `guestRoutes...`, `roomTypeRoutes...` | `Oda`, `OdaTipi`, `Misafir` | `idx_misafir_email` (FK hatası `1451` → `409 CONFLICT`) |
| `/panel/rooms/` Oda Paneli: Oda Panosu, Sezon Fiyatları, Ekstralar & Dahil Hizmetler | `GET` `/panel/rooms/`, `GET/POST/PATCH/DELETE` `/api/v1/season-prices`, `/api/v1/extra-services`, `GET/PUT` `/api/v1/room-types/:id/included-services` | `public/rooms/*`, `seasonPriceRoutes/Controller/Service/Model.js`, `extraServiceRoutes/Controller/Service/Model.js`, `roomTypeRoutes/Controller/Service.js`, `includedServiceModel.js` | `Oda`, `OdaTipi`, `SezonFiyati`, `EkHizmet`, `OdaTipiUcretsizHizmet` | `fn_oda_tutari` (sezon fiyatı okuma), `FOR UPDATE` + `FOR SHARE` (atomik dahil hizmet yenileme), `1451` → `409 CONFLICT` |
| `/panel/` Rezervasyon Oluşturma & Onay | `POST /api/v1/reservations`, `POST /api/v1/reservations/:id/approve`, `.../cancel` | `reservationRoutes/Controller/Service/Model.js`, `roomInventory.js` | `Rezervasyon`, `RezervasyonTutma`, `Odeme`, `Oda` | `sp_musait_odalar`, `fn_oda_tutari`, `rezervasyon_cakisma_insert/update`, `trg_rezervasyon_log_ai/au`, `trg_odeme_log_ai` |
| `/panel/` Check-in (Kapıdan Check-in), Adisyon, Ek Hizmet, Ödeme & Check-out | `POST /api/v1/stays/check-in`, `GET /api/v1/stays/:id`, `.../services`, `.../check-out`, `POST /api/v1/payments` | `stayRoutes/Controller/Service/Model.js`, `roomInventory.js` | `Konaklama`, `Rezervasyon`, `Oda`, `KonaklamaHizmeti`, `Odeme`, `RezervasyonTutmaHizmeti` | `uq_konaklama_aktif_oda`, `konaklama_baglama_insert/update`, `sp_konaklama_tutari`, `sp_check_out`, `trg_odeme_log_ai` |
| `/panel/` Raporlar, Bugünkü Gelişler, Ödeme Bekleyen Odalar & İşlem Geçmişi | `GET /api/v1/reports/daily-movements`, `today-arrivals`, `room-status`, `active-holds`, `monthly`, `audit-logs` | `reportRoutes/Controller/Service/Model.js` | `Konaklama`, `Rezervasyon`, `RezervasyonTutma`, `Odeme`, `Oda`, `OdaTipi`, `Misafir`, `IslemLog` | `vw_gunluk_giris_cikis`, `vw_oda_durumu`, `vw_secili_odeme_bekleyen_odalar`, `sp_aylik_rapor`, `trg_odeme_tutar_kontrol_bi/bu`, `trg_konaklama_hizmeti_kapali_bi` |

> **İpucu — Yerel Demo Personel Parolası:** Yeni bir Docker demo konteynerinde `/panel/` girişi için `yonetici` ve `resepsiyon` hesaplarına kendi seçeceğin en az 8 karakterli parolayı tek komutla atayabilirsin:  
> `npm run demo:staff-password -- <SeçtiğinParola>` (farklı proje adı için sonuna `[composeProjectName]` ekle).

---

## Bölüm 4 — 5 Dakikalık Kademeli Kilit, Kampanya Hizmetleri, `sql/10` ve `sql/11` Nasıl Çalışır?

Bu bölüm `sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql` şema/trigger/view yükseltmesini, `sql/11_demo_catalog.sql` demo kataloğunu ve **5 Dakikalık Kademeli Kilit (`1 → 2 → 3 → 4 ...`)** mekanizmasını hem teknik olarak hem de sözlü sunumda 1 dakikada anlatılacak netlikte özetler.

### 1) Hocaya 1 Dakikada Sözlü Savunma Özeti

> *"Hocam, bir müşteri odayı seçip ödeme/onay adımına geçtiğinde MySQL satır kilidini 5 dakika boyunca açık tutmuyoruz; `FOR UPDATE OF o` satır kilidi yalnızca birkaç milisaniye sürer. İlk müşteri odayı seçtiğinde `RezervasyonTutma` tablosuna kaydı yazılır ve ilk **0–5 dakika** boyunca odaya yalnızca **1 kişi** bakabilir. Müşteri 5 dakika içinde talebi tamamlamaz ve sitede kalmaya devam ederse (tarayıcı her 20 saniyede bir `/heartbeat` ile `son_gorulme_zamani` günceller) oda sonsuza kadar kilitli kalmaz: en eski aktif tutmaya göre her 5 dakikada bir izin verilen bakan kişi kotası 1 artar (**5. dk'da 2, 10. dk'da 3, 15. dk'da 4 kişi**; formül: `1 + FLOOR(gecen_saniye / 300)`). Müşteriler sayfayı kapatıp siteden ayrıldığında 45 saniye içinde aktif bakan listesinden düşerler ve bakan kişi sayısı kendiliğinden azalır. Ödemeyi/talebi ilk gönderen misafir odayı alır, diğer açık tutmalar otomatik serbest bırakılır."*

### 2) `sql/10` (Şema + Trigger + View) ile `sql/11` (Demo Kataloğu) Ayrımı

- **`sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql` (Yalnız Şema, Trigger ve View):**
  - **`OdaTipiUcretsizHizmet` tablosu:** `(oda_tipi_id, hizmet_id)` birincil anahtarıyla hangi oda tipinde hangi ek hizmetlerin ücretsiz (`0.00 ₺`) olduğunu tutar.
  - **`OdaTipi.kampanya_etiketi` + `RezervasyonTutma` zaman sütunları:** `baslangic_zamani`, `son_gorulme_zamani` (UTC backfill ile) ve `idx_tutma_kademeli_kilit` indeksi eklenir.
  - **Güvenlik Trigger'ları:** `trg_odeme_tutar_kontrol_bi/bu` (`Odeme.tutar <= 0` engeli) ve `trg_konaklama_hizmeti_kapali_bi` (kapanmış konaklamaya ek hizmet engeli).
  - **`vw_secili_odeme_bekleyen_odalar` görünümü:** Yarı-açık tarih örtüşmesiyle aktif bakan sayısını, `1 + FLOOR(gecen_saniye / 300)` kotasını ve kilit durumunu (`Secildi_OdemeBekliyor` / `Kademeli_OrtakHavuz`) hesaplar; personel panelindeki `GET /api/v1/reports/active-holds` doğrudan bu görünümü okur.
- **`sql/11_demo_catalog.sql` (Yalnız Demo Kataloğu — `DB_SEED_DEMO=1`):**
  - 5 oda tipini (`Standart Akdeniz Taş Oda`, `Deluxe Deniz Manzaralı Oda`, `Kampanyalı Akdeniz Paketi`, `Panoramik Teras Suit`, `Kral Dairesi`), demo odaları (`201`–`209`), 10 zengin ek hizmeti (`EkHizmet`) ve `OdaTipiUcretsizHizmet` eşleşmelerini idempotent olarak yükler.

### 3) Kademeli Kilit Formülü, Heartbeat ve Rapor Uçları

- **Aktif Tutma Koşulu:** `rezervasyon_id IS NULL AND birakilma_zamani IS NULL AND (bitis_zamani > UTC_TIMESTAMP(6) OR son_gorulme_zamani > UTC_TIMESTAMP(6) - INTERVAL 45 SECOND)`.
- **Kota Formülü (`getRoomHoldQuota` & `vw_secili_odeme_bekleyen_odalar`):**
  `allowedViewers = 1 + FLOOR(GREATEST(0, TIMESTAMPDIFF(SECOND, MIN(baslangic_zamani), UTC_TIMESTAMP(6))) / 300)` (`0–5 dk: 1`, `5–10 dk: 2`, `10–15 dk: 3`, `15–20 dk: 4 ...`).
- **Siteden Ayrıldıkça Azalma:** Müşteri sekmeden ayrıldığında `pagehide` anında `DELETE /holds/:id` gönderilir; bağlantı kopsa bile 45 sn içinde heartbeat kesildiği için aktif bakan sayısından düşer.
- **Checkout Eşzamanlılık Koruması (`stayModel.js`):** Hem `addStayService` hem `createPayment` (`stayId` varken) `Konaklama` satırını transaction içinde `FOR UPDATE` ile kilitler; böylece `sp_check_out` ile yarış yaşanmaz.

```mermaid
flowchart TD
    A["Müşteri Oda Türü Seçer: POST /api/v1/booking/holds"] --> B["withInventoryTransaction Başlar (READ COMMITTED)"]
    B --> C["lockCustomer + selectRoomForHold + lockRoom (FOR UPDATE OF o)"]
    C --> D{"assertRoomBookable + getRoomHoldQuota: activeViewers < allowedViewers mi?"}
    D -- "Hayır (Rezervasyon / Konaklama / Kota Dolu)" --> E["409 ROOM_UNAVAILABLE + ROLLBACK"]
    D -- "Evet" --> F["RezervasyonTutma Yazılır (baslangic_zamani, bitis_zamani +5 dk, son_gorulme_zamani) + Ücretsiz Hizmetler 0.00 TL"]
    F --> G["COMMIT: Satır Kilidi Anında Bırakılır"]
    G --> H{"Ödeme Ekranında Ne Olur?"}
    H -- "Müşteri Sitede (20 sn Heartbeat)" --> I["5 dk Dolunca Kota 1 -> 2 -> 3 -> 4 ... Kademeli Artar"]
    H -- "Müşteri Ayrılır (DELETE veya >45 sn Heartbeat Yok)" --> J["Aktif Bakan Sayısı ve Kota Kendiliğinden Azalır"]
    H -- "İlk Talep Gönderilir: POST /holds/:id/confirm" --> K["Rezervasyon 'Beklemede' Yazılır + Rakip Tutmalar Düşürülür"]
    K --> L["Personel Onayı: POST /api/v1/reservations/:id/approve"]
    L --> M["Tek Transaction (reservationModel.approve): Oda Kilidi + Rezervasyon 'Onaylandi' + Odeme (DEMO-...)"]
```

**Neden oda sonsuza kadar kilitli kalmaz?**
- Müşteri siteden ayrılırsa (`DELETE` veya 45 sn sinyalsizlik) tutma otomatik düşer. Müşteri sitede kalsa bile 5 dakika sonunda tekil kilit kalkar ve oda kademeli ortak havuza (`2, 3, 4 ...` kişi) açılarak talebi ilk gönderen misafire verilir.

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
