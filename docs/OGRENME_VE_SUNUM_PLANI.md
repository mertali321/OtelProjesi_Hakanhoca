# Öğrenme ve Sunum Planı (Hocaya Anlatma Yol Haritası)

Bu rehber, **"Bu projeyi hocama rahatça, kendi cümlelerimle anlatabilmek için tam olarak neleri, hangi sırayla ve nereden öğrenmeliyim?"** sorusuna doğrudan cevap vermek için hazırlanmıştır.

Proje büyüdükçe her dosyayı satır satır ezberlemeye çalışmak hem yorucudur hem de sözlü sunumda paniğe yol açar. Veritabanı dersi projesinde hocanın ölçmek istediği şey CSS sınıflarını veya kütüphane yardımcılarını ezberlemen değil; **verinin tablolarda nasıl korunduğunu, eş zamanlı isteklerin neden çakışmadığını, API katmanlarının neden ayrıldığını ve güvenlik sınırlarının nerede durduğunu** kavraman ve gerektiğinde kodu açıp kanıt gösterebilmendir.

> Bu planı `docs/KOD_VE_DB_HARITASI.md` (hızlı referans) ve `docs/API.md` (uç sözleşmesi) ile yan yana kullan.

---

## 1. Neleri Bilmek ŞART? / Neleri Ezberlemeye GEREK YOK?

Çalışmaya başlamadan önce zihnini rahatlatalım. Enerjini doğru yere harcaman için net sınır:

| Mutlaka Bilmen ve Kendi Cümlelerinle Anlatabilmen ŞART | Ezberlemeye GEREK YOK (Gerekirse Koddan Bakılır) |
|---|---|
| **Veritabanı şeması & ilişkiler:** `OdaTipi → Oda → Rezervasyon → Konaklama → Odeme` zinciri, `Misafir`, `EkHizmet`, `KonaklamaHizmeti`, `RezervasyonTutma`, `OdaTipiUcretsizHizmet`, `IslemLog`. | Tüm tabloların tek tek sütun tipleri (`VARCHAR(80)` mi `VARCHAR(100)` mü?) veya `ALTER TABLE` migration söz dizimi. |
| **Normalizasyon kararları:** `sql/05_normalizasyon.sql` ile `Rezervasyon.oda_tipi_id` tekrarının kaldırılması, `KonaklamaHizmeti.toplam_tutar` sanal (generated) sütunu, `uq_konaklama_aktif_oda` tekil indeksi. | `information_schema` üzerinden dinamik `PREPARE/EXECUTE` migration kalıpları. |
| **Yarı-açık tarih aralığı (`[giris, cikis)`):** Aynı gün çıkış ve yeni girişin neden çakışmadığı (`giris_tarihi < yeni_cikis AND cikis_tarihi > yeni_giris`). | Tarih biçimlendirme regex'leri veya `Intl.DateTimeFormat` seçenekleri. |
| **Transaction, izolasyon (`READ COMMITTED`) ve satır kilidi (`FOR UPDATE`):** Kilitlerin neden milisaniyeler sürdüğü, 5 dakikalık pencerenin neden `RezervasyonTutma.bitis_zamani` sütununda tutulduğu. | `mysql2` havuz ayarlarının tamamı veya düşük seviye TCP keep-alive parametreleri. |
| **Trigger, Stored Procedure, Function ve View farkı:** Hangisi ne zaman otomatik çalışır, hangisi uygulama tarafından çağrılır ve bu projede hangi iş kuralını korur. | Prosedürlerin satır satır `DECLARE` / `DELIMITER` söz dizimi. |
| **Parametreli SQL (`?`) ve SQL Injection koruması:** `pool.execute(sql, [params])` ile değerlerin neden sorgu metnine birleştirilmediği. | Her `SELECT` sorgusunun tüm alias (takma ad) isimleri. |
| **Express 4 katmanlı akış (`route → controller → service → model`):** Bir HTTP isteğinin nereden girip MySQL'e nasıl ulaştığı; `/booking` uçlarında doğrulamanın neden doğrudan `bookingService.js` içinde olduğu. | `helmet()`'in ürettiği tüm HTTP güvenlik başlıklarının adları. |
| **Kimlik doğrulama & yetki:** PBKDF2 hash doğrulaması (`bcrypt` yok), JWT (`HS256`, 900 sn), `Yonetici` vs `Resepsiyon` vs müşteri (`audience` ayrımı). | `crypto.pbkdf2` veya `jsonwebtoken` kütüphanesinin iç algoritması. |
| **5 dakikalık kademeli kilit (`1 → 2 → 3 → 4 ...`):** En eski aktif tutmaya göre her 5 dk'da bakan kotasının +1 artması (`1 + FLOOR(gecen_sn / 300)`), 20 sn heartbeat / 45 sn ayrılma düşüşü, `409` vs `410` farkı. | `public/app.js` ve `public/booking/booking.js` içindeki 900+ satır DOM/CSS kodu. |

---

## 2. 6 Adımlı (6 Günlük) Öğrenme Yol Haritası

Her gün 1,5–2 saat ayırarak 6 günde projeyi baştan sona hakimiyetle anlatabilecek seviyeye gelirsin. Zamanın darsa günde 2 adım birleştirip 3 günde de tamamlayabilirsin.

---

### Adım 1 (1. Gün) — MySQL Şema, İlişkiler ve Normalizasyon

