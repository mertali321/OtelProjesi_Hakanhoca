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

### Örnek 2: `POST /api/v1/booking/holds` (Müşteri Oda Seçimi ve Mutlak 5 Dakikalık Tek Tutma — Controllersız Akış)

1. **Route (`src/routes/bookingRoutes.js`):** `createCustomerAuthenticate` ile müşteri JWT'sini doğrular ve `service.createHold(request.customer, request.body)` çağrısını doğrudan çalıştırır.
2. **Service (`src/services/bookingService.js`):** Ayrı controller olmadığı için `validateBookingInput(body, { hold: true })` ile `roomTypeId` (veya `roomId`), `checkIn`, `checkOut`, `adults`, `children` ve `services` alanlarını burada doğrular, ardından `model.createHold(...)` çağırır.
3. **Model & Envanter (`src/models/bookingModel.js` + `src/models/roomInventory.js`):** `withInventoryTransaction` (`READ COMMITTED`) içinde önce `lockCustomer` ile müşteri satırını, ardından `selectRoomForHold` + `lockRoom` (`FOR UPDATE OF o`) ile uygun fiziksel `Oda` satırını kilitler. `assertRoomBookable` ve `getRoomHoldQuota` ile aynı oda/tarih aralığında tek aktif tutma kuralını (`allowedViewers = 1`, `bitis_zamani > UTC_TIMESTAMP(6)`) doğrular; `fn_oda_tutari` yalnızca gece/sezon bazlı **oda bedelini** hesaplar. Ücretli/ücretsiz ek hizmetler ise `bookingModel.js` içinde ayrı toplanıp dondurulur: `OdaTipiUcretsizHizmet` kapsamındaki hizmetler `0.00 ₺`, seçilen ücretli hizmetler `EkHizmet ... FOR SHARE` üzerinden okunup güncel fiyatıyla `RezervasyonTutmaHizmeti` tablosuna yazılır ve `RezervasyonTutma` tablosuna `baslangic_zamani = UTC_TIMESTAMP(6)`, `bitis_zamani = UTC_TIMESTAMP(6) + INTERVAL 5 MINUTE`, `son_gorulme_zamani = UTC_TIMESTAMP(6)` sütunları kaydedilir.

---

## Bölüm 3 — Büyük Eşleştirme Tablosu

