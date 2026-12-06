# Proje ilerlemesi

## 6 Aralık 2026 · Görselli Butik Otel Vitrini, MVC Sadeleştirme ve Swarm Teslimi

- **Görselli Otel Web Sitesi (`public/booking/`):** 7 adet yapay zekâ üretimi Akdeniz butik otel görseli (`public/booking/images/*.jpg`) oluşturuldu. `public/booking/index.html`, `booking.css`, `booking.js` **Zeytin & Taş Butik Otel** vitrini olarak baştan tasarlandı; 5 dk oda kilidi, geri sayım, ek hizmet seçimi ve müşteri hesabı akışı korundu. `public/index.html`/`styles.css` (`/panel/`) cilalandı; `src/app.js` `GET /` üzerinde HTML tarayıcıyı `/booking/` adresine yönlendirip API/Newman istemcilerine JSON döndürecek şekilde ayarlandı.
- **MVC Sadeleştirme ve SQL Açıklamaları:** 4 katmanlı MVC yapısı bozulmadan tekrarlayan doğrulamalar `src/utils/validators.js` içine taşındı (`roomTypeController.js`, `roomController.js`, `reservationController.js`, `stayController.js`, `guestService.js`). `roomInventory.js`, `bookingModel.js`, `reservationModel.js` ve `stayModel.js` fonksiyonlarına Türkçe `Amaç / Tablolar / SQL Kuralları` blokları eklendi.
- **Harita ve Postman:** Yeni başlayanlar için [docs/KOD_VE_DB_HARITASI.md](docs/KOD_VE_DB_HARITASI.md) yazıldı ve Postman koleksiyon klasör açıklamaları mevcut testler korunarak sadeleştirildi.
- **Doğrulama:** `npm test` **157 geçti, 0 başarısız, 3 koşullu atlanan** (10 yeni `validators.test.js` testi dahil); `node --check` (`booking.js`, `app.js`, `src/app.js`) geçti; `http://127.0.0.1:3003` (`otel-booking-mxa7v8yg`) Docker üzerinde rebuild edilip 7 görsel `200`, Newman **13 istek / 29 kontrol (0 fail)**, gerçek MySQL eşzamanlılık testi ve canlı tarayıcı kontrolü (`1280x800` ve `390x844`, sıfır konsol/ağ hatası) doğrulandı.

## 6 Aralık 2026 · Ajan devri

- [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) içine Antigravity ve Claude Code için başlangıç sırası, yerel demo adresleri ve kopyalanabilir başlangıç mesajı eklendi. Eski 3000 portu ve 106 testlik aşama, güncel 3003 demosu ve 147 testlik doğrulamayla karışmayacak şekilde güncellendi.
- [SKILLS.md](SKILLS.md) içindeki beceri aktarımı proje devir adımına bağlandı. Bu iş paketi Markdown düzenlemesidir. Uygulama kodu ve veritabanı değişikliği uygulanmadı.

## 6 Aralık 2026 · Müşteri talebi, personel onayı ve çalışma rehberi

- Yerel müşteri sitesi `/booking/` adresinden çalışır. Hesap, oda arama, ek hizmet seçimi, beş dakikalık ayırma ve geçmiş bulunur. Talep `Beklemede` olarak kaydedilir. Personel `/panel/` üzerinden onay, iptal ve sıfırdan rezervasyon oluşturma işlemlerini yapar.
- Uygulama onayda demo ödeme ve durum değişikliğini tek transaction içinde yazar. Bekleyen talep için erken check-in ve doğrudan ön ödeme denemeleri `409` döner. Check-in hizmetleri bir kez aktarır, check-out demo ön ödemesini bakiyeden düşer.
- README tek başlangıç noktası olarak [çalışma rehberine](docs/SUNUM_REHBERI.md) bağlandı. Öğrenme sırası, örnek sorgu, dosya haritası, bağımsız egzersizler ve sözlü soruları eklendi. API, veritabanı, kurulum ve Postman belgeleri güncellendi.
- `npm test` 147 başarılı, üç koşullu entegrasyon testi varsayılan koşuda atlandı. İzole MySQL 8.4 üzerinde üç entegrasyon senaryosu ayrıca geçti: eşzamanlı müşteri yarışı, gerçek beş dakika zaman aşımı, personel yarışı ve onay/iptal/check-in/check-out. Çift onay yalnız bir demo ödeme üretti.
- Playwright ve Edge ile müşteri kayıt → oda ve hizmet → ayırma → talep → çalışan onayı → müşteri geçmişi doğrulandı. Personelin sıfırdan rezervasyonu form üzerinden `201` döndü. Klavye odağı ve 1440 / 390 piksel yerleşim incelendi. Newman müşteri klasöründeki iki açık istekte dört kontrolü geçti.
- İzole demo ayrı Docker Compose projesi `otel-booking-mxa7v8yg` ve `http://127.0.0.1:3003` üzerinde çalışır. SQL 01–08 korundu. Vercel doğrulaması ve mevcut veritabanına 09 uygulaması sonraki aşamadır.