**Amaç:** Otelin gerçek dünyadaki iş akışının tablolara nasıl dönüştüğünü, birincil/yabancı anahtarları (`PK`/`FK`), 1–N ve N–N ilişkileri ve normalizasyon adımlarını kavramak.

**Projede Açıp Bakacağın Dosyalar:**
1. `sql/01_sema.sql` — 13 temel tablo (`Personel`, `Kullanici`, `OdaTipi`, `Oda`, `SezonFiyati`, `Misafir`, `Rezervasyon`, `Konaklama`, `EkHizmet`, `KonaklamaHizmeti`, `Odeme`, `TemizlikKaydi`, `IslemLog`).
2. `sql/02_baglantilar.sql` — Yabancı anahtar (`FOREIGN KEY`) ve kısıtlamalar.
3. `sql/05_normalizasyon.sql` — 3 önemli iyileştirme:
   - `RezervasyonOdaTalebi` tablosu ve `Rezervasyon.oda_tipi_id` sütununun kaldırılması (oda zaten oda tipini bildiği için veri tekrarını önleme).
   - `KonaklamaHizmeti.toplam_tutar` alanının `GENERATED ALWAYS AS (COALESCE(adet, 1) * birim_fiyat) VIRTUAL` yapılması.
   - `uq_konaklama_aktif_oda` fonksiyonel tekil indeksi (bir odada aynı anda yalnız 1 açık konaklama olabilir).
4. `sql/09_online_booking.sql` — `RezervasyonTutma` ve `RezervasyonTutmaHizmeti` (çevrimiçi geçici tutma ve fiyat dondurma).
5. `sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql` vs `sql/11_demo_catalog.sql` — Şema yükseltmesi (`OdaTipiUcretsizHizmet`, `kampanya_etiketi`, `baslangic_zamani`, `son_gorulme_zamani`, `idx_tutma_aktif_aralik`) ile yalnız `DB_SEED_DEMO=1` iken yüklenen demo kataloğu (5 oda türü + 10 ek hizmet) ayrımı.

**Ücretsiz ve Güvenilir Öğrenme Kaynakları:**
- **BTK Akademi (Türkçe):** *"Uygulamalarla SQL Öğreniyorum"* / *"Veritabanı Tasarımı ve SQL"* — https://www.btkakademi.gov.tr/
- **SQLBolt (İnteraktif Pratik, İngilizce):** `SELECT`, `JOIN`, `GROUP BY`, tablo ilişkileri — https://sqlbolt.com/
- **W3Schools SQL Tutorial:** Temel `PRIMARY KEY`, `FOREIGN KEY`, `JOIN`, `CHECK` örnekleri — https://www.w3schools.com/sql/
- **MySQL 8.4 Reference Manual (Resmî):** Generated Columns & Functional Key Parts (indeksler) — https://dev.mysql.com/doc/refman/8.4/en/

**Günün Kontrol Soruları:**
- `OdaTipi` ile `EkHizmet` arasındaki çoka-çok (`N-N`) ilişki hangi ara tabloyla kurulmuş? (`OdaTipiUcretsizHizmet`)
- Neden `Rezervasyon` tablosunda hem `oda_id` hem `oda_tipi_id` birlikte tutulmamış?

---

### Adım 2 (2. Gün) — Transaction, Satır Kilidi, Trigger, Prosedür, Fonksiyon ve View

**Amaç:** Veritabanı dersinin kalbi olan eş zamanlılık kontrolünü (concurrency control) ve veritabanı içi iş kurallarını anlamak.

**Projede Açıp Bakacağın Dosyalar ve Nesneler:**
1. `src/models/roomInventory.js`:
   - `withInventoryTransaction`: `SET TRANSACTION ISOLATION LEVEL READ COMMITTED`, `BEGIN / COMMIT / ROLLBACK`, deadlock (`1213`) durumunda 1 kez yeniden deneme.
   - `lockRoom`: `SELECT ... FROM Oda AS o JOIN OdaTipi ... WHERE o.oda_id = ? FOR UPDATE OF o`.
   - `assertRoomBookable` ve `getRoomHoldQuota`: Yarı-açık tarih çakışması ve 5 dk kademeli kota (`1 + FLOOR(gecen_sn / 300)`) kuralı.
2. `sql/06_tetikleyiciler.sql`:
   - Çakışma ve tutarlılık trigger'ları: `rezervasyon_cakisma_insert`, `rezervasyon_cakisma_update`, `konaklama_baglama_insert`, `konaklama_baglama_update`, `konaklama_aktif_silme`, `kullanici_kimlik_insert/update`.
   - Denetim kaydı (audit) trigger'ları: `trg_rezervasyon_log_ai/au/ad` ve `trg_odeme_log_ai/au/ad` (`JSON_OBJECT` ile `once`/`sonra` kaydı).
3. `sql/07_prosedurler_viewlar.sql`:
   - Fonksiyon: `fn_oda_tutari` (sezon fiyatlarını gün dilimlerine bölerek tutar hesaplar).
   - Prosedürler: `sp_musait_odalar`, `sp_konaklama_hesapla`, `sp_konaklama_tutari`, `sp_aylik_rapor`, `sp_check_out` (kendi içinde `START TRANSACTION`, `FOR UPDATE`, `EXIT HANDLER ... ROLLBACK`, `COMMIT`).
   - Görünümler (Views): `vw_gunluk_giris_cikis`, `vw_oda_durumu`.