| Ekran | HTTP İsteği | İlgili JS Dosyaları | Dokunduğu MySQL Tabloları | Devreye Giren Trigger / Prosedür / İndeks |
|---|---|---|---|---|
| `/booking/` Müşteri Giriş & Kayıt | `POST /api/v1/customer-auth/register`, `POST /api/v1/customer-auth/login` | `customerAuthRoutes.js` → `customerAuthService.js` → `customerAuthModel.js` | `Misafir`, `Kullanici` | `uq_kullanici_misafir`, `idx_misafir_email`, `kullanici_kimlik_insert` |
| `/booking/` Müsait Oda Türü & Hizmet Arama | `GET /api/v1/booking/room-types`, `GET /api/v1/booking/availability`, `GET /api/v1/booking/services` | `bookingRoutes.js` → `bookingService.js` → `bookingModel.js` | `Oda`, `OdaTipi`, `OdaTipiUcretsizHizmet`, `Rezervasyon`, `RezervasyonTutma`, `Konaklama`, `EkHizmet` | `fn_oda_tutari`, `idx_rezervasyon_oda_tarih`, `idx_tutma_oda_tarih_bitis`, `idx_tutma_aktif_aralik` |
| `/booking/` 5 Dakikalık Tek Oda Tutma & Heartbeat | `POST /api/v1/booking/holds`, `GET /api/v1/booking/holds/current`, `POST /api/v1/booking/holds/:id/heartbeat`, `DELETE /api/v1/booking/holds/:id` | `bookingRoutes.js` → `bookingService.js` → `bookingModel.js`, `roomInventory.js` | `Misafir`, `Oda`, `OdaTipiUcretsizHizmet`, `EkHizmet`, `RezervasyonTutma`, `RezervasyonTutmaHizmeti` | `fn_oda_tutari`, `idx_tutma_misafir_uygunluk`, `idx_tutma_aktif_aralik`, `tutma_onayli_guncelleme` |
| `/booking/` Talep Gönderme & İptal | `POST /api/v1/booking/holds/:id/confirm`, `GET /api/v1/booking/reservations`, `POST /api/v1/booking/reservations/:id/cancel` | `bookingRoutes.js` → `bookingService.js` → `bookingModel.js`, `roomInventory.js` | `RezervasyonTutma`, `Rezervasyon`, `Oda`, `Konaklama` | `rezervasyon_cakisma_insert/update`, `trg_rezervasyon_log_ai/au`, `uq_tutma_rezervasyon` |
| `/panel/` Personel Girişi | `POST /api/v1/auth/login`, `GET /api/v1/auth/me` | `authRoutes.js` → `authController.js` → `authService.js` → `authModel.js` | `Kullanici`, `Personel` | PBKDF2 (`password.js`) + JWT (`token.js`) |
| `/panel/` Oda & Misafir Yönetimi (Kara Liste/Düzenle) | `GET/POST/PATCH/DELETE` `/api/v1/rooms`, `/room-types`, `/guests` (`PATCH /api/v1/guests/:id`) | `roomRoutes/Controller/Service/Model.js`, `guestRoutes...`, `roomTypeRoutes...` | `Oda`, `OdaTipi`, `Misafir` | `idx_misafir_email` (FK hatası `1451` → `409 CONFLICT`) |
| `/panel/rooms/` Oda Paneli: Oda Panosu, Sezon Fiyatları, Ekstralar & Dahil Hizmetler | `GET` `/panel/rooms/`, `GET/POST/PATCH/DELETE` `/api/v1/season-prices`, `/api/v1/extra-services`, `GET/PUT` `/api/v1/room-types/:id/included-services` | `public/rooms/*`, `seasonPriceRoutes/Controller/Service/Model.js`, `extraServiceRoutes/Controller/Service/Model.js`, `roomTypeRoutes/Controller/Service.js`, `includedServiceModel.js` | `Oda`, `OdaTipi`, `SezonFiyati`, `EkHizmet`, `OdaTipiUcretsizHizmet` | `fn_oda_tutari` (sezon fiyatı okuma), `FOR UPDATE` + `FOR SHARE` (atomik dahil hizmet yenileme), `1451` → `409 CONFLICT` |
| `/panel/` Rezervasyon Oluşturma & Onay | `POST /api/v1/reservations`, `POST /api/v1/reservations/:id/approve`, `.../cancel` | `reservationRoutes/Controller/Service/Model.js`, `roomInventory.js` | `Rezervasyon`, `RezervasyonTutma`, `Odeme`, `Oda` | `sp_musait_odalar`, `fn_oda_tutari`, `rezervasyon_cakisma_insert/update`, `trg_rezervasyon_log_ai/au`, `trg_odeme_log_ai` |
| `/panel/` Check-in (Kapıdan Check-in), Adisyon, Ek Hizmet, Ödeme & Check-out | `POST /api/v1/stays/check-in`, `GET /api/v1/stays/:id`, `.../services`, `.../check-out`, `POST /api/v1/payments` | `stayRoutes/Controller/Service/Model.js`, `roomInventory.js` | `Konaklama`, `Rezervasyon`, `Oda`, `KonaklamaHizmeti`, `Odeme`, `RezervasyonTutmaHizmeti` | `uq_konaklama_aktif_oda`, `konaklama_baglama_insert/update`, `sp_konaklama_tutari`, `sp_check_out`, `trg_odeme_log_ai` |
| `/panel/` Raporlar, Bugünkü Gelişler, Ödeme Bekleyen Odalar & İşlem Geçmişi | `GET /api/v1/reports/daily-movements`, `today-arrivals`, `room-status`, `active-holds`, `monthly`, `audit-logs` | `reportRoutes/Controller/Service/Model.js` | `Konaklama`, `Rezervasyon`, `RezervasyonTutma`, `Odeme`, `Oda`, `OdaTipi`, `Misafir`, `IslemLog` | `vw_gunluk_giris_cikis`, `vw_oda_durumu`, `sp_aylik_rapor`, `idx_tutma_aktif_aralik` (`active-holds` doğrudan `RezervasyonTutma` sorgular; `vw_secili_odeme_bekleyen_odalar` ile tutarlı ama `sql/09` geriye dönük uyumlu) |

