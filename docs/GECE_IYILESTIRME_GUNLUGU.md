# Gece Saatlik Swarm İyileştirme Günlüğü

Bu günlük, gece boyunca (`03:00–10:00`, `Europe/Istanbul`) saatlik olarak çalışan Swarm otomasyonunun projeyi tarayıp yaptığı küçük, güvenli iyileştirmeleri ve sabah değerlendirmesi için bıraktığı önerileri kaydeder.

## Kapsam ve Kırmızı Çizgiler

- **Öğrenilebilir Sadelik:** Proje, öğrencinin hocaya kolayca anlatabileceği sadelikte kalır; 4 katmanlı MVC yapısı (`routes → controllers → services → models`) korunur, gereksiz soyutlama eklenmez.
- **Kaynak SQL Dokunulmazlığı:** `sql/01_sema.sql` – `sql/09_online_booking.sql` dosyalarına **asla dokunulmaz**. Trigger, indeks veya şema optimizasyon fikirleri yalnızca her turun altındaki **Sabah Onayına SQL / Trigger Önerileri** başlığına yazılır.
- **Güvenli Sınır:** Her saat en fazla **1–2 küçük, yüksek faydalı** iyileştirme (görsel/erişilebilirlik cilası, tekrar eden kod temizliği, gereksiz ara adım azaltma, sorgu netleştirme) uygulanır ve mutlaka `npm test` + `node --check` ile doğrulanır. Test kırılırsa değişiklik geri alınır.
- **Swarm Modeli:** Tüm alt ajanlar `Gemini 4 Hydrogen (Medium)` (`gemini-4-hydrogen-medium`) ile çalışır.

---

## Başlangıç Tabanı · 6 Aralık 2026 · 02:40

- **Durum:** Zeytin & Taş Butik Otel görselli vitrini (`/booking/`, 7 yerel `.jpg` görsel), `/panel/` cilası, `src/utils/validators.js` ortak doğrulayıcıları, modellere Türkçe `Amaç / Tablolar / SQL Kuralları` notları ve `docs/KOD_VE_DB_HARITASI.md` tamamlandı.
- **Taban Test Sonucu:** `npm test` → **157 geçti**, 0 başarısız, 3 koşullu atlandı (toplam 160 test).
- **Canlı Demo:** `http://127.0.0.1:3003` (`otel-booking-mxa7v8yg`).

---

## Saatlik Turlar