4. `sql/09_online_booking.sql` ve `sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql`:
   - `tutma_onayli_guncelleme/silme` trigger'ları (onaylanmış fiyat geçmişini kilitleme).
   - `sp_konaklama_hesapla` güncellemesi (çevrimiçi sabit tutarı koruma).
   - `vw_secili_odeme_bekleyen_odalar` görünümü.

**Ücretsiz ve Güvenilir Öğrenme Kaynakları:**
- **MySQL 8.4 Reference Manual — InnoDB Locking & Transaction Model (`FOR UPDATE`, `FOR SHARE`, `READ COMMITTED`):** https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html
- **MySQL 8.4 Reference Manual — Stored Objects (Triggers, Procedures, Functions, Views):** https://dev.mysql.com/doc/refman/8.4/en/stored-objects.html
- **W3Schools SQL — Views & Stored Procedures:** https://www.w3schools.com/sql/sql_view.asp

**Günün Kontrol Soruları:**
- `FOR UPDATE` ile `FOR SHARE` arasındaki fark nedir? Bu projede `EkHizmet` okunurken neden `FOR SHARE`, `Oda` seçilirken neden `FOR UPDATE OF o` kullanılmış?
- Bir trigger ne zaman `SIGNAL SQLSTATE '45000'` fırlatır ve API bunu hangi HTTP durum koduna çevirir? (`409 CONFLICT`)

---

### Adım 3 (3. Gün) — Node.js, ES Modülleri, `async/await` ve `mysql2` Bağlantı Havuzu

**Amaç:** JavaScript'in sunucu tarafında nasıl çalıştığını, asenkron I/O'nun (`Promise`, `async/await`, `try/catch/finally`) neden gerekli olduğunu ve veritabanına neden tek bağlantı yerine havuz (`pool`) ile bağlanıldığını anlamak.

**Projede Açıp Bakacağın Dosyalar:**
1. `src/server.js` — Ortam değişkenlerini okuyup havuzu açar, `createApp` ile Express'i başlatır.
2. `src/config/env.js` — `.env` / ortam değişkenlerini doğrular (parola ve `JWT_SECRET` kod içine gömülmez).
3. `src/config/database.js` — `mysql2/promise` `createPool(...)`: `connectionLimit`, `waitForConnections`, `multipleStatements: false` (çoklu sorgu enjeksiyonunu kapatır), `charset: 'utf8mb4'`.
4. `src/models/roomInventory.js` — `pool.getConnection()`, `try / catch / finally` içinde `connection.release()` kullanımının neden kritik olduğu (bağlantı sızıntısını önleme).

**Ücretsiz ve Güvenilir Öğrenme Kaynakları:**
- **JavaScript.info — Promises, `async/await` ve hata yakalama:** https://javascript.info/async
- **MDN Web Docs — Asynchronous JavaScript:** https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Async_JS
- **Node.js Resmî Dokümantasyonu (Guides & API):** https://nodejs.org/docs/latest/api/
- **BTK Akademi (Türkçe):** *"Node.js ile Web Programlama"* — https://www.btkakademi.gov.tr/

**Günün Kontrol Soruları:**
- `pool.execute(...)` ile `connection.execute(...)` ne zaman tercih edilir? (Tekil sorgularda `pool`, transaction içinde tüm adımların aynı bağlantıda çalışması için `connection`.)
- `finally { if (!destroyed) connection.release(); }` bloğu olmazsa sunucuda ne olur? (Bağlantı havuzu dolar ve yeni istekler kilitlenir.)

---

### Adım 4 (4. Gün) — Express.js 4 Katmanlı Mimari ve Parametreli SQL

**Amaç:** Bir HTTP isteğinin Express'ten geçip JSON yanıtına dönüşme yolculuğunu iki somut örnekle (biri tam 4 katmanlı personel ucu, biri controllersız müşteri rezervasyon ucu) ezbersiz anlatabilmek.

**Projede Açıp Bakacağın Dosyalar:**
1. `src/app.js` — Tüm router'ların bağlandığı merkez: `helmet()`, `express.json({ limit: '16kb' })`, `/panel` ve `/booking` statik dosyaları, `notFound` ve merkezi `errorHandler`.
2. **Örnek A (Tam 4 Katman — Oda Yönetimi):**
   - `src/routes/roomRoutes.js` → `src/controllers/roomController.js` → `src/services/roomService.js` → `src/models/roomModel.js`
3. **Örnek B (Controllersız Akış — Müşteri Oda Tutma & Onay):**
   - `src/routes/bookingRoutes.js` → `src/services/bookingService.js` → `src/models/bookingModel.js`
   - Onay anında personel tarafı: `src/models/reservationModel.js` → `approve()` fonksiyonu.
4. **Raporlar:**
   - `src/routes/reportRoutes.js` ve `src/models/reportModel.js` (`findTodayArrivals`, `findActiveHolds`, `findDailyMovements`, `getMonthlyReport`, `findAuditLogs`).
5. `src/middlewares/errorHandler.js` ve `src/utils/errors.js` — Hata kodlarının tek formatta `{ error: { code, message } }` dönmesi.

**Ücretsiz ve Güvenilir Öğrenme Kaynakları:**
- **Express.js Resmî Rehberi (Routing, Middleware, Error Handling):** https://expressjs.com/en/guide/routing.html
- **MDN Web Docs — HTTP Overview & Status Codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `410`, `429`, `503`):** https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status
- **OWASP SQL Injection Prevention Cheat Sheet:** https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html