> **İpucu — Yerel Demo Personel Parolası:** Yeni bir Docker demo konteynerinde `/panel/` girişi için `yonetici` ve `resepsiyon` hesaplarına kendi seçeceğin en az 8 karakterli parolayı tek komutla atayabilirsin:  
> `npm run demo:staff-password -- <SeçtiğinParola>` (farklı proje adı için sonuna `[composeProjectName]` ekle).

---

## Bölüm 4 — Mutlak 5 Dakikalık Tek Tutma, Kampanya Hizmetleri, `sql/10` ve `sql/11` Nasıl Çalışır?

Bu bölüm `sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql` şema yükseltmesi, `sql/11_demo_catalog.sql` demo kataloğu ve güncel **Mutlak 5 Dakikalık Tek Tutma** mekanizmasını hem teknik olarak hem de sözlü sunumda 1 dakikada anlatılacak netlikte özetler.

### 1) Hocaya 1 Dakikada Sözlü Savunma Özeti

> *"Hocam, bir müşteri odayı seçip ödeme/onay adımına geçtiğinde MySQL satır kilidini 5 dakika boyunca açık tutmuyoruz; `FOR UPDATE OF o` satır kilidi yalnızca birkaç milisaniyelik transaction süresince tutulur. 5 dakikalık pencere `RezervasyonTutma` tablosundaki mutlak `bitis_zamani = UTC_TIMESTAMP(6) + INTERVAL 5 MINUTE` sütununda yaşar. Aynı oda ve çakışan tarih aralığı için tek tutma kuralı geçerlidir (`allowedViewers = 1`): süre dolmadıkça veya müşteri tutmayı bırakmadıkça ikinci bir kişi o odayı tutamaz (`409 ROOM_UNAVAILABLE`). Tarayıcı her 20 saniyede bir `/heartbeat` gönderir ama bu sadece `son_gorulme_zamani` alanını günceller, `bitis_zamani` süresini kesinlikle uzatmaz. 5 dakika bittiği anda (`bitis_zamani <= UTC_TIMESTAMP(6)`) tutma düşer (`410 HOLD_EXPIRED`) ve oda otomatik olarak diğer müşterilere açılır. Müşteri süre içinde talebi gönderirse `Rezervasyon` satırı `Beklemede` olarak açılır; personel panelden onayladığında tek transaction içinde hem `Onaylandi` durumuna alınır hem de `Odeme` kaydı yazılır."*

### 2) `sql/10` (Şema + UTC Backfill) ile `sql/11` (Demo Kataloğu) Ayrımı

Veritabanında şema değişikliği ile sahte demo verisi birbirinden bilinçli olarak ayrılmıştır:

