# Otel Yönetim Sistemi — Ajan devir notu

**Durum:** Zeytin & Taş Butik Otel görselli müşteri vitrini (`/booking/`), 4 katmanlı MVC sadeleştirmesi (`src/utils/validators.js` + Türkçe SQL/trigger notları), `docs/KOD_VE_DB_HARITASI.md` ve tam doğrulama tamamlandı (`http://127.0.0.1:3003`). **Son güncelleme:** 6 Aralık 2026.

## Antigravity veya Claude Code ile devral

1. Güncel **yerel proje klasörünü** aç. GitHub kopyasına dayanıyorsan önce `git status --short` ile yerel dosyaların o kopyada da bulunup bulunmadığını kontrol et. Özellikle `src/`, `public/booking/`, `sql/09_online_booking.sql` ve `tests/onlineBooking.integration.test.js` dosyalarını ve klasörlerini kontrol et.
2. [Çalışma kuralları](AGENTS.md), bu dosyanın **Eklenenler ve doğrulama** ile **Yapılacaklar** bölümleri, ardından [hedefler](PROJECT_PLAN.md) ve [beceri kataloğu](SKILLS.md) okunur. [PROGRESS.md](PROGRESS.md) üstte en yeni test sonucunu verir.
3. Yerel örnekte müşteri sayfası `http://127.0.0.1:3003/booking/`, panel `http://127.0.0.1:3003/panel/`, veritabanı hazır olma kontrolü `http://127.0.0.1:3003/api/v1/health/ready`. Başka bir makinede [ayrı demo kurulumunu](docs/SETUP.md#müşteri-rezervasyonu-için-yerel-demo) izle. Müşteri özelliği için `ONLINE_BOOKING_ENABLED=1` gerekir.
4. Yakın zamanda tamamlanan müşteri ve personel akışını referans al. Yeni iş isteğine göre kodu değiştir ve her iş paketinden hemen sonra bu dosyada değişen dosyaları, davranışları, test ortamını, sonucu ve kalan işleri kaydet.

> Otel Yönetim Sistemi’ni bu klasörden devral. Önce `AGENTS.md`, `PROJECT_HANDOFF.md`, `PROGRESS.md` ve `SKILLS.md` dosyalarını oku. Güncel davranışı ve kalan işi kaynak dosyalarla eşleştir. Türkçe iletişim kur ve her iş paketinden sonra devir notunu güncelle.

**Yayın öncesi açık iş:** Uzak MySQL ve Vercel doğrulaması bekliyor. Eski personel ödeme uçları ve dağıtım hakkında önceki inceleme [güvenlik raporunda](security_best_practices_report.md) kayıtlı. Çevrimiçi talebin onay ve ön ödeme kuralları bundan sonraki bölümde günceldir.

**Vercel kapsamı:** Vercel bağlantısı, uygulamayı hocaya göstermek ve ek puan almak için erişilebilir bir ders demosu olacak. Sahte misafirler ve demo ödeme kayıtları kullanılacak. Ödeme yöntemi ve tutar uygulamanın MySQL veritabanına kaydedilir. Banka veya ödeme sağlayıcısı entegrasyonu, kart bilgisi toplama ve para tahsil etme ders demosunun kapsamı dışındadır.

## Proje ve amaç

Bu, veritabanı dersi için geliştirilen bir otel yönetim sistemi. Müşteri oda ve hizmet seçip rezervasyon talebi gönderir. Yönetici ve resepsiyonist aynı panelden talebi onaylar, iptal eder veya sıfırdan rezervasyon oluşturur. Panelde gelir, doluluk ve işlem geçmişi de yer alır. Öğrenci için ilk kaynak [sunum ve çalışma rehberi](docs/SUNUM_REHBERI.md).

Proje Node.js 26, Express 5, MySQL 8 ve `mysql2` kullanır. SQL sorguları doğrudan ve parametrelidir. İki arayüz düz HTML, CSS ve JavaScript kullanır. Personel isteklerinde `route → controller → service → model → MySQL` akışı vardır. Müşteri rezervasyon rotası yanıtı doğrudan servis sonucundan oluşturur.

## Eklenenler ve doğrulama

| Alan | Mevcut durum |
|---|---|
| Veritabanı | SQL 01–08 temel şema ve örnek verileri korur. `sql/09_online_booking.sql`, `RezervasyonTutma` ve `RezervasyonTutmaHizmeti` tablolarını, fiyat kaydını koruyan trigger'ları ve çevrimiçi konaklama hesabını ekler. İlk kurulum izinleri `docker/mysql-init.sh` içindedir. |
| Backend | Express, mysql2 ve parametreli SQL. [API sözleşmesi](docs/API.md) müşteri hesabını, rezervasyon rotalarını, personel onayını ve hata durumlarını listeler. Ortak oda kilidi ve müsaitlik sorguları `src/models/roomInventory.js` içindedir. |
| Yerel ortam | Doğrulanmış müşteri demosu, `otel-booking-mxa7v8yg` adlı ayrı Compose projesi ve MySQL volume’ü ile 3003 portunda çalıştırıldı. Mevcut kurulumun 3000 portu, bu demo ortamından ayrıdır. |
| Test | `npm test`: **157 geçti, 3 koşullu atlandı, 0 başarısız** (10 yeni `validators.test.js` testi dahil). İzole gerçek MySQL 8.4 (`http://127.0.0.1:3003`) eşzamanlılık testi geçti. Newman **13 istek / 29 kontrol, 0 hata**. Tarayıcıda `/booking/` (`1280x800` ve `390x844` taşmasız) ve `/panel/` sıfır konsol/ağ hatasıyla doğrulandı; 7 otel/oda/hizmet görseli `200 OK` döndürdü. |
| Arayüz | `public/booking/` altında 7 yerel görselli (`public/booking/images/*.jpg`) **Zeytin & Taş Butik Otel** vitrini + 5 dk kilit sayacı; `public/index.html` + `public/styles.css` personel paneli cilası. İki ekran da sıfır harici CDN ve CSP-güvenli düz HTML/CSS/JS kullanır. |
| Eğitim ve kod sadeliği | 4 katmanlı MVC korunarak `src/utils/validators.js` ortak doğrulayıcısı ayrıştırıldı; `stayModel.js`, `reservationModel.js`, `bookingModel.js`, `roomInventory.js` içine Türkçe `Amaç / Tablolar / SQL Kuralları` açıklamaları eklendi. Tek sayfalık [Kod–Veritabanı Haritası](docs/KOD_VE_DB_HARITASI.md) ve sade Postman açıklamaları hazır. |
| Yayın paketi | `api/index.js`, `vercel.json` ve [dağıtım belgesi](docs/DEPLOYMENT.md) hazır. Harici MySQL TLS, uzak veritabanı geçişi ve Vercel demosu henüz doğrulanmadı. |
| Personel girişi | PBKDF2 parola doğrulaması, 15 dakikalık JWT ve `Yonetici` / `Resepsiyon` rol kontrolü hazır. |
| Beceri aktarımı | [SKILLS.md](SKILLS.md) kaynakları, sabit sürümlü indirmeleri ve Antigravity / Claude Code taşıma adımlarını listeler. |

Uygulama dosyalarının önemli bir bölümü yerel çalışma dizininde ve Git takibi bekliyor. Başka ortamda devralırken çalışma dizinini GitHub kopyasıyla karşılaştır. `.env` dosyasını yerelde tut.

## Yapılacaklar

1. Personel panelinde ve müşteri sayfasında öğrenci sunum provasını [çalışma rehberiyle](docs/SUNUM_REHBERI.md) yapabilir.
2. Yayın hedefi için mevcut ya da uzak veritabanına `09_online_booking.sql` ve sınırlı izinleri uygulamadan önce ayrı onay gerekir. Ardından harici MySQL TLS bağlantısı ve Vercel demosu sınanır.
3. Ön ödemeli çevrimiçi rezervasyonun sonradan iptal ve iade işlemi ayrı kapsamdır. Beklemedeki talep panelden iptal edilebilir.

## Aktif çalışma ve devir kaydı

### 6 Aralık 2026 · Zeytin & Taş Butik Otel vitrini, MVC sadeleştirme ve Swarm teslimi

- **Orkestratör ve Swarm Yapısı:** Orkestratör `Gemini 4 Neon (High)` (`gemini-4-neon-high`), tüm Swarm alt ajanları `Gemini 4 Hydrogen (Medium)` (`gemini-4-hydrogen-medium`) ile çalıştı; her çalışan çıktısını ve test sonucunu Swarm panosu üzerinden bildirdi.
- **Görsel Set (`public/booking/images/`):** Yapay zekâ ile Akdeniz butik taş otel konseptinde 7 tutarlı `.jpg` görsel üretildi (`hero-hotel.jpg`, `room-standart.jpg`, `room-deluxe.jpg`, `room-suit.jpg`, `service-breakfast.jpg`, `service-spa.jpg`, `service-parking.jpg`).
- **Otel Sitesi & Panel (`hotel-ui-dev`):** `public/booking/index.html`, `booking.css`, `booking.js` tamamen **Zeytin & Taş Butik Otel** vitrini (hero + arama barı, Oda Koleksiyonu, Olanaklar, resimli müsait oda/ek hizmet kartları ve mevcut 5 dk oda kilidi) olarak yenilendi; tüm fonksiyonel DOM ID’leri korundu. `public/index.html` ve `public/styles.css` panel başlığı markayla uyumlu hale getirildi ve oturum açılmış panel üst çubuğuna `/booking/` geçiş bağlantısı eklendi. `src/app.js` içinde `GET /` yalnızca `Accept` başlığında `text/html` varsa `/booking/` adresine yönlendirir; API ve Newman istekleri (`*/*`, `application/json`) JSON almaya devam eder.
- **MVC Sadeleştirme & SQL Köprüsü (`backend-simplify-dev`):** Mevcut 4 katmanlı MVC dosya düzeni korunarak `src/utils/validators.js` + `tests/validators.test.js` (10 test) eklendi; `roomTypeController.js`, `roomController.js`, `reservationController.js`, `stayController.js` ve `guestService.js` ortak doğrulayıcıyı kullanacak şekilde sadeleştirildi. `roomInventory.js`, `bookingModel.js`, `reservationModel.js` ve `stayModel.js` içindeki tüm kritik fonksiyonların üstüne Türkçe `Amaç / Tablolar / SQL Kuralları` blokları eklendi.
- **Eğitim Haritası & Postman (`docs-postman-dev`):** Yeni başlayan öğrencinin projeyi 10 dakikada kavrayabilmesi için [docs/KOD_VE_DB_HARITASI.md](docs/KOD_VE_DB_HARITASI.md) (5 araç özeti, 4 katman akışı, büyük ekran→JS→MySQL→trigger/prosedür tablosu, 5 dk kilit Mermaid diyagramı ve 5 adımlı Postman rehberi) eklendi; `postman/OtelYonetim.postman_collection.json` klasör açıklamaları istekler/testler bozulmadan sadeleştirildi.
- **Doğrulama (`qa-verifier` + `browser`):** `npm test` **157/160 geçti** (3 koşullu atlanan, 0 başarısız), `node --check` tüm JS dosyalarında geçti, `otel-booking-mxa7v8yg` (`3003`) yeniden derlenip sağlıklı ayağa kalktı, 7 görsel HTTP `200` döndü, Newman **13 istek / 29 kontrol / 0 hata** verdi, gerçek MySQL eşzamanlılık testi geçti ve tarayıcıda masaüstü/mobil görünüm sıfır konsol/ağ hatasıyla doğrulandı.

### Müşteri rezervasyon akışı · Yerelde doğrulandı

- 6 Aralık kapsamı: kullanıcı projeyi kendisi öğrenip anlatacak. Müşteri web ekranı talebi gönderir, resepsiyon veya yönetici onaylar ya da kendi rezervasyonunu açar. Alıştırma rehberi ve kodda başlanacak dosyalar README üzerinden bulunur.
- Müşteri arayüzünde düğme ve geri bildirimler talep akışına uyarlandı. Müşteri oturumu açarken kayıt/giriş yanıtındaki profil doğrudan kullanılıyor. Resepsiyon onayı için mevcut `Beklemede` durumu kullanılıyor. Ayrı bir şema değişikliği gerekmiyor.
- `bookingModel.submitRequest` mevcut `/holds/:id/confirm` yolundan çağrılır. Talebi kaydeder ve aynı ayırmanın tekrar gönderiminde mevcut rezervasyonu döndürür. `POST /api/v1/reservations/:id/approve` personelle sınırlıdır. Bekleyen çevrimiçi talebin durumunu ve demo ödemesini birlikte yazar. Genel ödeme ucu, bu tür rezervasyona konaklamasız ikinci bir ödeme eklemeyi reddeder.
- Personel panelinde bekleyen satırın **Onayla** düğmesi, müşteri geçmişinde **Resepsiyon onayı bekliyor** etiketi var. Mevcut panel formu sıfırdan rezervasyon oluşturur. Postman, API belgesi ve eğitim notları yeni akışla eşleşiyor.
- Alt ajan teslimleri: müşteri modelinde ödeme yazmadan `Beklemede` talep ve tekrar gönderim, personel API’sinde onay ve ödeme koruması, panelde satır eylemleri, izole entegrasyon senaryoları ve öğrenci öğrenme rehberi. Ana ajan müşteri ekranını sadeleştirdi, belgeleri birleştirdi ve gerçek MySQL ile Edge üzerinde akışı doğruladı.
- Son testler: `npm test` 147 başarılı ve 3 koşullu atlanan. Üç gerçek MySQL entegrasyon testi ayrıca geçti. Gerçek süre testi yaklaşık 301 saniyede tamamlandı. Edge’de müşteri talebi ve personel onayı iki oturumda, personelin sıfırdan rezervasyonu ayrı formda sınandı. Newman iki açık isteği ve dört kontrolü geçti.
- Kaldığı yerden açmak için `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg up --build -d --wait` kullan. Bu proje yalnızca sahte kullanıcı ve test verisi depolar. Mevcut DB ve uzak Vercel hedefi için ayrı onay ve doğrulama gerekir.

| Davranış | Devam ederken açılacak dosya |
|---|---|
| Müşteri hesabı, ayrı JWT ve PBKDF2 | `src/routes/customerAuthRoutes.js`, `src/services/customerAuthService.js` |
| Beş dakikalık ayırma, tarih çakışması ve talep kaydı | `src/models/bookingModel.js`, `src/models/roomInventory.js` |
| Personel onayı, tek demo ödeme ve iptal | `src/routes/reservationRoutes.js`, `src/models/reservationModel.js` |
| Check-in, ek hizmet aktarımı ve ödeme koruması | `src/models/stayModel.js`, `sql/09_online_booking.sql` |
| Gerçek MySQL davranışını yeniden deneme | `tests/onlineBooking.integration.test.js`. `ONLINE_BOOKING_TEST_URL` izole yerel adrese ayarlanır. Zaman aşımı ve personel senaryosu için gereken ek değişkenler test dosyasında belirtilir. |

### 5 Aralık 2026 · Demo kapsamı

- Kullanıcı Vercel’in ders sunumu için olduğunu netleştirdi. Ödeme akışının `src/models/stayModel.js:472–494` içinde MySQL kaydı oluşturduğu ve ödeme sağlayıcısına çağrı içermediği doğrulandı.
- Ödeme ve rezervasyon bulgularını demo kayıtlarının ve raporların tutarlılığı açısından ele al. Gerçek ödeme sağlayıcısı ekleme. Bu kapsam netleştirmesinde uygulama koduna veya veriye değişiklik uygulanmadı.

### 5 Aralık 2026 · AntiGravity güvenlik incelemesi

| Alt ajan iş paketi | Bulgular ve değerlendirme |
|---|---|
| Rezervasyon, konaklama ve ödeme | Ödeme ilişkisi, checkout eşzamanlılığı, durum geçişleri ve fiyat tutarlılığı açıkları doğrulandı. En yüksek öncelikli düzeltmeler. |
| Oda ve misafir | Aktif konaklamayla çelişen oda durumu ve gereğinden geniş kimlik verisi yanıtı saptandı. 39 CRUD testi geçti. |
| Altyapı | Uzak DB sunucu adı doğrulaması, proxy arkasındaki giriş sınırı ve Vercel statik başlıkları incelendi. Gerçek dağıtım sınanmadı. |
| Panel ve raporlar | Çıkışta hassas verinin bellekte kalması ve önbellek politikasının kapsamı incelendi. Yönetici raporlarında sunucu tarafı rol kontrolü doğrulandı. |
| Bağımsız test kapsamı | Başarılı testlerin hesap eşleşmesini ve checkout yanındaki yarışları kapsamadığı doğrulandı. Alt ajan bulguları ana ajan tarafından birleştirildi. |

Eklenen dosya `security_best_practices_report.md`. Beceri kaydı `SKILLS.md` içine eklendi. Ana doğrulama `npm test` **106/106**, `npm audit --omit=dev` **0 bilinen uyarı**. Ürün koduna düzeltme uygulanması ve izole MySQL regresyon testleri sırada.

Bu bölüm uygulamayla birlikte güncellenir. Yeni dosya veya davranış eklendiğinde, test çalıştırıldığında ve sonraki adım değiştiğinde sonucu hemen buraya kaydet. Devralan ajan çalışmaya önce bu bölümü ve yukarıdaki yapılacakları okuyarak başlar.

### 5 Aralık 2026 · Hedef 5–8 iş paketleri (Swarm ile tamamlandı)

| İş paketi | Durum | Devir bilgisi |
|---|---|---|
| Rezervasyon yönetimi (`reservations-dev`) | Doğrulandı | `src/models/reservationModel.js`, `src/services/reservationService.js`, `src/controllers/reservationController.js`, `src/routes/reservationRoutes.js`, `tests/reservations.test.js` (8/8 test). `/api/v1/reservations`: `/availability` (`sp_musait_odalar`), `GET`, `GET /:id`, `POST` (`fn_oda_tutari` + `REZ-` kodu), `PATCH /:id`, `POST /:id/cancel`. Trigger `45000` çakışmaları `409 CONFLICT` olarak döner. |
| Konaklama ve ödeme (`stays-payments-dev`) | Doğrulandı | `src/models/stayModel.js`, `src/services/stayService.js`, `src/controllers/stayController.js`, `src/routes/stayRoutes.js`, `tests/stays.test.js` (10/10 test). `/api/v1/stays` (`extra-services`, `GET`, `GET /:id` + `sp_konaklama_tutari`, `POST /check-in` transaction, `POST /:id/services`, `POST /:id/check-out` via `sp_check_out`) ve `/api/v1/payments` (`GET`, `POST`). |
| Raporlar, geçmiş ve web paneli (`reports-panel-dev`) | Doğrulandı | `src/models/reportModel.js`, `src/services/reportService.js`, `src/controllers/reportController.js`, `src/routes/reportRoutes.js`, `tests/reports.test.js` (6/6 test) + `public/index.html`, `public/styles.css`, `public/app.js`. `/api/v1/reports` (`daily-movements`, `room-status`, `monthly` via `sp_aylik_rapor`, `audit-logs` via `IslemLog.islem_zamani`) ve `DESIGN.md` uyumlu CSP-güvenli düz HTML/CSS/JS panel (`/panel/`). |
| Altyapı, yayın paketi ve Postman (`deploy-infra-dev`) | Doğrulandı | `docker/mysql-init.sh` (8 tablo yazma + 1 function + 5 procedure `EXECUTE` asgari yetkileri), `src/config/env.js` & `src/config/database.js` (`DB_SSL`, `DB_SSL_CA`, `DB_CONNECTION_LIMIT`), `api/index.js`, `vercel.json`, `.env.example`, `docs/DEPLOYMENT.md` (Vercel + Ubuntu/Nginx) ve 3 yeni Postman klasörü (`Rezervasyonlar`, `Konaklama ve ödeme`, `Raporlar ve geçmiş`). |
| Bütünleştirme ve E2E doğrulama (`integrator-verifier`) | Doğrulandı | `src/app.js` ve `Dockerfile` (`public/` kopyası) güncellendi. `npm test` 106/106 geçti. Kalıcı Docker stack güncellendi, Newman 13/13 istek ve 29/29 kontrol geçti. İzole temiz kurulum MySQL 8.4 üzerinde `EkHizmet` yazma reddi (`ERROR 1142`), paralel rezervasyon yarış testi (`[201, 409]`), check-in/ek hizmet/ödeme/`sp_check_out`/tekrar çıkış reddi (`409`), rapor/audit ve `/panel/` statik kontrolleri geçti; geçici ortam temizlendi. |

### 3 Aralık 2026 · Hedef 4 iş paketleri (Swarm ile tamamlandı)

| İş paketi | Durum | Devir bilgisi |
|---|---|---|
| Ortak hata sözleşmesi | Eklendi | `src/utils/errors.js` (`createAppError`) eklendi ve `src/middlewares/errorHandler.js` `expose` edilen domain hatalarını (`VALIDATION_ERROR` 400, `RESOURCE_NOT_FOUND` 404, `CONFLICT` 409) standart `{ error: { code, message } }` biçiminde döndürecek şekilde genişletildi. |
| Oda türleri (`room-types-dev`) | Doğrulandı | `src/models/roomTypeModel.js`, `src/services/roomTypeService.js`, `src/controllers/roomTypeController.js`, `src/routes/roomTypeRoutes.js` ve `tests/roomTypes.test.js` (23 test) eklendi. `/api/v1/room-types` altında `GET`, `GET /:id`, `POST`, `PATCH /:id`, `DELETE /:id` çalışıyor. |
| Odalar (`rooms-dev`) | Doğrulandı | `src/models/roomModel.js`, `src/services/roomService.js`, `src/controllers/roomController.js`, `src/routes/roomRoutes.js` ve `tests/rooms.test.js` (8 test) eklendi. `/api/v1/rooms` altında `GET` (filtreli), `GET /:id`, `POST`, `PATCH /:id`, `PATCH /:id/status` ve `DELETE /:id` çalışıyor. |
| Misafirler (`guests-dev`) | Doğrulandı | `src/models/guestModel.js`, `src/services/guestService.js`, `src/controllers/guestController.js`, `src/routes/guestRoutes.js` ve `tests/guests.test.js` (8 test) eklendi. `/api/v1/guests` altında `GET` (`search`, `blacklisted`, `limit`, `offset`), `GET /:id`, `POST`, `PATCH /:id`, `DELETE /:id` çalışıyor. |
| MySQL yetkileri ve Postman (`infra-postman`) | Doğrulandı | `docker/mysql-init.sh` içine yalnızca `OdaTipi`, `Oda`, `Misafir` için `GRANT INSERT, UPDATE, DELETE` eklendi. `postman/OtelYonetim.postman_collection.json` içine `Oda türleri`, `Odalar`, `Misafirler` klasörleri (15 yeni istek) ve ortam dosyasına devre dışı `roomTypeId`, `roomId`, `guestId` yer tutucuları eklendi. |
| Bütünleştirme ve doğrulama (Ana ajan) | Doğrulandı | Üç yeni rota `src/app.js` içine bağlandı. `npm test` ile 82/82 test geçti. Kalıcı Docker volume’ünde `GRANT` uygulandı ve `app` yeniden derlendi. Ana yerel API’de Newman 10 istek / 23 kontrol geçti. İzole temiz kurulum Docker MySQL 8.4 (`otel_stage4_isolated`) üzerinde `EkHizmet` yazma reddi (`ERROR 1142`) ve 19/19 gerçek HTTP E2E kontrolü geçti; izole ortam temizlendi. |
| Belgeler ve eğitim notu | Güncellendi | `docs/API.md`, `docs/SETUP.md`, `docs/EDUCATION_STAGE_4.md`, `README.md`, `PROGRESS.md` ve `PROJECT_HANDOFF.md` güncellendi. |

### Hedef 4 API sözleşmesi

- **Oda türleri (`/api/v1/room-types`):**
  - `GET /`, `GET /:id` (`Yonetici`, `Resepsiyon`) — `oda_tipi_id ASC` sıralı. Mevcut demo oda türleri: `Standart` (2 kişi, 1 yatak, 22 m², 1200 TRY), `Deluxe` (3 kişi, 2 yatak, 30 m², 1750 TRY), `Suit` (4 kişi, 3 yatak, 42 m², 2450 TRY).
  - `POST /`, `PATCH /:id`, `DELETE /:id` (`Yonetici` only) — `POST` gövdesi: `{ name, capacity, bedCount, description?, squareMeters?, defaultPrice }` (`201 Created`). İlişkili oda/talep varken silme `409 CONFLICT` (MySQL errno 1451).
- **Odalar (`/api/v1/rooms`):**
  - `GET /` (`roomTypeId`, `status`, `floor` filtreli), `GET /:id`, `PATCH /:id/status` (`Yonetici`, `Resepsiyon`) — `OdaTipi` ile `INNER JOIN` yaparak `roomTypeName` döndürür.
  - `POST /`, `PATCH /:id`, `DELETE /:id` (`Yonetici` only) — `POST` gövdesi: `{ roomTypeId, roomNumber, floor, status?, view?, smokingAllowed? }` (`201 Created`). Tekrarlayan oda numarası `409 CONFLICT` (1062), olmayan `roomTypeId` `404 RESOURCE_NOT_FOUND` (1452), ilişkili kayıt varken silme `409 CONFLICT` (1451).
- **Misafirler (`/api/v1/guests`):**
  - `GET /` (`search`, `blacklisted`, `limit`, `offset` filtreli), `GET /:id`, `POST /`, `PATCH /:id` (`Yonetici`, `Resepsiyon`) — `POST` gövdesi: `{ firstName, lastName, phone, nationalId?, passportNumber?, email?, birthDate?, nationality?, gender?, blacklisted?, blacklistReason? }` (`201 Created`).
  - `DELETE /:id` (`Yonetici` only) — ilişkili rezervasyon/konaklama varken `409 CONFLICT` (1451).

### 2 Aralık 2026 · Beceri aktarımı ve alt ajan raporları

| İş paketi | Rapor | Ana ajanın uyguladığı karar |
|---|---|---|
| Beceri ve referans denetimi | `skills` 14 kurulu becerinin `SKILL.md` kaynaklarını ve 6 referans dosyasını doğruladı. | Kaynaklar, indirme bağlantıları ve kullanım alanları `SKILLS.md` içine yazıldı. |
| Antigravity aktarımı | `delivery` resmî belgelerde proje yolunun `.agents/skills` olduğunu ve beceri klasörünün tamamının taşınması gerektiğini doğruladı. | Antigravity ve Claude Code adımları, ilk devir mesajı ve seçili klasörleri kopyalayan PowerShell komutu belgelendi. |
| Proje devri ve raporlama | `routines` Hedef 4’ün henüz başlamadığını, eski özetin yalnızca Hedef 2 uçlarını gösterdiğini ve ortak belgelere paralel yazım riskini belirledi. | Özet altı HTTP ucunu ve Hedef 3 testlerini kapsayacak şekilde güncellendi. Ortak devir kayıtlarının sorumluluğu ana ajana verildi. |
| Bütünleşik doğrulama | Ana ajan geçici klasöre 14 beceriyi kopyaladı. Her klasörün dosya sayısı ve `SKILL.md` hash’i kaynakla eşleşti. Belge bağlantıları ve 43 otomatik test de geçti. | Dosya aktarımı doğrulandı. Hedef ajanda becerinin keşfi ve araç bağımlılıkları, aktarım yapılan ortamda kontrol edilir. |

Bu çalışma belge ve aktarım hazırlığı kapsamındadır. Hedef 4 henüz başlamadı.

### Hedef 3 iş paketleri

| İş paketi | Durum | Devir bilgisi |
|---|---|---|
| Başlangıç kontrolü | Tamamlandı | Mevcut Express giriş noktaları ile `Kullanici` ve `Personel` şeması incelendi. Demo kayıtlar PBKDF2-SHA256 biçiminde. |
| HTTP kimlik arayüzü | Eklendi | `src/routes/authRoutes.js`, `src/controllers/authController.js` ve `src/middlewares/auth.js` giriş, oturum profili ve yönetici kontrolünü tanımlıyor. Rota `src/app.js` içine bağlandı ve merkezi hata yanıtları genişletildi. |
| Kimlik doğrulama çekirdeği | Eklendi | `src/utils/password.js`, `src/utils/token.js`, `src/models/authModel.js`, `src/services/authService.js` mevcut hash biçimini doğruluyor, JWT üretiyor, kullanıcıyı parametreli SQL ile okuyor ve çalışan aktifliğini denetliyor. |
| Yapılandırma | Eklendi | `src/config/env.js`, `src/server.js`, `.env.example` ve `compose.yaml` JWT anahtarını uygulamaya taşıyor. Başlangıç için en az 32 bayt gerekiyor. Yerel anahtar tanımlandı ve Compose yapılandırma kontrolü geçti. |
| Paketler | Eklendi | JWT imzası ve giriş hız sınırı için `jsonwebtoken` ve `express-rate-limit` kuruldu. Bağımlılık sürümleri `package-lock.json` dosyasında. |
| Otomatik testler | Doğrulandı | `tests/auth.test.js` eklendi. `npm test` ile 34 yeni kimlik testi ve 9 sağlık testi geçti. MySQL arayüzü taklit edildi, HTTP ve kriptografi gerçek çalıştı. |
| İzole MySQL doğrulaması | Doğrulandı | Ayrı Compose projesinde iki sentetik çalışan hesabıyla 7 gerçek HTTP kontrolü geçti. İki rolün girişi, oturum profili, yönetici erişimi, resepsiyoniste 403, tokensız istek ve yanlış parola doğrulandı. Ana veritabanındaki hesaplara yazılmadı. |
| Ana yerel çalışma | Doğrulandı | Varsayılan Docker projesinde yeni imajla API hazır. Newman 7 istek ve 17 kontrolü geçti. Ayrı Docker test projesi durduruldu, test volume’ü korundu. |
| Eğitim ve Postman | Doğrulandı | `docs/EDUCATION_STAGE_3.md`, API ve kurulum belgesi ile Postman dosyaları güncel. Parola veya token isteyen üç Postman isteği yerel değerler tanımlanana kadar atlanır. Başarılı giriş ayrı MySQL testinde doğrulandı. |
| Proje girişi | Güncellendi | `README.md` çalışan personel girişi, JWT ayarı ve yeni eğitim belgesini gösteriyor. |

### Hedef 3 API sözleşmesi

- `POST /api/v1/auth/login` JSON gövdesinde `username` ve `password` alır. Başarıda `token`, `tokenType: "Bearer"`, `expiresIn: 900` ve `user: { id, username, role }` döner. Giriş IP başına 15 dakikada 10 denemeyle sınırlıdır.
- `GET /api/v1/auth/me` Bearer token ile `{ user }` döner. `GET /api/v1/auth/admin` aynı biçimi döndürür ve `Yonetici` rolü ister.
- Hatalı giriş alanları 400, hatalı parola veya geçersiz oturum 401, rol eksikliği 403, hız sınırı 429 döner. Hata yanıtı `{ error: { code, message } }` biçimindedir.
- JWT 15 dakika geçerli, HS256 ile imzalanır. Her korumalı istekte kullanıcı ve yetki veritabanından yeniden okunur. Uygulamanın MySQL hesabı bu hedefte salt okunur.

### Yeniden çalıştırma

Yerel `.env` için şablon `.env.example`. Docker veritabanı parolaları ve en az 32 bayt uzunluğunda rastgele bir `JWT_SECRET` gerekir. `docker compose up --build -d` ile ayağa kaldır, `GET http://127.0.0.1:3000/api/v1/health/ready` ve `npm test` ile kontrol et. Windows WSL ve Postman adımları [kurulum](docs/SETUP.md) ve [API](docs/API.md) belgelerinde. Gerçek şifreleri ve tokenları devir dosyasına yazma.

## Çalışma sınırları

- Bir seferde kullanıcının istediği küçük hedefi geliştir. Her hedef sonunda değişen dosyaları, istek akışını, SQL’i, güvenliği, Postman testini ve olası sözlü sınav sorularını Türkçe açıkla.
- Mevcut SQL dosyalarının üzerine yazma. Şema değişikliği veya veri kaybı riski olan işlemler için kullanıcı onayı al. İzole veritabanı ve sahte örnek veri kullan.
- Bcrypt, ORM ve ek arayüz framework’ü kullanma. Gizli değerleri ortam değişkenlerinde tut. Paylaşım için `.env.example` dosyasını kullan.
- Yerelde doğrulamayı önce tamamla. Vercel dağıtımı son hedefte.

**Dosya haritası:** [README](README.md) · [API ve Postman](docs/API.md) · [Veritabanı](docs/DATABASE.md) · [Dağıtım](docs/DEPLOYMENT.md) · [Panel tasarımı](DESIGN.md) · [Hedef 2](docs/EDUCATION_STAGE_2.md) · [Hedef 3](docs/EDUCATION_STAGE_3.md) · [Hedef 4](docs/EDUCATION_STAGE_4.md) · [Hedef 5–8](docs/EDUCATION_STAGE_5_8.md)