## Hedef 1

- Sekiz SQL dosyasının uygulanma sırası, ER diyagramı ve MySQL kuralları incelendi.
- Eşzamanlı rezervasyon, checkout transaction sahipliği, fiyat geçmişi ve audit kapsamı için geliştirme kararları kaydedildi.

## Hedef 2

- Express ve mysql2 bağlantı havuzu, süreç ve veritabanı sağlık uçları, yerel kurulum ve Postman dosyaları hazırlandı.
- `npm test` ile dokuz HTTP testi geçti. İzole MySQL 8.0.46 üzerinde sekiz kaynak SQL dosyası yüklendi. 14 tablo, 22 yabancı anahtar, 15 trigger, 5 prosedür, 1 function ve 2 view doğrulandı. Örnek veride 20 oda, 50 misafir ve 242 rezervasyon görüldü.
- Yerel HTTP sürecinde ana adres, liveness ve gerçek MySQL readiness istekleri `200`, geçersiz adres `404` döndürdü.
- İzole MySQL durdurulduğunda liveness `200`, readiness `503` döndürdü. Aynı veri diziniyle MySQL tekrar başlatıldı, readiness `200` döndürdü ve 242 rezervasyon korundu.
- Postman koleksiyonu Newman ile hem doğrudan Node.js hem Docker üzerinden gerçek yerel API'ye karşı çalıştırıldı. Her çalıştırmada dört istek ve sekiz yanıt kontrolü geçti.
- Postman 12.39.2'nin imzalı Windows kurucusu doğrulandı ve uygulama kuruldu. GitHub'dan `node-testing` ve `design-taste-frontend` becerileri kullanıcı profiline eklendi.
- Ubuntu WSL içinde Docker Engine 29.10.1 ve Compose 5.8.1 kuruldu. Compose yapılandırması `docker compose config --quiet` ile doğrulandı.
- MySQL 8.4.13 container'ında ilk indirmeden sonra şema collation'ı kaynak SQL ile eşitlendi ve kurulum yeni volume üzerinde doğrulandı. İlk denemenin volume'ü ayrı duruyor.
- Docker uygulaması ve veritabanı sağlıklı. API `http://127.0.0.1:3000` üzerinden çalışıyor. Docker içindeki MySQL'in host port eşlemesi yok. Veritabanı container'ı yeniden başlatıldığında nesneler, 242 rezervasyon ve API readiness doğrulandı.
- WSL'nin boşta kapanmasını önlemek için bu bilgisayarda bir arka plan Ubuntu oturumu açıldı. Windows yeniden başlatıldıktan sonraki adımlar kurulum belgesinde yer alıyor.
- Vercel yayını son hedefte yapılacak.

### Bu Windows bilgisayarındaki yerel MySQL

Windows üzerinde Docker dışı deneme için, sistemin MySQL80 hizmetinden ayrı bir MySQL örneği `127.0.0.1:33316` adresine yapılandırıldı. `.env` doğrudan Node.js çalıştırıldığında bu bağlantıyı kullanır. Docker dışı denemeye dönmek için önce Compose uygulamasını durdurun ve aşağıdaki komutlarla aynı veri dizinini kullanın.