- **`sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql` (Yalnız Şema Yükseltmesi + UTC Backfill):**
  - Dosya adı önceki geliştirme aşamasından kalsa da güncel içeriği **yalnızca mutlak 5 dakikalık tek tutma şemasını** kurar; hiçbir demo oda veya sahte hizmet verisi yazmaz.
  - **`OdaTipiUcretsizHizmet` tablosu:** `(oda_tipi_id, hizmet_id)` birincil anahtarıyla hangi oda tipinde hangi ek hizmetlerin ücretsiz olduğunu tutar (`OdaTipi` ve `EkHizmet` tablolarına `ON DELETE CASCADE` yabancı anahtarlıdır). Müşteri `POST /api/v1/booking/holds` yaptığında bu tablodaki hizmetler `RezervasyonTutmaHizmeti` tablosuna `0.00 ₺` (`complimentary: true`) birim fiyatla dondurulur.
  - **`OdaTipi.kampanya_etiketi` sütunu:** Oda tipi kartlarında gösterilen kampanya etiketini tutar (`VARCHAR(80) NULL`).
  - **`RezervasyonTutma` yeni sütunları ve UTC backfill:** `baslangic_zamani` ve `son_gorulme_zamani` sütunları önce `NULL` olarak eklenir, `sql/09` ile önceden yazılmış satırların `baslangic_zamani` değeri `bitis_zamani - INTERVAL 5 MINUTE` ile (yerel saat bulaştırmadan, saf UTC olarak) doldurulur, ardından iki sütun `DATETIME(6) NOT NULL` yapılır.
  - **`idx_tutma_aktif_aralik` bileşik indeksi:** `(oda_id, rezervasyon_id, birakilma_zamani, bitis_zamani, giris_tarihi, cikis_tarihi)` sütunları üzerinde aktif tutma ve tarih çakışması sorgularını hızlandırır.
  - **`vw_secili_odeme_bekleyen_odalar` görünümü (View):** `rezervasyon_id IS NULL AND birakilma_zamani IS NULL AND bitis_zamani > UTC_TIMESTAMP(6)` filtresiyle aktif tutmaları `Oda`, `OdaTipi` ve `Misafir` tablolarıyla birleştirir; `kalan_tekil_saniye`, `odadaki_aktif_bakan_sayisi`, sabit `1 AS izin_verilen_bakan_kotasi` ve `kilit_durumu` (`Secildi_OdemeBekliyor`, beklenmedik çakışma tespitinde `Cakisan_Tutma`) alanlarını üretir.
- **`sql/11_demo_catalog.sql` (Yalnız Demo Kataloğu — `DB_SEED_DEMO=1`):**
  - Gerçek veritabanı yükseltmesinin parçası değildir; `docker/mysql-init.sh` bu dosyayı **yalnızca `DB_SEED_DEMO=1`** ayarlıyken çalıştırır.
  - Tek transaction içinde 5 oda tipini (`Standart Akdeniz Taş Oda`, `Deluxe Deniz Manzaralı Oda`, `Kampanyalı Akdeniz Paketi`, `Panoramik Teras Suit`, `Kral Dairesi`), demo odaları (`201`–`209`), 10 zengin ek hizmeti (`EkHizmet`) ve `OdaTipiUcretsizHizmet` eşleşmelerini idempotent olarak yükler.

### 3) Mutlak 5 Dakikalık Tek Tutma Kuralı, Heartbeat ve Rapor Uçları

- **Tek Tutma Kuralı (`allowedViewers = 1`):** `src/models/roomInventory.js` (`getRoomHoldQuota` ve `assertRoomBookable`) ile `src/models/bookingModel.js` (`ACTIVE_HOLD_FILTER`) aktif tutmayı yalnızca şu koşulla tanımlar:
  `rezervasyon_id IS NULL AND birakilma_zamani IS NULL AND bitis_zamani > UTC_TIMESTAMP(6)` ve yarı-açık tarih örtüşmesi (`giris_tarihi < yeni_cikis AND cikis_tarihi > yeni_giris`).
- **Heartbeat Süreyi Uzatmaz:** Tarayıcı (`public/booking/booking.js`) aktif tutma varken her **20 saniyede bir** (ve sekme tekrar görünür olduğunda) `POST /api/v1/booking/holds/:id/heartbeat` gönderir. `bookingModel.js` içindeki `touchActiveHold` **yalnızca `son_gorulme_zamani = UTC_TIMESTAMP(6)`** sütununu günceller; ilk oluşturulan `bitis_zamani` sabittir. Süre dolduğunda (`bitis_zamani <= UTC_TIMESTAMP(6)`) veya tutma bırakıldığında `410 HOLD_EXPIRED` döner; heartbeat ölü bir tutmayı geri canlandıramaz.
- **`GET /api/v1/reports/active-holds` (`reportModel.findActiveHolds`):** `onlineBookingEnabled` kapalıysa boş dizi (`[]`) döndürür. Açıkken `vw_secili_odeme_bekleyen_odalar` görünümüyle aynı iş kuralını paylaşarak doğrudan `RezervasyonTutma`, `Oda`, `OdaTipi` ve `Misafir` tablolarını `bitis_zamani > UTC_TIMESTAMP(6)` filtresiyle sorgular; `izin_verilen_bakan_kotasi = 1`, `kilit_durumu = 'Secildi_OdemeBekliyor'`, `kalan_tekil_saniye` ve UTC ISO zaman damgalarını döndürür (böylece `sql/10` uygulanmamış saf `sql/09` kurulumlarıyla da geriye dönük uyumludur).
- **`GET /api/v1/reports/today-arrivals` (`reportModel.findTodayArrivals`):** Otel takvimine (`CURRENT_DATE`) göre bugünkü planlı rezervasyon gelişlerini (en güncel bağlı `Konaklama` satırıyla birlikte) ve bugünkü rezervasyonsuz (walk-in) `Konaklama` kayıtlarını `UNION ALL` ile tek listede birleştirir. Fiili giriş saati (`actualArrivalTime`) yerel MySQL `YYYY-MM-DD HH:mm:ss` metni olarak gelir; henüz check-in yapılmadıysa `null` döner ve panel üzerinden tek tıkla `POST /api/v1/stays/check-in` yapılabilir.