**Günün Kontrol Soruları:**
- Neden her şeyi tek bir `routes` dosyasına yazmayıp `route → controller → service → model` şeklinde böldünüz?
- `409 CONFLICT` ile `410 GONE` (`HOLD_EXPIRED`) arasındaki farkı bu projede nasıl kullandınız?

---

### Adım 5 (5. Gün) — Tarayıcı JS (`fetch`, DOM) ve Güvenlik (PBKDF2, JWT, Rol)

**Amaç:** Parolaların nasıl korunduğunu, JWT ile oturumun nasıl doğrulandığını ve ön yüzün (hiç framework olmadan saf HTML/CSS/JS) arka uç API'siyle nasıl haberleştiğini kavramak.

**Projede Açıp Bakacağın Dosyalar:**
1. `src/utils/password.js` — `verifyPassword`: Node yerleşik `crypto.pbkdf2` (`sha256`), saklanan hash içindeki iterasyon sayısı (`1..1.000.000`, `maximumIterations = 1000000`) ve salt ile doğrulama yapar; eksik veya bozuk/geçersiz hash geldiğinde zamanlama saldırısını (timing attack) engellemek için yedek yol olarak `defaultIterations = 600000` ve `dummySalt` ile sahte digest türetip `timingSafeEqual` çalıştırır.
2. `src/utils/token.js` — `createAccessToken` ve `verifyAccessToken`: `HS256`, `TOKEN_TTL_SECONDS = 900`, `issuer`, `audience` (personel ve müşteri token'larının birbirinin yerine kullanılamaması).
3. `src/middlewares/auth.js` — `createAuthenticate`, `requireRole('Yonetici', 'Resepsiyon')`, `noStore` (`Cache-Control: no-store`).
4. `public/booking/booking.js` — `request()` (`fetch` + `Authorization: Bearer` + `AbortController`), `updateHoldCountdown()` (geri sayım her zaman sunucunun `expiresAt` değerinden hesaplanır), `sendHeartbeat()` (20 sn aralıkla çağrılır).
5. `public/app.js` — Personel paneli sekme yapısı, `sessionStorage` ile token tutma, `isManager()` ile yöneticiye özel alanların gösterimi (asıl yetki denetimi elbette sunucudaki `requireRole`'da!).

**Ücretsiz ve Güvenilir Öğrenme Kaynakları:**
- **MDN Web Docs — Using the Fetch API:** https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch
- **JavaScript.info — Document (DOM) & Events:** https://javascript.info/document
- **JWT.io — Introduction to JSON Web Tokens:** https://jwt.io/introduction
- **OWASP Password Storage Cheat Sheet (PBKDF2):** https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- **freeCodeCamp (Ücretsiz Müfredat — JS & Backend APIs):** https://www.freecodecamp.org/

**Günün Kontrol Soruları:**
- Ön yüzde `isManager()` ile Yönetici sekmesini gizlemek güvenlik için tek başına yeterli mi? (Hayır; asıl kontrol sunucuda `requireRole('Yonetici')` ile yapılır, istemci gizlemesi yalnızca UX içindir.)
- Bir müşteri kendi JWT'siyle `/api/v1/rooms` gibi bir personel ucuna istek atarsa neden reddedilir? (Hem `audience` farklı hem de personel middleware'i `Personel` hesabını DB'den doğrular.)

---

### Adım 6 (6. Gün) — Canlı Demo, Postman ve Sözlü Sınav Provası

**Amaç:** Hocanın karşısında sıfır stresle sistemi ayağa kaldırmak, 5 dakikalık akıcı bir canlı demo yapmak ve aşağıdaki 10 zor soruyu takılmadan cevaplamak.

**Projede Açıp Bakacağın Dosyalar:**
1. `compose.yaml` — MySQL 8.4 + Node.js API servislerinin birlikte kalkışı.
2. `docs/KOD_VE_DB_HARITASI.md` — Tek sayfalık özet ve Postman 5 adım rehberi.
3. `docs/API.md` — Tüm uçlar ve beklenen HTTP durum kodları.
4. `postman/OtelYonetim.postman_collection.json` — Hazır test koleksiyonu.

**Ücretsiz ve Güvenilir Öğrenme Kaynakları:**
- **Postman Learning Center (Collections & Environments):** https://learning.postman.com/docs/sending-requests/requests/
- **Docker Compose Resmî Hızlı Başlangıç:** https://docs.docker.com/compose/gettingstarted/

**Sunum Öncesi 5 Dakikalık Canlı Demo Provası:**
1. **Sağlık & Canlılık (30 sn):** Postman veya tarayıcıdan `GET /api/v1/health/ready` → `200 {"status":"ready"}` (API + MySQL + şema hazır).
2. **Müşteri Akışı — Oda Tutma (60 sn):** `/booking/` sayfasında tarih seç → `GET /api/v1/booking/room-types` vitrinini göster (yalnızca `roomTypes()` vitrini fiziksel oda numarası gizler; `availability()` ucu `roomNumber` döner; kampanya hizmetleri `0,00 ₺` görünür) → odayı tut (`POST /holds`, 5 dk geri sayım başlar). **Dikkat:** İkinci sekmede `409 ROOM_UNAVAILABLE` provasını göstermek için **iki ayrı müşteriyle, aynı fiziksel oda (`roomId`) veya tek boş odası kalan oda tipi** üzerinden istek at (aynı müşteri yeni tutma açarsa eski tutmasını devralabilir veya kendi tutmasıyla çakışır).
3. **Personel Paneli — Önce Aktif Tutma, Sonra Talep & Onay (90 sn):** Müşteri talebi henüz göndermeden **ÖNCE** `/panel/` → **Genel Bakış**'ta **Geçici Oda Ayırmaları** (`GET /api/v1/reports/active-holds`) tablosunda 5 dakikalık tutmayı göster → ardından müşteri sekmesine dönüp talebi gönder (`POST /holds/:id/confirm`) → personel panelinde `Beklemede` rezervasyonu göster → **Onayla** (tek transaction'da `Onaylandi` + `Odeme` kaydı) → Check-in & ek hizmet & Check-out (`sp_check_out`). Ayrıca `/panel/rooms/` sayfasından kat bazlı oda panosu, sezon fiyatları (`SezonFiyati`) ve dahil ücretsiz hizmetleri (`OdaTipiUcretsizHizmet`) göster.
4. **Denetim & Rapor (45 sn):** Yönetici olarak **Raporlar** sekmesinde aylık doluluk (`sp_aylik_rapor`) ve `IslemLog` kayıtlarını (DB trigger'larının yazdığı `once`/`sonra` JSON) göster.
5. **Otomatik Testler (15 sn):** Terminalde `npm test` çalıştırarak doğrulama paketinin geçtiğini göster.

---

## 3. Hocanın En Olası 10 Zor Sorusu ve Proje Kanıtlı Kısa Cevapları

Sözlü sınavda hoca genellikle "Nasıl yaptın?" değil, **"Peki şu uç durum olursa sistemin bozulur mu?"** diye sorar. Aşağıdaki 10 sorunun cevabını ezberleme; mantığını kavra ve yanında yazan dosyayı açıp gösterebil.

---

### Soru 1: *"İki müşteri aynı milisaniyede son boş odaya tıklarsa çifte rezervasyon (race condition) olmaz mı?"*
- **Kısa Cevap:** Olmaz, çünkü bunu iki katmanda birden koruyoruz. Uygulama katmanında `READ COMMITTED` izolasyonunda bir transaction açıp `Oda` satırını `FOR UPDATE OF o` ile kilitliyoruz; ilk işlem `COMMIT` edene kadar ikinci işlem o oda satırında bekler, sıra ona geldiğinde artık aktif tutma/rezervasyon gördüğü için `409 ROOM_UNAVAILABLE` döner. Ayrıca son savunma hattı olarak veritabanındaki `rezervasyon_cakisma_insert` trigger'ı da `Oda` satırını kilitleyip çakışma varsa `SQLSTATE '45000'` ile engeller.
- **Göstereceğin Kanıt:** `src/models/roomInventory.js` (`withInventoryTransaction`, `lockRoom`, `assertRoomBookable`) ve `sql/06_tetikleyiciler.sql` (`rezervasyon_cakisma_insert`).

### Soru 2: *"Odayı 5 dakika tutarken MySQL satır kilidini 5 dakika boyunca açık mı bırakıyorsunuz?"*
- **Kısa Cevap:** Kesinlikle hayır; bir veritabanı satır kilidini dakikalarca tutmak bağlantı havuzunu ve tüm sistemi kilitler. `FOR UPDATE OF o` satır kilidi yalnızca birkaç milisaniye, yani `RezervasyonTutma` kaydı yazılıp `COMMIT` edilene kadar sürer. 5 dakikalık pencere tablodaki mutlak `bitis_zamani = UTC_TIMESTAMP(6) + INTERVAL 5 MINUTE` sütununda yaşar.
- **Göstereceğin Kanıt:** `src/models/roomInventory.js` (8. satır yorumu ve `withInventoryTransaction`) + `src/models/bookingModel.js` (`createHold` içindeki `INSERT INTO RezervasyonTutma`).

### Soru 3: *"Müşteri 5 dakika boyunca ödeme/onay yapmadan sayfayı açık tutarsa oda sonsuza kadar kilitli mi kalır?"*
- **Kısa Cevap:** Hayır. İlk **0–5 dakika** boyunca oda yalnızca ilk seçen müşteriye ayrılır (`allowedViewers = 1`). Müşteri 5 dakikada tamamlamaz ama sitede kalmaya devam ederse (tarayıcı 20 sn'de bir `/heartbeat` ile `son_gorulme_zamani` günceller) tekil kilit kalkar ve en eski aktif tutmadan geçen her 5 dakikada bakan kişi kotası +1 artar (`5. dk → 2`, `10. dk → 3`, `15. dk → 4 ...`; formül: `1 + FLOOR(gecen_saniye / 300)`). Müşteriler sayfadan ayrılınca `pagehide` (`DELETE`) veya 45 saniye içinde heartbeat kesilmesiyle aktif bakan sayısı kendiliğinden azalır; talebi ilk gönderen odayı kazanır ve diğer açık tutmalar düşer.
- **Göstereceğin Kanıt:** `src/models/roomInventory.js` (`getRoomHoldQuota`), `src/models/bookingModel.js` (`touchActiveHold`, `selectRoomForHold`, `submitRequest`) ve `sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql` (`vw_secili_odeme_bekleyen_odalar`).

### Soru 4: *"Bir misafir 10 Mayıs sabahı çıkış yaparken başka bir misafir 10 Mayıs öğleden sonra aynı odaya girebilir mi? Tarih çakışmasını nasıl kontrol ediyorsunuz?"*
- **Kısa Cevap:** Evet, girebilir. Otel tarih aralıklarını yarı-açık aralık (`[giris_tarihi, cikis_tarihi)`) olarak modelliyoruz. Çakışma formülümüz `mevcut.giris_tarihi < yeni.cikis_tarihi AND mevcut.cikis_tarihi > yeni.giris_tarihi` şeklindedir. `<=` veya `>=` kullanmadığımız için birinin çıkış günü diğerinin giriş günüyle eşit olduğunda çakışma sayılmaz.
- **Göstereceğin Kanıt:** `src/models/roomInventory.js` (`assertRoomBookable`), `sql/06_tetikleyiciler.sql` (`rezervasyon_cakisma_insert`), `sql/07_prosedurler_viewlar.sql` (`sp_musait_odalar`).

### Soru 5: *"Neden ORM (Sequelize, Prisma vb.) kullanmadınız? SQL Injection'ı nasıl engelliyorsunuz?"*
- **Kısa Cevap:** Veritabanı dersinin odağı olan SQL, indeks, trigger, stored procedure, view ve transaction/lock mekanizmalarını doğrudan ve şeffaf biçimde yönetmek için `mysql2/promise` ile saf parametreli SQL kullandık. Hiçbir kullanıcı girdisini sorgu metnine string birleştirmeyle eklemiyoruz; tüm değerler `?` yer tutucularıyla `execute(sql, params)` üzerinden ayrı parametre olarak gider. Ek olarak bağlantı havuzunda `multipleStatements: false` ayarı çoklu sorgu enjeksiyonunu kapatır.
- **Göstereceğin Kanıt:** `src/config/database.js` (`multipleStatements: false`) ve herhangi bir model dosyası (ör. `src/models/roomModel.js` veya `src/models/bookingModel.js`).

### Soru 6: *"Şemada normalizasyon ve veri bütünlüğü için hangi somut kararları aldınız?"*
- **Kısa Cevap:** `sql/05_normalizasyon.sql` dosyasında üç net iyileştirme yaptık: (1) `Rezervasyon` tablosundaki tekrarlı `oda_tipi_id` sütununu kaldırıp sadece oda atanmamış talepler için `RezervasyonOdaTalebi` tablosuna ayırdık; (2) `KonaklamaHizmeti.toplam_tutar` alanını `adet * birim_fiyat` şeklinde sanal (`GENERATED ALWAYS ... VIRTUAL`) sütun yaparak toplam tutarsızlığını imkânsız kıldık; (3) `uq_konaklama_aktif_oda` fonksiyonel tekil indeksiyle aynı odada iki açık konaklama oluşmasını doğrudan veritabanı seviyesinde engelledik.
- **Göstereceğin Kanıt:** `sql/05_normalizasyon.sql` (37–72. satırlar).

### Soru 7: *"Müşteri bugün rezervasyon yaptı, yarın otel oda veya ek hizmet fiyatına zam yaptı. Müşterinin faturası değişir mi?"*
- **Kısa Cevap:** Değişmez. Müşteri oda tuttuğunda oda tutarı `RezervasyonTutma` tablosuna, seçtiği ve kampanya dahil ücretsiz (`0.00 ₺`) hizmetlerin birim fiyatları da `RezervasyonTutmaHizmeti` tablosuna dondurularak (snapshot) yazılır. Rezervasyona bağlandıktan sonra `tutma_onayli_guncelleme` ve `tutma_onayli_silme` trigger'ları bu kaydın değiştirilmesini engeller; check-out sırasında `sp_konaklama_hesapla` güncel tarife yerine bu sabit `oda_tutari` değerini esas alır.
- **Göstereceğin Kanıt:** `sql/09_online_booking.sql` (`tutma_onayli_guncelleme`, `sp_konaklama_hesapla`) ve `src/models/bookingModel.js` (`createHold` içindeki `FOR SHARE` fiyat okuma).

### Soru 8: *"Check-out sırasında hem konaklama kapanıyor, hem rezervasyon `Tamamlandi` oluyor, hem de kalan bakiye `Odeme` tablosuna yazılıyor. Ortada hata çıkarsa yarım kalmaz mı?"*
- **Kısa Cevap:** Yarım kalmaz, çünkü tüm check-out akışı `sp_check_out` saklı yordamı içinde tek bir atomik transaction (`START TRANSACTION ... COMMIT`) olarak çalışır. `Konaklama` ve varsa `Rezervasyon` satırları `FOR UPDATE` ile kilitlenir; herhangi bir adımda hata oluşursa `DECLARE EXIT HANDLER FOR SQLEXCEPTION` bloğu otomatik `ROLLBACK` yapıp hatayı yukarı iletir (`RESIGNAL`). Aynı şekilde çevrimiçi rezervasyon onayında da `reservationModel.approve` tek transaction içinde hem durumu `Onaylandi` yapar hem `DEMO-<tutma_id>` ödemesini yazar.
- **Göstereceğin Kanıt:** `sql/07_prosedurler_viewlar.sql` (`sp_check_out`) ve `src/models/reservationModel.js` (`approve`).

### Soru 9: *"Parolaları neden düz metin veya `bcrypt` ile tutmadınız? JWT güvenliğini nasıl sağlıyorsunuz?"*
- **Kısa Cevap:** Parolaları düz metin tutmuyoruz; ek C++ derleme bağımlılığı getiren `bcrypt` yerine Node.js'in yerleşik `crypto.pbkdf2` modülüyle (`SHA-256`) hash doğruluyoruz. Doğrulamada saklanan hash içindeki iterasyon sayısı (`1..1.000.000` arası) ve salt kullanılır; eksik veya bozuk hash durumunda zamanlama saldırılarını (timing attack) önlemek için yedek yol olarak `defaultIterations = 600.000` ve `dummySalt` ile aynı maliyetli türetme çalıştırılıp `timingSafeEqual` uygulanır. Oturum için 15 dakikalık (`900 sn`) `HS256` JWT kullanıyoruz; personel ve müşteri token'larının `audience` alanı farklıdır ve her korumalı istekte kullanıcının hâlâ aktif olup olmadığı ile güncel rolü veritabanından yeniden kontrol edilir.
- **Göstereceğin Kanıt:** `src/utils/password.js`, `src/utils/token.js`, `src/middlewares/auth.js`.

### Soru 10: *"`IslemLog` denetim kayıtlarını Node.js kodu mu yazıyor, MySQL mi? Neden böyle seçtiniz?"*
- **Kısa Cevap:** MySQL yazıyor. `Rezervasyon` ve `Odeme` tablolarındaki `AFTER INSERT / UPDATE / DELETE` trigger'ları (`trg_rezervasyon_log_*`, `trg_odeme_log_*`) her değişikliği `JSON_OBJECT('once', ..., 'sonra', ...)` biçiminde `IslemLog` tablosuna otomatik kaydeder. Bunu veritabanı katmanına koymamızın sebebi, biri API'yi atlayıp doğrudan SQL konsolundan kayıt değiştirse bile denetim izinin kaybolmamasıdır. Bu logları ise API'de yalnızca `Yonetici` rolü (`GET /api/v1/reports/audit-logs`) okuyabilir.
- **Göstereceğin Kanıt:** `sql/06_tetikleyiciler.sql` (186–324. satırlar) ve `src/routes/reportRoutes.js` (`managerOnly`).

---

## Ek Bölüm: Oda Paneli, Fiyat/Sezon ve Ekstralar (N–N) Sözlü Soruları

Yeni `/panel/rooms/` ekranı (`public/rooms/`) ile gelen oda tipi, sezon fiyatı, ek hizmet kataloğu ve N–N dahil ücretsiz hizmet yönetimi hakkında hocanın sorabileceği 7 kilit soru ve proje kanıtları:

### Ek Soru 1: *"`Oda` ile `OdaTipi` arasındaki fark nedir; Oda Paneli neden bu ikisini ayırıyor?"*
- **Kısa Cevap:** `OdaTipi` fiyat, kapasite, yatak sayısı, metrekare ve dahil ücretsiz hizmetler gibi **ortak şablonu** temsil eder; `Oda` ise `201`, `202` gibi **fiziksel kapı numarasını**, kat bilgisini ve anlık durumunu (`Bos`, `Dolu`, `Temizlikte`, `Tadilatta`, `Arizali`) tutar. Bu nedenle `/panel/rooms/` ekranında kat bazlı oda panosu `Oda` durumunu yönetirken, sezon fiyatları ve dahil ücretsiz hizmetler `OdaTipi` düzeyinde tanımlanır.
- **Göstereceğin Kanıt:** `sql/01_sema.sql` (`OdaTipi`, `Oda`), `src/models/roomTypeModel.js`, `src/models/roomModel.js`, `public/rooms/index.html`, `public/rooms/rooms-panel.js`.

### Ek Soru 2: *"`Resepsiyon` rolü odanın durumunu (`Temizlikte`/`Bos`) değiştirebiliyor ama neden sezon fiyatını veya ek hizmet kataloğunu değiştiremiyor?"*
- **Kısa Cevap:** Görev ayrılığı (least privilege) gereği resepsiyon personeli günlük operasyon (`GET` okuma, oda durumu güncelleme, check-in/out) yapar; tarife, sezon fiyatı, oda tipi ve ek hizmet kataloğu gibi ticari kararlar yalnızca `Yonetici` yetkisindedir. Bu sınır yalnızca ön yüzde gizlenmez, arka uçtaki router'larda `requireRole('Yonetici')` ara yazılımıyla zorunlu tutulur (`Resepsiyon` token'ıyla `403 FORBIDDEN` döner).
- **Göstereceğin Kanıt:** `src/middlewares/auth.js` (`requireRole`), `src/routes/seasonPriceRoutes.js`, `src/routes/extraServiceRoutes.js`, `src/routes/roomTypeRoutes.js`, `src/routes/roomRoutes.js`.

### Ek Soru 3: *"Sezon fiyatının bugün geçerli olup olmadığını nasıl anlıyorsunuz ve aynı oda tipinde çakışan sezon tarihlerini nasıl engelliyorsunuz?"*
- **Kısa Cevap:** Okuma sorgusunda `(CURRENT_DATE BETWEEN s.baslangic_tarihi AND s.bitis_tarihi) AS isActiveToday` ifadesiyle bugünün aktif sezonunu doğrudan MySQL takvimine göre hesaplıyoruz. Yazma (`POST`/`PATCH`) sırasında ise transaction içinde `OdaTipi` satırını `FOR UPDATE` ile kilitleyip aynı oda tipi ve para birimi (`TRY`) için `baslangic_tarihi <= yeni_bitis AND bitis_tarihi >= yeni_baslangic` çakışma kontrolü yapıyoruz; çakışma varsa `409 CONFLICT` döner. Böylece `fn_oda_tutari` fonksiyonunun tarih aralığında belirsiz sezon görmesi engellenir.
- **Göstereceğin Kanıt:** `src/models/seasonPriceModel.js` (`isActiveToday`, `create`, `update`), `src/controllers/seasonPriceController.js` (`TRY` kontrolü), `sql/07_prosedurler_viewlar.sql` (`fn_oda_tutari`).

### Ek Soru 4: *"Bir ek hizmet nasıl hem katalogda ücretli (`birim_fiyat > 0`) hem de belirli bir oda tipinde ücretsiz (`0,00 ₺`) olabiliyor?"*
- **Kısa Cevap:** Hizmetin standart satış fiyatı `EkHizmet.birim_fiyat` sütununda tutulur. Hangi oda tipinde hangi hizmetlerin hediye/dahil olduğu ise `OdaTipi` ile `EkHizmet` arasındaki N–N ara tablosu olan `OdaTipiUcretsizHizmet` içinde saklanır. Müşteri oda tutarken (`createHold`), seçtiği veya oda tipine dahil olan hizmet `OdaTipiUcretsizHizmet` tablosunda varsa `RezervasyonTutmaHizmeti` satırına `0.00 ₺` olarak yazılır; yoksa `EkHizmet.birim_fiyat` değeri kullanılır.
- **Göstereceğin Kanıt:** `sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql` (`OdaTipiUcretsizHizmet`), `src/models/includedServiceModel.js`, `src/models/bookingModel.js` (`createHold`).

### Ek Soru 5: *"`PUT /api/v1/room-types/:id/included-services` neden `POST/DELETE` yerine tam küme (`{ serviceIds: [...] }`) alıyor ve neden hem `FOR UPDATE` hem `FOR SHARE` kullanıyor?"*
- **Kısa Cevap:** `PUT` idempotent olarak oda tipinin dahil hizmet kümesinin tamamını temsil eder (`serviceIds: []` tüm eşleşmeleri temizler). İşlem tek bir transaction içinde çalışır: önce `OdaTipi` satırı `FOR UPDATE` ile kilitlenir (eş zamanlı iki yöneticinin aynı oda tipinin listesini bozmasını önler), ardından gönderilen `EkHizmet` satırları `FOR SHARE` ile kilitlenerek doğrulama bitene kadar başka bir işlemin o hizmeti silmesi engellenir, sonra eski `OdaTipiUcretsizHizmet` satırları silinip yenileri eklenir.
- **Göstereceğin Kanıt:** `src/controllers/roomTypeController.js` (`validateIncludedServicesBody`, `replaceIncludedServices`), `src/models/includedServiceModel.js` (`replaceForRoomType`).

### Ek Soru 6: *"`PATCH /api/v1/extra-services/:id` hangi alanları günceller ve geçmişte kullanılmış bir ek hizmeti silmeye çalışırsak ne olur?"*
- **Kısa Cevap:** `PATCH` yalnızca gövdede gönderilen izinli alanlar (`columnMap`: `name`, `category`, `unitPrice`, `vatRate`, `description`) için dinamik `SET` üretir ve diğer sütunlara dokunmaz. Bir ek hizmet `KonaklamaHizmeti` veya `RezervasyonTutmaHizmeti` tablolarında referanslanıyorsa MySQL yabancı anahtar kısıtı `1451` (`ER_ROW_IS_REFERENCED_2`) hatası fırlatır; `extraServiceService.js` bunu yakalayıp istemciye `409 CONFLICT` olarak döndürür, böylece geçmiş fatura/tutma kayıtları bozulmaz.
- **Göstereceğin Kanıt:** `src/models/extraServiceModel.js` (`columnMap`, `update`), `src/services/extraServiceService.js` (`deleteExtraService` içindeki `1451` → `409` dönüşümü).

### Ek Soru 7: *"Yönetici Oda Panelinden sezon fiyatını veya ek hizmet birim fiyatını güncellerse, daha önce tutulmuş veya onaylanmış rezervasyonların tutarı değişir mi?"*
- **Kısa Cevap:** Hayır, değişmez. `SezonFiyati` ve `EkHizmet` tablolarındaki güncellemeler yalnızca **yeni** aramalar ve **yeni** oda tutmalar için geçerlidir. Daha önce oluşturulmuş tutmalarda oda bedeli `RezervasyonTutma.oda_tutari` alanına, ek hizmet birim fiyatları ise `FOR SHARE` ile okunarak `RezervasyonTutmaHizmeti.birim_fiyat` alanına dondurulmuştur; rezervasyona bağlandıktan sonra `tutma_onayli_guncelleme` ve `tutma_onayli_silme` trigger'ları bu geçmiş fiyatların değiştirilmesini veritabanı seviyesinde engeller.
- **Göstereceğin Kanıt:** `src/models/bookingModel.js` (`createHold` içindeki `fn_oda_tutari` ve `EkHizmet ... FOR SHARE`), `sql/09_online_booking.sql` (`tutma_onayli_guncelleme`, `sp_konaklama_hesapla`), `src/models/seasonPriceModel.js`.