```powershell
$dbProfile = Join-Path $env:LOCALAPPDATA 'OtelYonetimLocal-43112e0def844f49ac37e5fb932d6b15/my.ini'
Start-Process -FilePath 'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysqld.exe' -ArgumentList "--defaults-file=`"$dbProfile`"" -WindowStyle Hidden
npm start
```

## Hedef 3 · Tamamlandı

- Personel girişi, oturum profili ve yönetici kontrolü eklendi. PBKDF2 doğrulaması, HS256 JWT, aktif hesap/personel denetimi ve giriş hız sınırı uygulandı. Giriş sırasında DB hesabı salt okunur çalışıyor.
- `npm test` ile 43 test geçti. Ayrı Docker MySQL örneğinde sentetik hesaplarla 7 gerçek HTTP kontrolü geçti. Ana yerel Docker API’sinde Newman ile 7 istek ve 17 kontrol geçti.
- Sıradaki hedef oda türü, oda ve misafir yönetimi. İstek sözleşmeleri ve Türkçe eğitim notları `docs/API.md` ile `docs/EDUCATION_STAGE_3.md` içinde.

## Panel tasarım hazırlığı

- Videodaki 12 GitHub kaynağı incelendi. Codex becerileri kullanıcı profiline kuruldu, referans dosyaları ayrı bir yerel klasöre indirildi.
- `DESIGN.md` içinde resepsiyon odaklı ilk ekran, renkler, tablo ve form kuralları ile Hedef 7 tarayıcı kontrolleri belirlendi. Seçilen metin ve zemin çiftlerinin kontrastı hesaplandı. Tarayıcı değerlendirmesi çalışan paneli gerektirir.

## Beceri aktarımı ve ajan raporları

- `SKILLS.md` eklendi. Beceri kaynakları, indirme bağlantıları ve Antigravity / Claude Code taşıma yolu kaydedildi.
- Alt ajanların beceri envanteri, aktarım ve devir raporları değerlendirildi. Kararlar `PROJECT_HANDOFF.md`, rapor biçimi ve sorumluluklar `AGENTS.md` içinde.
- Geçici aktarımda 14 beceri klasörü doğrulandı. `npm test` sonucu 43 başarılı test.

## Hedef 4 · Tamamlandı

- Oda türü (`/api/v1/room-types`), oda (`/api/v1/rooms` ve `/:id/status`) ve misafir (`/api/v1/guests`) için parametreli SQL kullanan REST CRUD ve `POST` uçları MVC katmanlarına (`route → controller → service → model → MySQL`) eklendi.
- Ortak hata sözleşmesi (`src/utils/errors.js` + `src/middlewares/errorHandler.js`) `VALIDATION_ERROR` (400), `RESOURCE_NOT_FOUND` (404) ve `CONFLICT` (409 — benzersiz alan çakışması ve yabancı anahtar silme kısıtı) için genişletildi.
- `docker/mysql-init.sh` içinde `otel_app` hesabına `SELECT ON OtelYonetimDB.*` yetkisine ek olarak yalnızca `OdaTipi`, `Oda` ve `Misafir` tabloları için asgari `INSERT, UPDATE, DELETE` yetkisi tanımlandı. Aynı yetkiler kalıcı yerel Docker MySQL volume’üne de veri kaybı olmadan uygulandı.
- `npm test` ile 82/82 otomatik test geçti (9 sağlık, 34 kimlik doğrulama, 23 oda türü, 8 oda, 8 misafir).
- İzole temiz kurulum Docker MySQL 8.4 (`otel_stage4_isolated`, port 3004) üzerinde `otel_app` hesabının yetkisiz `EkHizmet` tablosuna yazamadığı (`ERROR 1142`) ve 19/19 gerçek HTTP E2E kontrolünün (`POST`, `GET`, filtre/arama/sayfalama, `PATCH`, `PATCH /:id/status`, `DELETE`, `403`, `409` FK/unique) geçtiği doğrulandı; geçici ortam temizlendi.
- Ana yerel Docker API’sinde (`http://127.0.0.1:3000`) güncellenen Postman koleksiyonu Newman ile çalıştırıldı: 10 istek ve 23 kontrol geçti.
- Sıradaki hedef rezervasyon yönetimi (Hedef 5). Sözleşmeler ve Türkçe eğitim/sözlü sınav notları `docs/API.md`, `docs/SETUP.md` ve `docs/EDUCATION_STAGE_4.md` içinde.