```mermaid
flowchart TD
    A["Müşteri Oda Türü Seçer: POST /api/v1/booking/holds"] --> B["withInventoryTransaction Başlar (READ COMMITTED)"]
    B --> C["lockCustomer + selectRoomForHold + lockRoom (FOR UPDATE OF o)"]
    C --> D{"assertRoomBookable: Oda Müsait ve Aktif Tutma Yok mu? (allowedViewers = 1)"}
    D -- "Hayır (Rezervasyon / Konaklama / Aktif Tutma Var)" --> E["409 ROOM_UNAVAILABLE + ROLLBACK"]
    D -- "Evet" --> F["RezervasyonTutma Yazılır (bitis_zamani = UTC + 5 dk) + OdaTipiUcretsizHizmet 0.00 TL"]
    F --> G["COMMIT: Satır Kilidi Anında Bırakılır"]
    G --> H{"5 Dakikalık Pencerede Ne Olur?"}
    H -- "20 sn'de bir Heartbeat" --> I["Yalnızca son_gorulme_zamani Güncellenir (bitis_zamani UZAMAZ)"]
    H -- "5 Dk Dolar veya Müşteri Bırakır (DELETE /holds/:id)" --> J["bitis_zamani <= UTC veya birakilma_zamani Dolu -> 410 HOLD_EXPIRED, Oda Otomatik Açılır"]
    H -- "Süre İçinde Talep Gönderilir: POST /holds/:id/confirm" --> K["Rezervasyon 'Beklemede' Yazılır + tutma.rezervasyon_id Bağlanır"]
    K --> L["Personel Onayı: POST /api/v1/reservations/:id/approve"]
    L --> M["Tek Transaction (reservationModel.approve): Oda Kilidi + Rezervasyon 'Onaylandi' + Odeme (DEMO-...)"]
```

**Neden oda sonsuza kadar kilitli kalmaz?**
- `roomInventory.js`, `bookingModel.js`, `reportModel.js` ve `vw_secili_odeme_bekleyen_odalar` aktif tutmayı her zaman mutlak `bitis_zamani > UTC_TIMESTAMP(6)` koşuluyla filtreler. 5 dakika bittiği saniye, arka planda temizlik işi beklemeden bile eski tutma satırı yeni aramalarda ve kilit kontrollerinde geçersiz sayılır.
- Müşteri talebi gönderdiğinde (`POST /api/v1/booking/holds/:id/confirm`) `submitRequest` son yazma adımında bile `bitis_zamani > UTC_TIMESTAMP(6)` şartını yeniden denetler; ödeme bu aşamada yazılmaz, `Rezervasyon` satırı `Beklemede` olarak açılır. Personel `/panel/` üzerinden **Onayla** dediğinde `reservationModel.js` (`approve`) tek bir transaction içinde hem `Rezervasyon.durum = 'Onaylandi'` güncellemesini hem de `Odeme` tablosuna `DEMO-<tutma_id>` kaydını birlikte yazar.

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