### 7 Aralık 2026 · 10:00 — Müşteri Vitrini Mobil Altbilgi Dokunma Alanı ve `seasonPriceController` Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Müşteri Vitrini Mobil Altbilgi Bağlantıları Dokunma Hedefi (`public/booking/booking.css`):**
     - `@media (max-width: 720px)` bloğunda `.site-nav a, .panel-link` kuralına `.footer-links a` eklenerek `min-height: 44px; display: inline-flex; align-items: center;` uygulandı; `.site-nav a, .footer-links a` için `padding: 8px 6px;` ve `.footer-links` için `gap: 4px 12px;` tanımlandı (satır 756–758).
     - **Neden daha pozitif/erişilebilir:** Üst gezinme bağlantıları önceki turlarda 44 px dokunma hedefine taşınmış olsa da müşteri vitrininin altbilgisindeki bağlantılar (`.footer-links a`) mobilde küçük dokunma alanında kalıyordu; artık 390 px mobil görünümde altbilgi bağlantıları da WCAG / `DESIGN.md` 44 px dokunma hedefi ve hizalamasına ulaştı. Mevcut DOM ID'leri, HTML/JS akışı, masaüstü yerleşimi, API sözleşmeleri ve CSP kuralları birebir korundu.
  2. **`seasonPriceController.js` Gövde ve Kimlik Doğrulama Yardımcılarının Tekilleştirilmesi (`src/controllers/seasonPriceController.js`):**
     - `validateCreateBody` ve `validateUpdateBody` içinde tekrarlanan `assertPlainObject(body)` + `assertAllowedKeys(body, ALLOWED_FIELDS)` kontrolü `assertRequestBody(body)` yardımcısında; `update` ve `remove` metotlarında 2 kez tekrarlanan `parsePositiveInt(request.params.id, 'Sezon fiyatı kimliği')` çağrısı `parseSeasonPriceId(request)` yardımcısında birleştirildi (133 → 140 satır).
     - **Neden daha sade:** Sezon fiyatı denetleyicisi `roomTypeController.js`, `roomController.js` ve `stayController.js` ile aynı gövde ve kimlik doğrulama kalıbına hizalanarak öğrencinin hocaya denetleyici katmanını tek noktadan anlatması kolaylaştı. 4 katmanlı MVC yapısı, `VALIDATION_ERROR` kodları, Türkçe hata mesajları ve API sözleşmeleri birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `src/`, `public/`, `tests/`, `scripts/`, `api/` (`node_modules` hariç) altındaki **75 `.js` dosyası** kontrol edildi, **0 hata**.
  - `npm test`: **182 test — 179 geçti, 0 başarısız, 3 koşullu atlandı** (`2920.5611 ms`; 179 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short sql/`: `sql/01`–`sql/09` dosyalarına dokunulmadı (yalnızca önceki izlenmeyen `sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql` ve `sql/11_demo_catalog.sql` listelendi).
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu standart sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve `BypassSandbox: true` çalıştırma izni kullanıcı tarafından reddedildiği için `3003` konteyneri henüz yeniden derlenemedi (bu nedenle canlı HTTP kontrolleri yapılamadı).

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`sql/09` dosyalarına dokunulmadı)

1. **`Konaklama(durum, konaklama_id)` Listeleme İndeksi (`sql/01_sema.sql` satır 116–129, `src/models/stayModel.js` `findAllStays` satır 329–359):**
   - *Öneri:* `findAllStays` sorgusu `WHERE k.durum = ?` filtresiyle `ORDER BY k.konaklama_id DESC LIMIT ? OFFSET ?` çalıştırıyor; `Konaklama.durum` üzerinde indeks bulunmadığından aktif veya ayrılan konaklamalar filtrelendiğinde tam tablo taraması ve `filesort` oluşuyor. `Konaklama(durum, konaklama_id)` bileşik indeksi bu sorguyu doğrudan indeks taramasına çevirir.
2. **`Odeme(odeme_durumu, odeme_id)` Ödeme Listeleme İndeksi (`sql/01_sema.sql` satır 159–172, `src/models/stayModel.js` `findAllPayments` satır 596–628):**
   - *Öneri:* `findAllPayments` sorgusu `WHERE p.odeme_durumu = ?` filtresiyle `ORDER BY p.odeme_id DESC LIMIT ? OFFSET ?` çalıştırıyor; `Odeme.odeme_durumu` üzerinde tekil veya öncü indeks bulunmadığından iade/hatalı/tamamlandı ödeme listelerinde tam tablo taraması ve `filesort` önlenebilir.

### 7 Aralık 2026 · 09:00 — Müşteri Geçmişi Kart Vurgusu ve `roomController` Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Müşteri Vitrini `Rezervasyonlarım` Kartlarına Fare/Klavye Odak Geçişi (`public/booking/booking.css`):**
     - `.history-item` kuralına `transition: border-color 140ms ease, background-color 140ms ease;` eklendi; `.history-item:hover, .history-item:focus-within` durumları için `border-color: var(--border); background: var(--surface);` tanımlandı (satır 491–506).
     - **Neden daha pozitif/erişilebilir:** Müşteri vitrinindeki **Rezervasyonlarım** listesinde her rezervasyon kartı fareyle üzerine gelindiğinde veya içindeki `Vazgeç` düğmesine `Tab` ile klavye odağı taşındığında `DESIGN.md` içindeki ~140 ms durum geçişi kuralına uygun net çerçeve ve yüzey geri bildirimi verir; `@media (prefers-reduced-motion: reduce)` altında geçişler otomatik devre dışı kalır. Mevcut DOM ID'leri (`#history` vb.), HTML/JS akışı, API sözleşmeleri ve CSP kuralları birebir korundu.
  2. **`roomController.js` Gövde ve Kimlik Doğrulama Yardımcılarının Tekilleştirilmesi (`src/controllers/roomController.js`):**
     - `validateCreateBody` ve `validateUpdateBody` içinde tekrarlanan `assertPlainObject` + `assertAllowedKeys(..., ALLOWED_ROOM_FIELDS)` kontrolü `assertRequestBody(body)` yardımcısında; `getById`, `update`, `updateStatus` ve `remove` metotlarında 4 kez tekrarlanan `parsePositiveInt(request.params.id, 'Oda kimliği')` çağrısı `parseRoomId(request)` yardımcısında birleştirildi (164 → 171 satır).
     - **Neden daha sade:** Oda denetleyicisindeki gövde ve kimlik doğrulama adımları `roomTypeController.js` ve `stayController.js` kalıplarıyla hizalanarak öğrencinin hocaya denetleyici katmanını tek noktadan anlatması kolaylaştı. 4 katmanlı MVC yapısı, `validateStatusBody` tek-alan kuralı, hata kodları, Türkçe mesajlar ve API sözleşmeleri birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `src/`, `public/`, `tests/`, `scripts/`, `api/` (`node_modules` hariç) altındaki **75 `.js` dosyası** kontrol edildi, **0 hata** (`Failed: 0`).
  - `npm test`: **182 test — 179 geçti, 0 başarısız, 3 koşullu atlandı** (`2885.5919 ms`; 179 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short` / `git diff --stat`: `sql/01`–`sql/09` dosyalarına dokunulmadı (bu turda yalnızca `public/booking/booking.css` ve `src/controllers/roomController.js` değiştirildi).
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu standart sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve `BypassSandbox: true` çalıştırma izni reddedildiği için `3003` konteyneri henüz yeniden derlenemedi (bu nedenle canlı `/api/v1/health/ready`, `/booking/`, `/panel/` kontrolleri yapılamadı).

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`sql/09` dosyalarına dokunulmadı)

1. **`rezervasyon_cakisma_insert` ve `rezervasyon_cakisma_update` İçinde `Oda.durum` Denetimi (`sql/06_tetikleyiciler.sql` satır 28–39 ve 72–83):**
   - *Öneri:* İki tetikleyici de zaten `SELECT oda_id INTO kilitli_oda FROM Oda WHERE oda_id = NEW.oda_id FOR UPDATE` ile odayı kilitliyor ancak `Oda.durum` değerini okumuyor. Aynı `SELECT ... FOR UPDATE` sorgusu içinde `durum` sütunu da okunarak `Tadilatta` veya `Arizali` durumundaki bir odaya doğrudan SQL üzerinden aktif rezervasyon eklenmesi/taşınması ek sorgu maliyeti olmadan `SIGNAL SQLSTATE '45000'` ile engellenebilir.
2. **`IslemLog` `UPDATE`/`DELETE` Kimlik İzi ve `Konaklama` Denetim Tetikleyicileri (`sql/06_tetikleyiciler.sql` satır 207–262 ve 281–324):**
   - *Öneri:* `trg_rezervasyon_log_ai` ve `trg_odeme_log_ai` tetikleyicileri `kullanici_id` alanını doldururken (`NEW.olusturan_kullanici_id`, `NEW.tahsil_eden_kullanici_id`), `trg_rezervasyon_log_au`/`ad` ve `trg_odeme_log_au`/`ad` tetikleyicileri `IslemLog.kullanici_id` sütununu `NULL` bırakıyor; ayrıca `Konaklama` tablosu için `AFTER INSERT`/`AFTER UPDATE` denetim logu tetikleyicisi bulunmuyor. Bağlantı bazlı oturum değişkeni (ör. `@current_actor_user_id`) veya `Konaklama` denetim tetikleyicileriyle denetim izi tamamlanabilir.

### 7 Aralık 2026 · 08:00 — Panel Bağlantı Düğmeleri Alt Çizgi Temizliği ve `roomTypeController` Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Ortak `.btn` Sınıfında Bağlantı Alt Çizgisinin Kaldırılması (`public/styles.css`):**
     - Önceden yalnızca `.session-bar a.btn` için tanımlı olan `text-decoration: none;` kuralı kaldırılıp ortak `.btn` sınıfına (satır 372) taşındı.
     - **Neden daha pozitif/temiz:** `/panel/` sayfasında Genel Bakış başlığındaki `Oda Paneli` (`<a class="btn btn-primary btn-sm">`) düğmesi ile `/panel/rooms/` sayfasındaki `Yönetim Paneli Girişine Git`, `← Ana Yönetim Paneli`, `Müşteri Sitesi`, `Oda Panosu`, `Türler & Sezon Fiyatları` ve `Ekstralar Kataloğu` bağlantı düğmelerinde görünen varsayılan tarayıcı alt çizgisi kalktı; odak halkası (`:focus-visible`), DOM ID'leri, HTML/JS/API akışı ve CSP uyumu birebir korundu.
  2. **`roomTypeController.js` Gövde ve Kimlik Doğrulama Yardımcılarının Tekilleştirilmesi (`src/controllers/roomTypeController.js`):**
     - `validateCreateBody` ve `validateUpdateBody` içinde tekrarlanan `assertPlainObject` + `assertAllowedKeys(..., ALLOWED_FIELDS)` kontrolü `assertRequestBody(body)` yardımcısında; `getById`, `update`, `remove`, `getIncludedServices` ve `replaceIncludedServices` metotlarında 5 kez tekrarlanan `parsePositiveInt(request.params.id, 'Oda tipi kimliği')` çağrısı `parseRoomTypeId(request)` yardımcısında birleştirildi (151 → 155 satır).
     - **Neden daha sade:** Oda tipi denetleyicisindeki tüm uçlar aynı kimlik ayrıştırma ve gövde doğrulama yardımcısını kullanır hale gelerek `stayController.js` kalıbıyla hizalandı; öğrencinin hocaya kontrol katmanını anlatması kolaylaştı. 4 katmanlı MVC yapısı, API sözleşmeleri, hata kodları ve Türkçe hata mesajları birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `node_modules` hariç **75 `.js` dosyası** kontrol edildi, **0 hata**.
  - `npm test`: **182 test — 179 geçti, 0 başarısız, 3 koşullu atlandı** (`2887.5707 ms`; 179 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short`: `sql/01`–`sql/09` dosyalarına dokunulmadı (yalnızca önceki izlenmeyen `sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql` ve `sql/11_demo_catalog.sql` listelendi; bu turda yalnız `public/styles.css` ve `src/controllers/roomTypeController.js` değişti).
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu standart sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve `BypassSandbox: true` izni reddedildiği için `3003` konteyneri henüz yeniden derlenemedi.

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`sql/09` dosyalarına dokunulmadı)

1. **`IslemLog` Denetim Günlüğü Filtreleme ve Sıralama İndeksleri (`sql/01_sema.sql` satır 191–201, `sql/05_normalizasyon.sql` satır 67, `src/models/reportModel.js` `findAuditLogs`):**
   - *Öneri:* `IslemLog` tablosunda (`sql/01_sema.sql`'de `IslemLogu`, `sql/05_normalizasyon.sql`'de `IslemLog`) yalnızca `PRIMARY KEY (log_id)` ve `kullanici_id` FK indeksi bulunuyor. `findAuditLogs` sorgusu `etkilenen_tablo` / `islem_turu` filtreleriyle `ORDER BY islem_zamani DESC, log_id DESC LIMIT ? OFFSET ?` çalıştırdığından, `IslemLog(etkilenen_tablo, islem_turu, islem_zamani, log_id)` ve `IslemLog(islem_zamani, log_id)` indekslerinin eklenmesi tam tablo taraması ile `filesort` maliyetini önler.
2. **`Rezervasyon` Oda Tipi Kapasitesi ve Kişi Sayısı Tetikleyicisi (`sql/01_sema.sql` satır 42–50 & 96–113, `sql/06_tetikleyiciler.sql`):**
   - *Öneri:* `Rezervasyon` tablosunda `yetiskin_sayisi >= 1`, `cocuk_sayisi >= 0` ve `(yetiskin_sayisi + cocuk_sayisi) <= OdaTipi.kapasite` kuralı şu an yalnızca uygulama katmanında denetleniyor. Doğrudan SQL yazımlarında da oda tipi kapasitesinin aşılmasını önlemek için `BEFORE INSERT` / `BEFORE UPDATE` tetikleyicisi (veya pozitif kişi sayısı `CHECK` kısıtı ile kapasite trigger'ı) eklenmesi önerilir.

### 7 Aralık 2026 · 07:00 — Oda Paneli Ekstra Seçim Satırı Cilası ve `reportModel` Sayısal Dönüşüm Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Oda Paneli (`/panel/rooms/`) Dahil Ekstralar Modalı Seçim Satırları Cilası (`public/rooms/rooms-panel.css`):**
     - Oda tipi modalındaki `.checkbox-item` satırlarına masaüstünde `min-height: 36px`, `padding: 6px 8px`, `border-radius: var(--radius-sm)`, `transition: background-color var(--transition-fast)` ve `:hover` / `:focus-within` durumlarında `background: var(--color-surface);` vurgusu eklendi (satır 199–215).
     - `@media (max-width: 640px)` bloğuna `.checkbox-item { min-height: 44px; }` dokunma hedefi eklendi (satır 245–247); `@media (prefers-reduced-motion: reduce)` altında `.room-card, .checkbox-item { transition: none; }` koruması uygulandı (satır 255–258).
     - **Neden daha pozitif/erişilebilir:** Yönetici `/panel/rooms/` üzerinden bir oda tipine ücretsiz dahil ekstra seçerken satırın tamamı net bir tıklama alanına kavuştu; klavyeyle (`Tab`) veya fareyle satırlar arasında gezinirken etkin seçenek açık biçimde vurgulanıyor ve mobilde WCAG 44 px dokunma hedefi sağlanıyor. Mevcut DOM ID'leri, JS/API akışı ve CSP uyumu birebir korundu.
  2. **`reportModel.js` Boş Bırakılabilir Sayısal Alan Dönüşümünün Tekilleştirilmesi (`src/models/reportModel.js`):**
     - Dosya başına `toNullableNumber(value)` (`value == null ? null : Number(value)`) yardımcısı eklenerek `mapDailyMovement`, `mapOverdueOrWalkIn`, `mapAuditLog` ve `findTodayArrivals` içinde 9 kez tekrarlanan `!= null ? Number(...) : null` / iç içe üçlü (`ternary`) sayısal dönüşümleri tek kalıpta birleştirildi (337 satır).
     - **Neden daha sade:** Rapor modelindeki tüm satır eşleme fonksiyonları aynı `null`/sayı dönüşüm kuralını paylaşarak tekrarlayan koşullu ifadelerden arındı; öğrencinin hocaya veri dönüşümünü anlatması kolaylaştı. 4 katmanlı MVC yapısı, SQL sorguları, dönen JSON alan adları ve API sözleşmeleri birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `node_modules` hariç **75 `.js` dosyası** kontrol edildi, **0 hata**.
  - `npm test`: **182 test — 179 geçti, 0 başarısız, 3 koşullu atlandı** (`2930.9506 ms`; 179 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short sql/`: `sql/01`–`sql/09` dosyalarına dokunulmadı (yalnızca önceki izlenmeyen `sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql` ve `sql/11_demo_catalog.sql` listelendi).
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu standart sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve `BypassSandbox: true` çalıştırma izni reddedildiği için `3003` konteyneri henüz yeniden derlenemedi (bu nedenle canlı `/api/v1/health/ready`, `/booking/`, `/panel/`, `/panel/rooms/` HTTP kontrolleri çalıştırılamadı).

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`sql/09` dosyalarına dokunulmadı)

1. **`Odeme` Tablosunda Rezervasyon–Konaklama Bağlantı Kısıtı ve Tutarlılık Trigger'ı (`sql/01_sema.sql`, `sql/06_tetikleyiciler.sql`):**
   - *Öneri:* `Odeme` tablosunda hem `rezervasyon_id` hem `konaklama_id` `NULL` bırakılabilir durumda (`CHECK (rezervasyon_id IS NOT NULL OR konaklama_id IS NOT NULL)` yok); ayrıca ikisi birden dolu olduğunda `Konaklama.rezervasyon_id` ile eşleşmesi şu an yalnızca `stayService.createPayment` uygulama katmanında denetleniyor. Doğrudan SQL yazımlarında da yetim ödeme veya çapraz rezervasyon–konaklama eşleşmesini önlemek için `CHECK` kısıtı ile `BEFORE INSERT`/`BEFORE UPDATE` tutarlılık trigger'ı eklenmesi önerilir.
2. **`Konaklama(rezervasyon_id, fiili_giris_zamani)` Walk-in Günlük Varış İndeksi (`sql/01_sema.sql`, `src/models/reportModel.js` `findTodayArrivals`):**
   - *Öneri:* `findTodayArrivals` içindeki `UNION ALL` ikinci kolu (`WHERE k.rezervasyon_id IS NULL AND k.fiili_giris_zamani >= CURRENT_DATE AND k.fiili_giris_zamani < CURRENT_DATE + INTERVAL 1 DAY`) walk-in girişleri sorguluyor; `Konaklama(rezervasyon_id, fiili_giris_zamani)` bileşik indeksinin eklenmesi hem bu aralık taramasını hem de rezervasyon–konaklama eşleşmelerini hızlandırır.

### 7 Aralık 2026 · 06:00 — Müşteri Vitrini Satır Odak Geçişi ve `stayController` Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Müşteri Vitrini Oda Seçeneği ve Ek Hizmet Satırlarında Klavye/Fare Odak Vurgusu (`public/booking/booking.css`):**
     - `.room-option:hover` ve `.room-option.unavailable:hover` yanına `:focus-within` seçicileri eklendi.
     - `.service-row` için `transition: border-color 140ms ease, background-color 140ms ease;` tanımlandı; `.service-row:hover, .service-row:focus-within` (`border-color: var(--border); background: var(--surface);`) ve `.service-row.included:hover, .service-row.included:focus-within` (`border-color: #8BBF97; background: #F4F9F7;`) kuralları eklendi.
     - **Neden daha pozitif/erişilebilir:** Müsait/dolu oda kartları ve ek hizmet satırlarında `Tab` ile klavye gezinmesi yapılırken (`Seç` düğmesi veya hizmet adet girişi odaklandığında) veya fareyle üzerine gelindiğinde satır çerçevesi ve arka planı `DESIGN.md` içindeki ~140 ms durum geçişi kuralına uygun net görsel geri bildirim verir; `@media (prefers-reduced-motion: reduce)` ile hareket hassasiyeti korunur. Tüm DOM ID'leri, JS/API akışı ve CSP uyumu birebir korundu.
  2. **`stayController.js` İstek Gövdesi, Liste Sorgusu ve Kimlik Doğrulama Yardımcılarının Tekilleştirilmesi (`src/controllers/stayController.js`):**
     - `validateCheckInBody`, `validateAddServiceBody`, `validateCheckOutBody` ve `validateCreatePaymentBody` içindeki 4 tekrarlanan `assertPlainObject` + `assertAllowedKeys` bloğu `assertRequestBody(body, allowedKeys)` yardımcısında birleştirildi.
     - `validateStaysListQuery` ve `validatePaymentsListQuery` fonksiyonları tek bir `validateListQuery(query, { idFields, statuses, statusLabel })` yardımcısında birleştirildi.
     - `getStayById`, `addStayService` ve `checkOut` içindeki 3 tekrarlanan `parsePositiveInt(request.params.id, 'Konaklama kimliği')` çağrısı `parseStayId(request)` yardımcısında toplandı (286 → 276 satır, **-10 net satır**).
     - **Neden daha sade:** Konaklama ve ödeme denetleyicisindeki tekrarlayan doğrulama kalıpları tek noktada toplanarak öğrencinin hocaya kolayca açıklayabileceği okunaklı bir yapıya kavuştu; 4 katmanlı MVC yapısı, API sözleşmeleri, `VALIDATION_ERROR` kodları, Türkçe mesajlar ve transaction/kilit akışı birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `node_modules` hariç **75 `.js` dosyası** kontrol edildi, **0 hata**.
  - `npm test`: **182 test — 179 geçti, 0 başarısız, 3 koşullu atlandı** (`2917.2041 ms`; 179 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short` / `git diff --stat`: `sql/01`–`sql/09` dosyalarına dokunulmadı (yalnızca önceki izlenmeyen `sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql` ve `sql/11_demo_catalog.sql` listelendi).
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu standart sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve `BypassSandbox: true` izni reddedildiği için `3003` konteyneri henüz yeniden derlenemedi.

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`sql/09` dosyalarına dokunulmadı)

1. **`Konaklama` Aynı Odaya Çift Aktif Konaklama Koruması (`sql/06_tetikleyiciler.sql` satır 86–155, `sql/01_sema.sql` satır 116–129):**
   - *Öneri:* `konaklama_baglama_insert` ve `konaklama_baglama_update` tetikleyicileri `rezervasyon_id` tutarlılığını denetliyor ancak doğrudan SQL üzerinden aynı `oda_id` için ikinci bir aktif konaklama (`fiili_cikis_zamani IS NULL AND NOT (durum <=> 'Ayrildi')`) açılmasını engellemiyor. `BEFORE INSERT`/`BEFORE UPDATE` içinde `Oda` kilidiyle aktif konaklama çakışması denetimi (veya üretilmiş sütun + `UNIQUE` indeks) eklenmesi önerilir.
2. **`Rezervasyon` Durum ve Giriş Tarihi Listelemesi İçin Bileşik İndeks (`sql/01_sema.sql` satır 96–113, `src/models/reservationModel.js`):**
   - *Öneri:* Panelde durum filtresi (`Beklemede`, `Onaylandi` vb.) ve giriş tarihine göre yapılan listeleme/sıralama sorgularında tam tablo taraması ve `filesort` maliyetini önlemek için `Rezervasyon(durum, giris_tarihi, rezervasyon_id)` bileşik indeksinin (`idx_rezervasyon_durum_giris`) eklenmesi önerilir.

### 7 Aralık 2026 · 05:00 — Müşteri Vitrini Mobil Dahil Hizmet Izgarası ve `roomTypeService` Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Müşteri Vitrini Mobilde Dahil Edilen Ücretsiz Hizmet Satırlarının Hizalaması (`public/booking/booking.css`):**
     - `@media (max-width: 720px)` bloğuna (satır 751–755) `.service-row.included` için `.service-row` ile ortak `grid-template-columns: 68px minmax(0, 1fr);` ve `.service-row.included .included-badge` için `grid-column: 1 / -1; justify-self: start; text-align: left;` kuralı eklendi.
     - **Neden daha pozitif/erişilebilir:** Masaüstündeki `.service-row.included` (`84px minmax(0, 1fr) auto`) seçicisi daha yüksek özgüllüğe sahip olduğu için 390 px mobil görünümde `.service-row` kuralını eziyor ve `"Odaya Dahil — Ücretsiz (0,00 ₺)"` rozeti orta açıklama sütununu sıkıştırıyordu; artık dahil edilen hizmet satırları da dar ekranda 68 px görsel + tam genişlik açıklama + alt satırda sola hizalı rozet düzeniyle okunaklı hale geldi. Tüm DOM ID'leri, JS/API akışı, masaüstü yerleşimi ve CSP uyumu korundu.
  2. **`roomTypeService.js` Bulunamadı ve Model Yapılandırma Kontrollerinin Tekilleştirilmesi (`src/services/roomTypeService.js`):**
     - Servis metotlarında 5 kez tekrarlanan `404 RESOURCE_NOT_FOUND` kontrolü `assertRoomTypeFound(result, message = 'Oda tipi bulunamadı.')` yardımcısında, 2 kez tekrarlanan `500 INTERNAL_ERROR` dahil hizmet modeli kontrolü ise `requireIncludedServiceModel(includedServiceModel)` yardımcısında birleştirildi (79 → 75 satır, **-4 net satır**).
     - **Neden daha sade:** `roomService.js` (`assertRoomFound`) ve `guestService.js` (`assertGuestFound`) ile aynı kalıp yakalanarak oda tipi CRUD ve dahil hizmet metotları öğrencinin hocaya kolayca açıklayabileceği yapıya kavuştu; 4 katmanlı MVC yapısı, hata kodları, Türkçe hata mesajları ve API sözleşmeleri birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `node_modules` hariç **75 `.js` dosyası** kontrol edildi, **0 hata**.
  - `npm test`: **182 test — 179 geçti, 0 başarısız, 3 koşullu atlandı** (`2909.4197 ms`; 179 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short sql/`: `sql/01`–`sql/09` dosyalarına dokunulmadı (yalnızca önceki `sql/10` ve `sql/11` izlenmeyen dosyalar listelendi).
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu standart sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve `BypassSandbox: true` çalıştırma izni reddedildiği için `3003` konteyneri henüz yeniden derlenemedi (bu nedenle canlı `/api/v1/health/ready`, `/booking/`, `/panel/` kontrolleri yapılamadı).

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`sql/09` dosyalarına dokunulmadı)

1. **`RezervasyonTutma` Genel Aktif Tutma Taraması İçin İndeks (`sql/09_online_booking.sql`, `sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql`, `src/models/reportModel.js`):**
   - *Öneri:* Mevcut indeksler (`idx_tutma_oda_tarih_bitis`, `idx_tutma_misafir_uygunluk`, `idx_tutma_aktif_aralik`) `oda_id` veya `misafir_id` sütunuyla başlıyor; oysa `reportModel.findActiveHolds()` ve `vw_secili_odeme_bekleyen_odalar` görünümü tüm odalar genelinde `WHERE rezervasyon_id IS NULL AND birakilma_zamani IS NULL AND bitis_zamani > UTC_TIMESTAMP(6) ORDER BY bitis_zamani ASC` sorgusunu çalıştırıyor. `RezervasyonTutma(rezervasyon_id, birakilma_zamani, bitis_zamani)` bileşik indeksinin (`idx_tutma_genel_aktif`) eklenmesi tam tablo taramasını ve `filesort` maliyetini önler.
2. **`Kullanici` Rol–Kimlik Tutarlılığı Tetikleyicisi (`sql/06_tetikleyiciler.sql`):**
   - *Öneri:* `kullanici_kimlik_insert` ve `kullanici_kimlik_update` tetikleyicileri (satır 156–170) yalnızca `personel_id` ve `misafir_id` alanlarının ikisinin birden dolu olmasını engelliyor; ancak `rol = 'Misafir'` iken `misafir_id` boş veya `rol IN ('Yonetici', 'Resepsiyon')` iken `personel_id` boş kalabiliyor. `authService` ve `customerAuthService` kurallarıyla hizalı olacak şekilde `rol` ile `personel_id`/`misafir_id` eşleşmesini doğrulayan trigger koşulu eklenmesi önerilir.

### 7 Aralık 2026 · 04:00 — Panel Mobil Form/Adisyon Cilası ve `bookingModel` Oda Tipi Eşleme Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Personel ve Oda Paneli Mobil Form, Filtre ve Adisyon Modalı Cilası (`public/styles.css`):**
     - `@media (max-width: 640px)` bloğuna (satır 787–820) eklenen kurallarla:
       - `.inline-filters` ve `.inline-search` kapları `width: 100%`, içlerindeki `select` ve `input` kontrolleri `flex: 1 1 100%; min-width: 0;` yapıldı.
       - Tüm form girişleri (`input[type="text|password|email|tel|number|date|search"]`, `select`) için `min-height: 44px;` dokunma hedefi eklendi.
       - Konaklama Adisyon modalındaki `.folio-summary` tek sütuna (`grid-template-columns: 1fr`), `.modal-actions` ise `flex-wrap: wrap` ve esnek düğmelere (`flex: 1 1 auto`) geçirildi.
     - **Neden daha pozitif/erişilebilir:** Hem `/panel/` hem ortak `styles.css` kullanan `/panel/rooms/` sayfasında 390 px mobil ekranda filtre ve arama alanlarının daralması/taşması önlendi; form kontrolleri `DESIGN.md` / WCAG 44 px dokunma hedefi standardına ulaştı ve Adisyon modalı sıkışmadan okunaklı hale geldi. Tüm DOM ID'leri, JS/API akışı ve masaüstü (`> 640px`) yerleşimi birebir korundu.
  2. **`bookingModel.js` Oda Tipi Satır Dönüşümünün Tekilleştirilmesi (`src/models/bookingModel.js`):**
     - `roomTypes` metodundaki vitrin (`!checkIn || !checkOut`) ve tarihli fiyat/müsaitlik dallarında iki kez tekrarlanan 11 alanlı oda tipi nesne eşlemesi tek bir `mapRoomTypeItem(row, includedByType, { priced = false } = {})` yardımcısında birleştirildi (658 → 645 satır, **-13 net satır**).
     - **Neden daha sade:** Vitrin ve tarihli arama çıktılarının alan eşlemesi tek fonksiyonda toplanarak öğrencinin hocaya kolayca açıklayabileceği yapıya kavuştu; 4 katmanlı MVC yapısı, SQL sorguları, kilit/transaction sırası ve API sözleşmeleri birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `node_modules` hariç **75 `.js` dosyası** kontrol edildi, **0 hata**.
  - `npm test`: **182 test — 179 geçti, 0 başarısız, 3 koşullu atlandı** (`4149.873 ms`; 179 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short sql/`: `sql/01`–`sql/09` dosyalarına dokunulmadı (yalnızca daha önceki `sql/10` ve `sql/11` izlenmeyen dosyalar listelendi).
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu standart sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve `BypassSandbox: true` çalıştırma izni reddedildiği için `3003` konteyneri henüz yeniden derlenemedi.

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`sql/09` dosyalarına dokunulmadı)

1. **`sp_check_out` Prosedüründe Kilit Sırası / Deadlock Önlemi (`sql/07_prosedurler_viewlar.sql`, `sql/06_tetikleyiciler.sql`):**
   - *Öneri:* `sp_check_out` (satır 214–234) önce `Konaklama` (`FOR UPDATE`), sonra bağlı `Rezervasyon` (`FOR UPDATE`) satırını kilitliyor; oysa `rezervasyon_cakisma_update` trigger'ı ve `stayModel.checkIn` akışı `Rezervasyon -> Konaklama` sırasında kilit alır. Eş zamanlı `Rezervasyon UPDATE` ile çakışmada deadlock riskini azaltmak için `sp_check_out` içinde kilit sırasının `Rezervasyon -> Konaklama` hiyerarşisine hizalanması önerilir.
2. **`vw_secili_odeme_bekleyen_odalar` CTE Alt Sorgusunda Doğrudan Tablo/İndeks Kullanımı (`sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql`):**
   - *Öneri:* Görünümdeki (satır 85–113) `sayilan_tutmalar` CTE'si, indekslenmemiş `aktif_tutmalar` CTE'sini ilişkili alt sorguda tekrar tarıyor. İlişkili alt sorgunun doğrudan `RezervasyonTutma` temel tablosu üzerinde `rezervasyon_id IS NULL AND birakilma_zamani IS NULL AND bitis_zamani > UTC_TIMESTAMP(6)` filtresiyle çalıştırılarak `idx_tutma_aktif_aralik` indeksinden yararlanması önerilir.

### 7 Aralık 2026 · 03:00 — Oda Paneli Kaydırma Payı / Kart Vurgusu ve `seasonPriceModel` Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Oda Paneli (`/panel/rooms/`) Kaydırma Payı ve Oda Kartı Etkileşimi (`public/rooms/rooms-panel.css`):**
     - `html { scroll-behavior: smooth; }` ve `#section-rack, #section-pricing, #section-extras` hedefleri için masaüstünde `scroll-margin-top: 84px;`, `@media (max-width: 640px)` altında `scroll-margin-top: 148px;` eklendi.
     - `.room-card` geçişine `box-shadow var(--transition-fast)` eklendi; `.room-card:hover, .room-card:focus-within` durumlarına `background: var(--color-surface); box-shadow: 0 6px 18px rgba(35, 44, 40, 0.07);` tanımlandı ve `@media (prefers-reduced-motion: reduce)` altında `scroll-behavior: auto` ile `.room-card { transition: none; }` koruması eklendi.
     - **Neden daha pozitif/erişilebilir:** Üst çubuktaki bölüm bağlantıları tıklandığında bölüm başlıkları yapışkan `.topbar` altında kalmaz (WCAG 2.4.11); Oda Panosu kartları fare ve klavye (`Tab`) odağında `DESIGN.md` içindeki 140 ms durum geçişi kuralına uygun net görsel geri bildirim verir. Mevcut DOM ID'leri, HTML/JS dosyaları ve CSP uyumluluğu birebir korundu.
  2. **`seasonPriceModel.js` Oda Tipi Kilidi ve Tarih Çakışması Kontrolünün Tekilleştirilmesi (`src/models/seasonPriceModel.js`):**
     - `create` ve `update` metotlarında birebir tekrarlanan `OdaTipi` `FOR UPDATE` kilidi ile `SezonFiyati` tarih çakışması kontrolü (`404`/`409`) tek bir `ensureRoomTypeAndNoOverlap(connection, { roomTypeId, currency, startDate, endDate, excludeId = null })` yardımcısında birleştirildi (281 → 277 satır, **-4 net satır**; sorgu ve parametre sırası birebir korundu).
     - **Neden daha sade:** Sezon fiyatı ekleme ve güncelleme işlemlerinde aynı kilit ve çakışma kuralı iki ayrı yerde kopyalanmak yerine tek fonksiyonda toplanarak öğrencinin hocaya kolayca açıklayabileceği yapıya kavuştu; 4 katmanlı MVC yapısı, kilit sırası ve API sözleşmeleri birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `node_modules` hariç **75 `.js` dosyası** kontrol edildi, **0 hata**.
  - `npm test`: **182 test — 179 geçti, 0 başarısız, 3 koşullu atlandı** (`4904.6883 ms`; 179 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short sql/`: `sql/01`–`sql/09` dosyalarına dokunulmadı (yalnızca daha önceki `sql/10` ve `sql/11` izlenmeyen dosyalar listelendi).
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu standart sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve `BypassSandbox: true` çalıştırma izni reddedildiği için `3003` konteyneri henüz yeniden derlenemedi.

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`sql/09` dosyalarına dokunulmadı)

1. **`SezonFiyati` Çakışma Sorgusu İçin Bileşik İndeks ve DB Katmanı Tetikleyicisi (`sql/01_sema.sql`, `sql/06_tetikleyiciler.sql`, `src/models/seasonPriceModel.js`):**
   - *Öneri:* `seasonPriceModel.js` içindeki `create`/`update` çakışma kontrolünün ve `fn_oda_tutari` aramalarının hızlı çalışması için `SezonFiyati(oda_tipi_id, para_birimi, baslangic_tarihi, bitis_tarihi)` bileşik indeksinin eklenmesi; doğrudan SQL üzerinden yapılan ekleme/güncellemelerde de aynı tarih aralığı çakışmasını engelleyen `BEFORE INSERT` / `BEFORE UPDATE` tetikleyicisinin değerlendirilmesi.
2. **`OdaTipiUcretsizHizmet` Ters İndeksi ve `EkHizmet` Silme Kısıtı Değerlendirmesi (`sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql`, `src/models/includedServiceModel.js`, `src/models/extraServiceModel.js`):**
   - *Öneri:* Ek hizmet üzerinden bağlı oda tiplerini sorgulama veya silme denetimi için `OdaTipiUcretsizHizmet(hizmet_id, oda_tipi_id)` ikincil indeksinin eklenmesi ve bir `EkHizmet` kaydı silindiğinde kampanya/oda tipi ücretsiz hizmet eşleşmelerinin sessizce düşmemesi için `fk_otuh_hizmet` kısıtının `ON DELETE CASCADE` yerine `ON DELETE RESTRICT` yapılıp yapılmayacağının değerlendirilmesi.

### 6 Aralık 2026 · 10:00 — Personel Tablosu Klavye Odağı ve `guestService` Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Personel Paneli Tablo Satırlarına Klavye Odağı Vurgusu (`public/styles.css`):**
     - `tbody tr` kuralına `transition: background-color var(--transition-fast);` (140 ms) ve `tbody tr:hover` yanına `tbody tr:focus-within` (`background: var(--color-row-hover);`) eklendi (satır 613–620).
     - **Neden daha pozitif/erişilebilir:** Resepsiyonist ve yönetici tablolarında (`Bugünkü Girişler`, `Bugünkü Çıkışlar`, `Odalar`, `Misafirler`, `Rezervasyonlar`, `Konaklama & Ödeme`) `Tab` ile satır içi işlem düğmeleri ve seçim kutuları arasında gezinirken etkin satır arka planı net biçimde vurgulanır; `DESIGN.md` içindeki 140 ms durum geçişi ve klavye gezinme kurallarına uyar, `@media (prefers-reduced-motion: reduce)` ile hareket hassasiyetini korur. Tüm DOM ID'leri, JS akışı ve CSP uyumluluğu birebir korundu.
  2. **`guestService.js` Opsiyonel Alan ve 404 Kontrolü Sadeleştirmesi (`src/services/guestService.js`):**
     - `validateCreateBody` içinde 8 kez tekrarlanan `body.X !== undefined ? validateField(...) : fallback` kalıbı `optionalField(body, key, fallback)` yardımcısında; `getGuestById`, `updateGuest` ve `deleteGuest` içinde 3 kez tekrarlanan 404 (`RESOURCE_NOT_FOUND`, `'Misafir bulunamadı.'`) kontrolü ise `assertGuestFound(result)` yardımcısında birleştirildi (280 → 276 satır, **-4 net satır**).
     - **Neden daha sade:** `roomService.js` içindeki `assertRoomFound` kalıbıyla tutarlılık sağlandı; misafir oluşturma ve 404 kontrolleri öğrencinin hocaya kolayca açıklayabileceği okunaklı bir yapıya kavuştu. 4 katmanlı MVC yapısı, tüm hata kodları, Türkçe mesajlar ve API sözleşmeleri birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `src/`, `public/`, `tests/`, `scripts/`, `api/` (`node_modules` hariç) altındaki **64 `.js` dosyası** kontrol edildi, **0 hata**.
  - `npm test`: **166 test — 163 geçti, 0 başarısız, 3 koşullu atlandı** (`5788.2506 ms`; 163 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short sql/`: `sql/01`–`sql/09` dosyalarında hiçbir değişiklik yok.
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu standart sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve `BypassSandbox: true` çalıştırma izni reddedildiği için `3003` konteyneri henüz yeniden derlenemedi.

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`sql/09` dosyalarına dokunulmadı)

1. **`Rezervasyon` Müşteri Geçmişi Sıralaması İçin Bileşik İndeks (`sql/01_sema.sql`, `src/models/bookingModel.js`):**
   - *Öneri:* `bookingModel.reservations` içindeki `WHERE misafir_id = ? ORDER BY rezervasyon_id DESC` sorgusunun ek sıralama (`filesort`) yapmadan en güncel talepleri doğrudan indeksten okuyabilmesi için `Rezervasyon(misafir_id, rezervasyon_id)` bileşik indeksinin eklenmesi.
2. **`rezervasyon_cakisma_update` Trigger'ı ve `vw_gunluk_giris_cikis` İçin `Konaklama` Bileşik İndeksi + Sargable Koşul (`sql/01_sema.sql`, `sql/06_tetikleyiciler.sql`, `sql/07_prosedurler_viewlar.sql`):**
   - *Öneri:* `Konaklama` üzerinde `(rezervasyon_id, fiili_cikis_zamani, durum)` bileşik indeksi eklenerek `vw_gunluk_giris_cikis` JOIN'i ve `rezervasyon_cakisma_update` (satır 61–66) alt sorgusunun hızlandırılması; ayrıca `rezervasyon_cakisma_update` içindeki `COALESCE(durum, 'DevamEdiyor') <> 'Ayrildi'` ifadesi yerine sargable `NOT (durum <=> 'Ayrildi')` koşulunun kullanılması.

### 6 Aralık 2026 · 09:00 — Vitrin Kartı Etkileşimi ve `reservationController` Doğrulayıcı Eşlemesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Müşteri Vitrini Oda ve Hizmet Kartlarına Klavye/Fare Durum Geçişi (`public/booking/booking.css`):**
     - `.showcase-card` kuralına `transition: border-color 140ms ease, box-shadow 140ms ease, transform 140ms ease;` eklendi; `:hover` ve `:focus-within` durumlarında `border-color: var(--gold)`, hafif yükseltilmiş gölge (`0 14px 34px rgba(35, 44, 40, 0.10)`) ve `transform: translateY(-2px)` tanımlandı.
     - **Neden daha pozitif/erişilebilir:** Oda Koleksiyonu ve Olanaklar kartları fareyle üzerine gelindiğinde veya içindeki CTA düğmesine klavyeyle odaklanıldığında `DESIGN.md` içindeki ~140 ms durum geçişi kuralına uygun sıcak altın kenarlık ve net görsel geri bildirim sunar; `booking.css` sonundaki `@media (prefers-reduced-motion: reduce)` kuralıyla hareket hassasiyeti olan kullanıcılar için geçişler otomatik kapatılır. Tüm DOM ID'leri, JS akışı ve CSP uyumluluğu birebir korundu.
  2. **`reservationController.js` Alan Doğrulayıcı Eşlemesi ve Tekilleştirmesi (`src/controllers/reservationController.js`):**
     - `validateCreateBody` ile `validateUpdateBody` içinde tekrar eden `validateAdults`, `validateChildren`, `validatePrepaymentAmount` yardımcıları ve `validateUpdateBody` içindeki 7 ayrı `if (body.X !== undefined)` dalı, `FIELD_VALIDATORS` eşleme nesnesi ve `ALLOWED_UPDATE_FIELDS` döngüsü altında birleştirildi; `ALLOWED_CREATE_FIELDS` kümesi `ALLOWED_UPDATE_FIELDS` üzerinden türetildi (217 → 197 satır, **-20 net satır**).
     - **Neden daha sade:** Rezervasyon oluşturma ve güncelleme doğrulamaları `roomController.js` / `roomTypeController.js` ile aynı veri-odaklı tabloya kavuştu; öğrenci yeni bir rezervasyon alanını tek noktadan ekleyip hocaya anlatabiliyor. Tüm API sözleşmeleri, 4 katmanlı MVC yapısı, hata kodları ve Türkçe mesajlar birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `node_modules` hariç **64 `.js` dosyası** kontrol edildi, **0 hata**.
  - `npm test`: **166 test — 163 geçti, 0 başarısız, 3 koşullu atlandı** (`6307.6485 ms`; 163 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short sql/`: `sql/01`–`09` dosyalarında hiçbir değişiklik yok.
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve `BypassSandbox: true` izni reddedildiği için `3003` konteyneri henüz yeniden derlenemedi.

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`09` dosyalarına dokunulmadı)

1. **`sp_konaklama_hesapla` İçin `KonaklamaHizmeti(konaklama_id, toplam_tutar)` Kapsayıcı İndeksi (`sql/01_sema.sql`, `sql/07_prosedurler_viewlar.sql`, `sql/09_online_booking.sql`):**
   - *Öneri:* `sp_konaklama_hesapla` içindeki `SELECT COALESCE(SUM(toplam_tutar), 0) INTO p_hizmet_tutari FROM KonaklamaHizmeti WHERE konaklama_id = p_konaklama_id FOR SHARE` sorgusunun tablo satırlarına gitmeden (covering index scan) toplam ek hizmet tutarını okuyabilmesi için `KonaklamaHizmeti(konaklama_id, toplam_tutar)` bileşik indeksinin eklenmesi.
2. **`sp_aylik_rapor` Sargable Tarih/Durum Koşulu ve `Konaklama(fiili_giris_zamani, fiili_cikis_zamani, oda_id)` İndeksi (`sql/01_sema.sql`, `sql/07_prosedurler_viewlar.sql`):**
   - *Öneri:* `sp_aylik_rapor` içindeki `AND COALESCE(k.fiili_cikis_zamani, CURRENT_DATE + INTERVAL 1 DAY) >= g.gece + INTERVAL 1 DAY` sarmalayıcısı yerine `(k.fiili_cikis_zamani >= g.gece + INTERVAL 1 DAY OR (k.fiili_cikis_zamani IS NULL AND NOT (k.durum <=> 'Ayrildi')))` sargable koşulunun kullanılması ve `Konaklama(fiili_giris_zamani, fiili_cikis_zamani, oda_id)` bileşik indeksiyle aylık doluluk hesabında eski konaklamaların taranmasının azaltılması.

### 6 Aralık 2026 · 08:00 — Mobil Form Düğme Hizalaması ve `reservationService` Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Müşteri Vitrininde Mobil Form ve Arama Düğmelerinin Tam Genişlik Hizalaması (`public/booking/booking.css`):**
     - `@media (max-width: 720px)` bloğuna (satır 663–664) `.search-actions button, .form-stack > button { width: 100%; justify-self: stretch; }` kuralı eklendi (+2 satır).
     - **Neden daha pozitif/erişilebilir:** 390 px mobil görünümde tek sütuna düşen arama (`#search-button`) ve müşteri hesabı (`#login-button`, `#register-button`) birincil düğmeleri sol kenara sıkışmak yerine form alanlarıyla aynı genişliğe yayılarak `#hold-button` ve `.showcase-cta` ile görsel bütünlük ve rahat dokunma hedefi sağladı. Tüm DOM ID'leri, JS akışı, CSP uyumluluğu ve `DESIGN.md` kuralları birebir korundu.
  2. **`reservationService.js` Tekrarlanan Doğrulama, Fiyat ve Güncelleme Akışının Birleştirilmesi (`src/services/reservationService.js`):**
     - `createReservationService` içinde 6 noktada tekrarlanan `findById` + 404 kontrolü `loadReservation(id, notFoundMessage)` yardımcısında, `createReservation` ve `updateReservation` içindeki oda tipi + `fn_oda_tutari` + hata eşleme bloğu `calculateTotalPriceForRoom(roomId, checkIn, checkOut)` yardımcısında (`onlineBookingEnabled` açıkken model transaction içinde hesapladığından gereksiz ön sorguyu atlayacak şekilde) ve `updateReservation`/`approveReservation`/`cancelReservation` içindeki güncelleme + hata eşleme + yeniden okuma akışı `applyReservationUpdate(id, operation)` yardımcısında birleştirildi (239 → 196 satır, **-43 net satır**).
     - **Neden daha sade:** Rezervasyon yaşam döngüsü metotları tekrarlayan 404 ve `try/catch` kalabalığı yerine doğrudan iş adımlarını okunur kılıyor; öğrenci sunumda akışı kolayca açıklayabiliyor. 4 katmanlı MVC yapısı, tüm hata kodları, Türkçe mesajlar ve API sözleşmeleri birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `src/`, `public/` ve `tests/` altındaki **63 `.js` dosyası** kontrol edildi, **0 hata**.
  - `npm test`: **166 test — 163 geçti, 0 başarısız, 3 koşullu atlandı** (`6956.5744 ms`; 163 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short sql/`: `sql/01`–`sql/09` dosyalarında hiçbir değişiklik yok.
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve `BypassSandbox: true` izni kullanıcı tarafından onaylanmadığı için `3003` konteyneri henüz yeniden derlenemedi.

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`09` dosyalarına dokunulmadı)

1. **`vw_gunluk_giris_cikis` İçin `Rezervasyon` Tarih/Durum İndeksleri ve Sargable Koşul (`sql/01_sema.sql`, `sql/07_prosedurler_viewlar.sql`):**
   - *Öneri:* `vw_gunluk_giris_cikis` görünümündeki `WHERE r.giris_tarihi = CURRENT_DATE AND COALESCE(r.durum, 'Onaylandi') = 'Onaylandi'` ve `WHERE r.cikis_tarihi = CURRENT_DATE` sorguları için `Rezervasyon(giris_tarihi, durum)` ve `Rezervasyon(cikis_tarihi)` indekslerinin eklenmesi; `durum` sütunu `NOT NULL DEFAULT 'Onaylandi'` kabulüyle `COALESCE` kaldırılarak `r.durum = 'Onaylandi'` sargable koşulunun kullanılması.
2. **`SezonFiyati` Tarih/Fiyat Bütünlük Kısıtı ve `sp_check_out` İçin `Odeme` Kapsayıcı İndeksleri (`sql/01_sema.sql`, `sql/07_prosedurler_viewlar.sql`):**
   - *Öneri:* `SezonFiyati` tablosuna `baslangic_tarihi <= bitis_tarihi AND gecelik_fiyat >= 0` `CHECK` kısıtı (veya `BEFORE INSERT/UPDATE` trigger'ı) eklenerek `fn_oda_tutari` hesaplamasında ters tarih/negatif fiyat girişinin engellenmesi; `sp_check_out` içindeki `FOR SHARE` toplam sorguları için `Odeme(konaklama_id, odeme_durumu, tutar)` ve `Odeme(rezervasyon_id, konaklama_id, odeme_durumu, tutar)` kapsayıcı indekslerinin eklenmesi.

### 6 Aralık 2026 · 07:00 — Müşteri Vitrini Yapışkan Başlık Kaydırma Payı ve `stayService` Hata Eşleme Birleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Müşteri Vitrininde Yapışkan Üst Çubuk Altında Kalmayan Sayfa İçi Gezinme (`public/booking/booking.css`):**
     - `html` kuralına `scroll-behavior: smooth;` eklendi (`@media (prefers-reduced-motion: reduce)` içindeki `html { scroll-behavior: auto !important; }` kuralı korundu).
     - `#search-heading`, `#account-heading`, `#odalar-vitrin`, `#hizmetler-vitrin`, `#hold-heading` ve `#receipt-heading` hedeflerine masaüstünde `scroll-margin-top: 88px;`, `@media (max-width: 720px)` altında ise `scroll-margin-top: 136px;` eklendi.
     - **Neden daha pozitif/erişilebilir:** Üst gezinme çubuğu (`Odalar`, `Hizmetler`, `Rezervasyon`, `Hesabım`), altbilgi bağlantıları, `.skip-link` ("Rezervasyon aramasına geç") ve oda kilidi/talep alındıktan sonraki programatik odak (`#hold-heading`, `#receipt-heading`) yapışkan `.site-header` altında kalmadan net şekilde görünür hale geldi (WCAG 2.4.11 Odak Engellenmemesi). Tüm DOM ID'leri, JS akışı ve `DESIGN.md` hareket/renk dili birebir korundu.
  2. **`stayService.js` Veritabanı Hata Eşleme Birleştirmesi (`src/services/stayService.js`):**
     - `mapCheckInError`, `mapCheckOutError`, `mapPaymentError` ve `addStayService` içindeki tekrarlayan `ER_NO_REFERENCED_ROW_2` (`1452` → `404`), `ER_DUP_ENTRY` (`1062` → `409`) ve SQL trigger (`45000`/`1644` → `409`) çevirileri `CHECK_IN_ERROR_MAP` ve tek bir `mapStayDatabaseError(error, { notFoundMessage, triggerFallback, extraCodes })` yardımcısında birleştirildi (234 → 196 satır, **-38 net satır**).
     - **Neden daha sade:** Öğrenci sunumda MySQL `SIGNAL 45000` ve yabancı anahtar (`1452`) hatalarının HTTP `409`/`404` dönüşümünü dört dağınık fonksiyon yerine tek merkezî fonksiyondan kolayca gösterebilir. Tüm hata kodları, HTTP durumları, Türkçe mesajlar ve 4 katmanlı MVC yapısı birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `src/`, `public/` ve `tests/` altındaki **63 `.js` dosyası** kontrol edildi, **0 hata** (`Total: 63, Failed: 0`).
  - `npm test`: **166 test — 163 geçti, 0 başarısız, 3 koşullu atlandı** (`7050.3319 ms`; 163 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - `git status --short`: `sql/01`–`sql/09` dosyalarında hiçbir değişiklik yok.
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve gece oturumunda sandbox dışı çalıştırma izni reddedildiği için `3003` konteyneri henüz yeniden derlenemedi.

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`09` dosyalarına dokunulmadı)

1. **`KonaklamaHizmetleri` Kapanmış Konaklama/Miktar Koruması ve Kara Listeli Misafir Trigger'ı (`sql/06_tetikleyiciler.sql`):**
   - *Öneri:* Şu an yalnızca `stayService.js` uygulama katmanında kontrol edilen kapalı (`durum <> 'DevamEdiyor'`) konaklamaya ek hizmet eklenmesini ve `adet <= 0` / `birim_fiyat < 0` girişini engelleyen bir `BEFORE INSERT` tetikleyicisi eklenmesi; ayrıca `Misafir.kara_liste_mi = TRUE` olan misafire doğrudan SQL'den rezervasyon/check-in açılmasını engelleyen tetikleyici kontrolünün eklenmesi.
2. **`vw_oda_durumu` ve `Misafir` Filtreli Liste İçin Bileşik İndeksler (`sql/01_sema.sql`, `sql/07_prosedurler_viewlar.sql`, `src/models/guestModel.js`):**
   - *Öneri:* `vw_oda_durumu` görünümündeki `TemizlikKaydi` alt sorgusu (`WHERE durum IN ('Tamamlandi', 'Denetlendi') AND temizlendimi = TRUE GROUP BY oda_id`, `MAX(bitis_zamani)`) için `TemizlikKaydi(oda_id, durum, temizlendimi, bitis_zamani)` kapsayıcı indeksinin; `guestModel.js` içindeki `WHERE kara_liste_mi = ? ORDER BY misafir_id DESC` sorgusu için ise `Misafir(kara_liste_mi, misafir_id)` indeksinin eklenmesi.

### 6 Aralık 2026 · 06:00 — Personel Paneli Mobil Dokunma Hedefleri ve `roomService` Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama, uygulama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Personel Panelinde Mobil Dokunma Hedefi ve Üst Çubuk Taşma Koruması (`public/styles.css`):**
     - `@media (max-width: 640px)` bloğunda `.nav-tab`, `.btn` ve `.btn-sm` öğelerine `min-height: 44px;` eklendi; `.nav-tab` iç boşluğu `8px 10px` olarak güncellendi.
     - `.session-bar` için `width: 100%; flex-wrap: wrap;` tanımlanarak oturum bilgisi ile `Müşteri Sitesi` / `Çıkış yap` düğmelerinin dar mobil ekranda (`390 px`) taşmadan alt satıra sarması sağlandı.
     - **Neden daha pozitif/erişilebilir:** 04:00 turunda müşteri vitrinine kazandırılan 44 px dokunma hedefi tutarlılığı personel paneline (`/panel/`) de taşındı; tüm DOM ID'leri, JS akışı, CSP uyumluluğu ve masaüstü yerleşimi birebir korundu.
  2. **`roomService.js` Tekrarlanan Kontrol Yardımcıları (`src/services/roomService.js`):**
     - `createRoomService` içinde 4 yerde tekrarlanan `findById` + `RESOURCE_NOT_FOUND` kontrolü `loadRoom(id, notFoundMessage)` yardımcısına, 2 yerde tekrarlanan `status === 'Bos'` aktif konaklama kontrolü `ensureCanMarkVacant(id, status)` yardımcısına ve 3 yerde tekrarlanan `!updated` / `!deleted` 404 kontrolü `assertRoomFound(found)` yardımcısına taşındı (-12 net satır).
     - **Neden daha sade:** Aynı hata kodları (`CONFLICT`, `RESOURCE_NOT_FOUND`), Türkçe hata mesajları, `roomModel` çağrı sırası ve 4 katmanlı MVC yapısı birebir korunarak servis metotları daha kısa ve kolay okunur hale geldi.
- **Doğrulama Çıktısı:**
  - `node --check`: `src/`, `public/` ve `tests/` altındaki **63 `.js` dosyası** kontrol edildi, **0 hata** (`Checked 63 files, Failed: 0`).
  - `npm test`: **166 test — 163 geçti, 0 başarısız, 3 koşullu atlandı** (`8068.1728 ms`; 163 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve sandbox dışı izin bu gece oturumunda reddedildiği için `3003` konteyneri henüz yeniden derlenemedi (dolayısıyla canlı 3003 sağlık/sayfa kontrolü de çalıştırılamadı).

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`09` dosyalarına dokunulmadı)

1. **Kapalı Konaklamaya İşlem ve Sıfır/Negatif Ödeme Engelleyen Trigger'lar (`sql/01_sema.sql`, `sql/06_tetikleyiciler.sql`):**
   - *Öneri:* Şu an yalnızca uygulama/prosedür katmanında kontrol edilen kapalı (`durum = 'Ayrildi'`) konaklamaya sonradan ek hizmet/ödeme eklenmesini ve `Odeme.tutar <= 0` girişini veritabanı katmanında da engelleyen `BEFORE INSERT`/`BEFORE UPDATE` tetikleyicilerinin (`trg_odeme_tutar_kontrol`, `trg_konaklama_hizmeti_kapali_kontrol`) eklenmesi.
2. **`sp_musait_odalar` Sargable `Oda.durum` Koşulu ve Kapsayıcı İndeks (`sql/07_prosedurler_viewlar.sql`, `sql/01_sema.sql`):**
   - *Öneri:* `sp_musait_odalar` içindeki `COALESCE(o.durum, 'Bos') NOT IN ('Tadilatta', 'Arizali')` ifadesi yerine `Oda.durum` (`NOT NULL DEFAULT 'Bos'`) üzerinde doğrudan `o.durum NOT IN ('Tadilatta', 'Arizali')` kullanılması ve `Oda(oda_tipi_id, durum, oda_numarasi)` bileşik indeksi eklenerek `ORDER BY o.oda_numarasi` için `filesort` maliyetinin azaltılması.

### 6 Aralık 2026 · 05:00 — Müşteri Geçmişi Durum Rozetleri ve Bearer Auth Tekilleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Müşteri `Rezervasyonlarım` Geçmişinde `DESIGN.md` Durum Rozetleri (`public/booking/booking.css`, `public/booking/booking.js`):**
     - `booking.css` içine zaten tanımlı `--error-*` ve `--info-*` değişkenlerini kullanan `.status-error` ve `.status-info` rozet sınıfları eklendi; `.history-item` içinde durum rozeti ile `Beklemede` iptal düğmesini sağda düzenli hizalayan `.history-side` grubu (mobilde sola hizalı) eklendi.
     - `booking.js` (`loadHistory`) içinde rezervasyon durumları düz gri metin yerine `DESIGN.md` durum renk çiftleriyle `.status-badge` olarak gösterildi (`Onaylandi` / `Tamamlandi` → `status-success`, `Beklemede` → `status-warning`, `Iptal` → `status-error`, `GirisYapildi` → `status-info`).
     - **Neden daha pozitif/net:** Müşteri veya sunum sırasında hoca/öğrenci talep durumunu tek bakışta ayırt edebiliyor; tüm DOM ID'leri (`#history` vb.) ve JS akışı birebir korundu.
  2. **Bearer Kimlik Doğrulama ve `noStore` Tekilleştirmesi (`src/middlewares/auth.js`, `src/routes/customerAuthRoutes.js`, `src/routes/bookingRoutes.js`):**
     - `createAuthenticate(authService, { property = 'user', createMissingError = unauthorized, cacheControlNoStore = false } = {})` seçenekleri eklenerek `customerAuthRoutes.js` içindeki kopya `^Bearer ([^\s]+)$/i`, `WWW-Authenticate: Bearer` ve `try/catch` bloğu kaldırılıp ortak `createAuthenticate` kullanımına devredildi.
     - `bookingRoutes.js` içindeki satır içi `Cache-Control: no-store` ara yazılımı kaldırılıp `middlewares/auth.js` içindeki ortak `noStore` kullanıldı.
     - **Neden daha sade:** Personel ve müşteri JWT Bearer ayrıştırması tek fonksiyonda birleşti; API hata kodları, başlıklar, `request.user` / `request.customer` ayrımı ve 4 katmanlı MVC yapısı birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `src/`, `public/` ve `tests/` altındaki **63 `.js` dosyası** kontrol edildi, **0 hata**.
  - `npm test`: **166 test — 163 geçti, 0 başarısız, 3 koşullu atlandı** (`7292.54 ms`; 163 birim/HTTP testi geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-mxa7v8yg -f /mnt/c/Users/MertAliAlbayrak/Desktop/DataBaseHakanHoca/compose.yaml up --build -d --wait` komutu sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve sandbox dışı çalıştırma izni gece oturumunda reddedildiği için `3003` konteyneri henüz yeniden derlenemedi.

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`09` dosyalarına dokunulmadı)

1. **`SezonFiyati` tarih aralığı sorgusu ve `COALESCE(para_birimi)` (`sql/01_sema.sql`, `sql/07_prosedurler_viewlar.sql`):**
   - *Öneri:* `fn_oda_tutari` içinde sık çalışan `oda_tipi_id = ? AND COALESCE(para_birimi, 'TRY') = 'TRY' AND baslangic_tarihi < ? AND bitis_tarihi >= ?` sorgusu için `(oda_tipi_id, baslangic_tarihi, bitis_tarihi)` bileşik indeksi eklenmesi ve `para_birimi` sütunu `NOT NULL DEFAULT 'TRY'` yapılarak `COALESCE` sarmalayıcısının kaldırılması.
2. **`RezervasyonTutma` süresi dolmuş kayıt birikimi ve kapsayıcı indeks (`sql/09_online_booking.sql`, `src/models/roomInventory.js`, `src/models/bookingModel.js`):**
   - *Öneri:* `NOT EXISTS` alt sorgularındaki `birakilma_zamani IS NULL AND rezervasyon_id IS NULL AND bitis_zamani > UTC_TIMESTAMP(6)` filtresini hızlandırmak için `(oda_id, birakilma_zamani, rezervasyon_id, bitis_zamani, giris_tarihi, cikis_tarihi)` kapsayıcı indeksinin değerlendirilmesi ve süresi dolmuş eski tutma satırları için periyodik temizlik/arşivleme planı eklenmesi.

### 6 Aralık 2026 · 04:00 — Erişilebilirlik, Mobil Dokunma Hedefleri ve `reportController` Sadeleştirmesi

- **Swarm Özeti:** `ui-polish`, `code-simplifier` ve `qa-check` çalışanları `gemini-4-hydrogen-medium` modeliyle tarama ve doğrulama yaptı; ardından tüm çalışanlar kapatıldı.
- **Uygulanan İyileştirmeler (2 adet):**
  1. **Müşteri Vitrini Kontrast, Mobil Dokunma Alanı ve Ekran Okuyucu Netliği (`public/booking/booking.css`, `public/booking/index.html`):**
     - `--gold-text` tokenı `#8A6A32` değerinden `#755723` değerine çekilerek `--gold-soft` (`#F7F1E3`) ve beyaz zemin üzerindeki küçük rozet/eyebrow metinlerinde WCAG AA (`>= 4.5:1`) kontrast sağlandı; sıcak bronz görünüm korunurken okunabilirlik arttı.
     - `@media (max-width: 720px)` içinde `.site-nav a` ve `.panel-link` için `min-height: 44px; display: inline-flex; align-items: center;` (ve `.site-nav a` için `padding: 8px 6px`) eklenerek 390px mobil ekranda rahat dokunma hedefleri sağlandı.
     - `#selection` ve `#estimate` alanlarına `aria-live="polite"` eklenerek oda ve hizmet seçimi değiştiğinde ekran okuyucuların tutar güncellemesini seslendirmesi sağlandı. DOM ID'leri ve JS akışı korundu.
  2. **`reportController.js` Ortak Doğrulayıcı Birleştirmesi (`src/controllers/reportController.js`):**
     - Dosya içindeki yerel `validationError`, `parseIntInRange` ve elle yazılmış `limit`/`offset`/`table`/`action` kontrolleri kaldırılarak mevcut `src/utils/validators.js` yardımcıları (`parseIntInRange`, `parsePagination`, `parseTrimmedString`, `parseEnum`) kullanıldı (80 → 57 satır, `-23` net satır).
     - **Neden daha sade:** Tüm controller katmanı aynı `validators.js` sözleşmesini kullanır hale geldi; `400 VALIDATION_ERROR` mesajları, sınırlar (`year` 2000–2100, `month` 1–12, `limit` 1–100, `offset >= 0`, `table` 1–50, `action` `AUDIT_ACTIONS`) ve 4 katmanlı MVC yapısı birebir korundu.
- **Doğrulama Çıktısı:**
  - `node --check`: `src/`, `public/` ve `tests/` altındaki 63 `.js` dosyası (ve değiştirilen dosyalar) **0 hata**.
  - `npm test`: **166 test — 163 geçti, 0 başarısız, 3 koşullu atlandı** (`9398.74 ms`; 163 birim/HTTP testi taklit DB havuzuyla geçti, `tests/onlineBooking.integration.test.js` altındaki 3 gerçek MySQL testi izole DB env ayarı olmadığı için atlandı).
  - **3003 Demo Güncellemesi (Beklemede):** `wsl -d Ubuntu -u root -- env PORT=3003 ... docker compose -p otel-booking-mxa7v8yg ... up --build -d --wait` komutu sandbox içinde `Wsl/E_ACCESSDENIED` verdi ve sandbox dışı izin bu gece oturumunda onaylanmadığı için 3003 konteyneri henüz yeniden derlenemedi.

#### Sabah Onayına SQL / Trigger Önerileri (`sql/01`–`09` dosyalarına dokunulmadı)

1. **`Rezervasyon` çakışma ve müsaitlik sorguları için bileşik indeks + sargable `durum` koşulu:**
   - *İlgili yerler:* `sql/01_sema.sql`, `sql/06_tetikleyiciler.sql`, `sql/07_prosedurler_viewlar.sql`, `src/models/bookingModel.js`, `src/models/roomInventory.js`.
   - *Öneri:* `Rezervasyon` tablosuna `(oda_id, giris_tarihi, cikis_tarihi, durum)` bileşik indeksi (`idx_rezervasyon_oda_tarih_durum`) eklenmesi; `durum` sütunu `NOT NULL DEFAULT 'Onaylandi'` olduğundan `COALESCE(durum, 'Onaylandi') NOT IN (...)` sarmalayıcısının kaldırılarak indeks kullanımının açılması.
2. **`Odeme` aylık gelir raporu ve `IslemLog` denetim sorguları için kapsayıcı indeksler:**
   - *İlgili yerler:* `sql/01_sema.sql`, `sql/07_prosedurler_viewlar.sql` (`sp_aylik_rapor`), `src/models/reportModel.js` (`findAuditLogs`).
   - *Öneri:* `Odeme(odeme_durumu, odeme_zamani, tutar)` ve `IslemLog(etkilenen_tablo, islem_turu, islem_zamani DESC)` bileşik indekslerinin eklenmesi.
3. **`Konaklama` aktif konaklama kontrolü için bileşik indeks:**
   - *İlgili yerler:* `sql/07_prosedurler_viewlar.sql`, `src/models/bookingModel.js`, `src/models/roomInventory.js`.
   - *Öneri:* `Konaklama(oda_id, fiili_cikis_zamani, fiili_giris_zamani)` bileşik indeksi eklenerek geçmiş konaklamaların taranmasının önlenmesi.