## Hedef 5–8 · Tamamlandı

- **Hedef 5 (Rezervasyon yönetimi):** `/api/v1/reservations` altında müsaitlik (`sp_musait_odalar`), sezon fiyatlı tutar hesabı (`fn_oda_tutari`), rezervasyon oluşturma/listeleme/güncelleme ve iptal uçları eklendi. İzole gerçek MySQL 8.4 üzerinde aynı oda ve çakışan tarihler için gönderilen paralel `Promise.all` isteklerinin `[201, 409 CONFLICT]` döndüğü doğrulandı.
- **Hedef 6 (Konaklama ve ödeme):** `/api/v1/stays` (rezervasyonlu ve kapıdan transaction’lı check-in, `EkHizmet` kataloğu, `KonaklamaHizmeti` ekleme, `sp_konaklama_tutari` özet, `sp_check_out` ile çıkış ve `Oda.durum = 'Temizlikte'`) ve `/api/v1/payments` uçları eklendi. Aynı odaya çift aktif check-in (`uq_konaklama_aktif_oda` → `409`) ve kapalı konaklamaya tekrar check-out (`sp_check_out` rollback → `409`) gerçek MySQL 8.4 üzerinde doğrulandı.
- **Hedef 7 (Panel, raporlar ve geçmiş):** `/api/v1/reports` altında `daily-movements` (`vw_gunluk_giris_cikis` + aktif walk-in/gecikmiş çıkışlar), `room-status` (`vw_oda_durumu`), `monthly` (`sp_aylik_rapor`, yalnızca `Yonetici`) ve `audit-logs` (`IslemLog`, yalnızca `Yonetici`) eklendi. `DESIGN.md` kurallarına uygun, sıfır harici bağımlılıklı ve CSP-güvenli düz HTML/CSS/JS resepsiyon & yönetici paneli (`public/index.html`, `public/styles.css`, `public/app.js`) `/panel/` adresinde yayımlandı.
- **Hedef 8 (Altyapı ve yayın hazırlığı):** `docker/mysql-init.sh` asgari yetkileri 8 iş tablosu + 1 function + 5 procedure `EXECUTE` olacak şekilde güncellendi (`Personel`, `Kullanici`, `EkHizmet`, `SezonFiyati`, `IslemLog` salt okunur; `EkHizmet` yazma reddi `ERROR 1142` ile doğrulandı). `src/config/env.js` ve `src/config/database.js` içine `DB_SSL`, `DB_SSL_CA`, `DB_CONNECTION_LIMIT` eklendi; `api/index.js`, `vercel.json` ve `docs/DEPLOYMENT.md` (Vercel + Ubuntu/Docker/Nginx HTTPS rehberi) oluşturuldu.
- **Bütünleşik doğrulama:** `npm test` **106/106** (8 test dosyası), ana Docker API Newman **13/13 istek ve 29/29 kontrol**, `/panel/` (`200 text/html`), izole temiz kurulum MySQL 8.4 E2E senaryolarının tamamı geçti; geçici test ortamı temizlendi. Eğitim ve sözlü sınav notları `docs/EDUCATION_STAGE_5_8.md` içine eklendi.

## 5 Aralık 2026 · Güvenlik incelemesi

- AntiGravity değişiklikleri ödeme, rezervasyon, oda/misafir, panel ve üretim ayarları açısından incelendi. Bulgular `security_best_practices_report.md` içinde önceliklendirildi ve alt ajan sonuçları devir kaydına işlendi.
- Bu incelemede `npm test` 106/106 geçti. `npm audit --omit=dev` bilinen bağımlılık uyarısı bildirmedi. Kaynak incelemesinde bulunan üretim koşulları ve yarış senaryoları için ayrı doğrulama bekliyor.
