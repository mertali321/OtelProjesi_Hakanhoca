# Otel Yönetim Sistemi öğrenme ve anlatma rehberi

Bu rehberin amacı projeyi kendi cümlelerinle açıklayabilmen ve veritabanı dersinde çalışan bir akışı gösterebilmendir. Önce tablolardan başlayıp tek bir rezervasyon isteğinin tarayıcıdan MySQL’e gidişini öğren. Ardından aynı mantığı diğer ekranlara uygula.

İlk çalışmada üç şeyi yap. ER diyagramında **misafir, oda ve rezervasyonun** bağlantısını bul. Web ekranında bir talep gönderip personel panelinde onayla. Ardından aşağıdaki tablodan `submitRequest` fonksiyonunu bulup hangi tabloya ne yazdığını açıkla.

Başlangıç sorgusu olarak, yerel demo veritabanında bir misafirin rezervasyon ve oda bilgilerini birlikte oku. Örnek misafir numarasını demo verindeki kimlikle değiştir.

```sql
SET @misafir_id = 1;

SELECT r.rezervasyon_kodu, o.oda_numarasi, r.giris_tarihi, r.durum
FROM Rezervasyon AS r
LEFT JOIN Oda AS o ON o.oda_id = r.oda_id
WHERE r.misafir_id = @misafir_id;
```

Bu sorgudaki `WHERE` misafiri seçer. `LEFT JOIN` oda numarasını ekler ve henüz oda atanmamış eski rezervasyonları da listede tutar. Backend aynı türdeki filtrelerde kullanıcı değerini mysql2’ye ayrı bir parametre olarak verir.

## Öğrenme sırası

Öğrenmeni ilgili kodun girdisini, yaptığı işi ve çıktısını açıklayarak kontrol et. İlk turda MySQL ve rezervasyonun istek akışına odaklan.

| Sıra | Konu | Yapacağın çalışma | Anlayabildiğini gösteren küçük görev |
|---|---|---|---|
| 1 | MySQL ve ilişkiler | `SELECT`, `WHERE`, `JOIN`, `INSERT`, `UPDATE`, PK, FK, UNIQUE, tarih karşılaştırmaları | Bir misafirin rezervasyonlarını oda numarasıyla birlikte listeleyen sorguyu açıkla. |
| 2 | Veritabanı iş kuralları | Transaction, commit, rollback, satır kilidi, trigger, procedure, function, view, index | Aynı oda için iki eşzamanlı isteğin neden birlikte başarılı olamayacağını anlat. |
| 3 | JavaScript ve Node.js | Nesne, dizi, fonksiyon, modül, `async/await`, `try/catch`, npm | Bir model fonksiyonunda sorgu sonucunun neden `await` ile beklendiğini açıkla. |
| 4 | Express ve REST API | Route, middleware, request, response, JSON, HTTP metotları ve durum kodları | Bir GET ve bir POST isteğini katmanları izleyerek anlat. |
| 5 | HTML, CSS ve tarayıcı JavaScript’i | Form, DOM, olay dinleyici, `fetch`, JSON, yükleniyor ve hata durumu | Formdaki tarihin API isteğine nasıl dönüştüğünü göster. |
| 6 | Giriş ve sunum provası | JWT’nin temel amacı, rol kontrolü, parola doğrulama, iki oturumla demo | Müşterinin neden personel işlemini yapamadığını ve başarısız isteğin cevabını açıkla. |

Önce SQL sorularına rahat cevap ver. Bütün JavaScript dilini veya her bağımlılığın iç yapısını öğrenmek sunuma başlamak için gerekli değildir. Projedeki bir akışı anlayıp onu kod üzerinde takip edebilmek önceliklidir.

## Depoyu hangi sırayla okumalıyım?

1. `README.md`, `PROJECT_PLAN.md` ve `PROJECT_HANDOFF.md` ile uygulamanın amacı, kapsamı ve devam eden işini öğren.
2. `er_diyagram.png` ile `sql/01_sema.sql` dosyasını birlikte aç. `Misafir → Rezervasyon → Konaklama → Odeme` ilişkisini kendi çiziminle göster. Oda ve oda tipi ayrımını anlat.
3. `sql/02_baglantilar.sql`–`sql/08_ornek_veri.sql` dosyalarını numara sırasıyla oku. Sonraki dosyalar önceki tanımları değiştirebildiğinden son şemayı yalnız ilk dosyadan çıkarma. Çevrimiçi rezervasyon ekini `sql/09_online_booking.sql` içinde incele.
4. `src/server.js`, `src/app.js` ve `src/config/database.js` dosyalarında sunucunun başlatılmasını, rotaların bağlanmasını ve mysql2 bağlantı havuzunu izle.
5. Basit örnek olarak `roomRoutes.js → roomController.js → roomService.js → roomModel.js` zincirini oku. Dosyalar sırasıyla `src/routes`, `src/controllers`, `src/services`, `src/models` altındadır.
6. Rezervasyonda aynı katmanları takip et. Ardından `src/models/roomInventory.js`, `bookingModel.js` ve `sql/06_tetikleyiciler.sql` ile müsaitlik ve kilitleme kurallarını bağla. Yeni booking rotasında doğrulama servis katmanındadır ve ayrı controller dosyası bulunmaz.
7. `public/booking/index.html`, `public/booking/booking.js` ve personel paneli için `public/index.html`, `public/app.js` dosyalarında formdan API’ye giden kodu bul.
8. İlgili `tests` dosyasını ve `docs/API.md` belgesini oku. Testin sahte bağımlılık mı, gerçek MySQL mi kullandığını kontrol et. Test sayısını ezberlemek yerine hangi davranışın sınandığını açıkla.

Her okumada tek bir soruyu cevapla. Örneğin “Bu formdaki `roomId` nereden geliyor, kim doğruluyor ve hangi SQL sütununa yazılıyor?” Cevabı bulduğunda aynı yöntemi diğer alanlara uygula.

## Bir talebi kodda takip et

| Adım | Bakılacak dosya ve iş |
| --- | --- |
| Odayı ayır ve talebi gönder | [booking.js](../public/booking/booking.js) içinde `hold-button` ve `submit-request-button` olayları API’yi çağırır. |
| Talebi doğrula | [bookingRoutes.js](../src/routes/bookingRoutes.js) müşteri oturumunu denetler. [bookingService.js](../src/services/bookingService.js) ayırma kimliğini doğrular. |
| Talebi kaydet | [bookingModel.js](../src/models/bookingModel.js) içindeki `submitRequest`, tutma süresini ve oda uygunluğunu denetler. `Rezervasyon` tablosuna `Beklemede` yazar ve ayırma kaydını ona bağlar. |
| Personel kararını uygula | [reservationModel.js](../src/models/reservationModel.js) içindeki `approve`, aynı transaction’da durumu günceller ve `Odeme` kaydını ekler. |

## İki rezervasyon akışını anlatma

**Genel Bakış → Bugünkü Girişler.** Panel, `GET /api/v1/reports/today-arrivals` ile rezervasyona bağlı `Misafir` kaydındaki adı, odasını ve rezervasyon kodunu getirir. Planlanan giriş, rezervasyondaki `DATE` değeridir. Check-in düğmesi mevcut konaklama API’sine rezervasyon kimliğini gönderir. Ardından panel listeyi yeniden okuyup yeni konaklamadaki `fiili_giris_zamani` değerini gösterir. Planlı tarihin neden tek başına bir saat bilgisi veremediğini kendi cümlelerinle açıkla.

**Müşteri akışı.** Müşteri tarih ve kişi sayısını seçer, uygun odayı görür, hesabıyla giriş yapar ve hizmetlerini seçer. Talep adımına geçerken oda beş dakika tutulur. Müşteri seçimini gönderince `Beklemede` talep oluşur. Personel onaylarsa durum `Onaylandi` olur ve demo ödeme kaydı yazılır. Personel iptal ederse oda aynı tarihler için tekrar müsait olur.

**Personelin sıfırdan oluşturması.** Resepsiyon `/panel/` üzerinden giriş yapar, misafiri seçer veya oluşturur, tarih ve uygun odayı belirler, rezervasyonu kaydeder. Personel rezervasyon oluşturma isteği `POST /api/v1/reservations` rotasına gider. Müşterinin web ekranına girmesi bu akışın ön koşulu değildir. Sonrasında check-in, ek hizmet, ödeme ve check-out işlemlerini gösterirsin.

**Beş dakikalık süre.** Tutma kaydındaki `bitis_zamani` MySQL’de UTC olarak saklanır. Tarayıcı geri sayımı kullanıcıya gösterir. Sunucu her kritik işlemde süreyi denetler. MySQL satır kilidi kısa transaction boyunca tutulur. Beş dakikalık ayırma davranışını sona erme zamanı olan kayıt sağlar. Sayfanın kapanması süreyi uzatmaz. Süresi dolan kayıt müsaitlik sorgusuna engel olmaz.

Beş dakikalık süre, talebi göndermeden önceki geçici ayırma adımına aittir. `Beklemede` rezervasyon oluştuktan sonra çakışma denetimi bu rezervasyon kaydını da dikkate alır. Personel onayı için geçen süreyi geçici tutma süresiyle karıştırmadan anlat.

**Çakışma.** Aralıklar `[giriş, çıkış)` olarak değerlendirilir. 10–12 Aralık rezervasyonundan sonra 12 Aralık girişli rezervasyon yapılabilir. Çakışma koşulu `mevcut_giris < yeni_cikis AND mevcut_cikis > yeni_giris` olur. Müşteri tutmalarıyla personel rezervasyonlarının aynı envanter denetimini kullanmasını kod üzerinden göster.

## JWT, Docker ve Postman için gereken bilgi

JWT konusunda girişten sonra imzalı ve süreli bir token üretildiğini, tarayıcının bunu `Authorization` başlığında gönderdiğini bilmen yeterli bir başlangıçtır. Sunucu imzayı, süreyi ve hesabın yetkisini doğrular. JWT içeriği okunabilir olduğundan hassas bilgiyi içine koymazsın. Müşteri ve personel hesaplarının erişim alanları ayrı denetlenir. Projede parola doğrulaması PBKDF2 ile yapılır. Bu yöntemi `src/utils/password.js` ve müşteri auth servisindeki gerçek uygulamayla eşleştir.

Docker çalışma ortamını hazırlayan destek aracıdır. Uygulama ve MySQL container’larının görevini, Compose’un birlikte başlatmayı yönettiğini, volume’ün veriyi sakladığını ve MySQL’in uygulamayla özel ağ üzerinden konuştuğunu açıklayabilmelisin. Öğrenirken hazır çalışan ortamdan yararlanabilirsin. Kurulum ayrıntılarını SQL ve istek akışını öğrendikten sonra çalışabilirsin. Projede yapılandırılmış kurulum adımları `docs/SETUP.md` içindedir.

Postman API’yi arayüzden bağımsız denemeyi kolaylaştırır. Tarayıcının Network sekmesi de request ve response gösterir. Sunumda bir GET veya bir hatalı POST göstermek için bunlardan birini seçebilirsin. Postman kullanacaksan `postman` klasöründeki collection ve environment dosyalarını içe aktar. Token ve gerçek gizli değerler ekran kaydına girmesin.

## Kendi başına çalışma egzersizleri

Her egzersizi önce dosyaları açıkken, sonra kendi cümlelerinle anlat. Tamamlanınca bir sonraki egzersize geç.

1. ER diyagramında bir misafiri seç. Rezervasyonu, odası, konaklaması ve ödemesine giden ilişkileri parmağınla takip et. Her bağlantı için “bir mi, çok mu?” sorusunu cevapla.
2. Bir odanın rezervasyonlarını gösteren parametreli SELECT sorgusunu yaz. Sonra misafirin adını JOIN ile ekle. Her sütunun hangi tablodan geldiğini anlat.
3. Personel panelinde bir liste açıp tarayıcının Network sekmesinde GET isteğini bul. URL, HTTP metodu, durum kodu ve JSON gövdesini tanı.
4. Aynı isteğin route, controller, service ve model dosyalarını bul. Her katmanın görevini birer cümleyle yaz. Booking akışındaki servis doğrulamasını da incele.
5. Sahte veriyle müşteri talebi ve personel onayını takip et. Her adımda hangi tabloya ne yazıldığını kendi notunda sırala. Sonra personelin web müşterisi olmadan rezervasyon oluşturduğu akışı anlat.
6. İki oturumdan aynı odayı aynı tarihlerde seçmeyi dene. Sonucu kaydet ve oda kilidiyle çakışma sorgusunun görevlerini açıkla. Test ortamında yaptığın denemeyi mevcut veriye zarar vermeden yürüt.
7. Tutmayı oluşturduktan sonra sayfayı yenile. Bitiş zamanının korunmasını ve süre dolduğunda ne olduğunu kontrol et. Sunucunun hangi koşulla süreyi denetlediğini kodda bul.
8. Başarılı bir isteği, geçersiz veri isteğini ve yetkisiz isteği karşılaştır. Kullanıcıya dönen hata ile sunucudaki teknik hatanın görevlerini anlat.

Bir akışı gösterirken ekran sırası olarak ER diyagramı, müşteri talebi, personel onayı, personelin sıfırdan rezervasyon oluşturması ve ilgili SQL kodu sırasını kullanabilirsin.

## Sözlü sınav soruları ve kısa cevaplar

| Hoca sorarsa | Kendi cümlelerinle verebileceğin cevap |
|---|---|
| Neden OdaTipi ve Oda ayrı? | OdaTipi ortak kapasite ve fiyat gibi özellikleri taşır. Oda fiziksel oda numarası ve durumu gibi bilgileri taşır. Böylece aynı tür bilgisini her oda için tekrar yazmam. |
| Primary key ile foreign key farkı nedir? | Primary key kaydı benzersiz tanımlar. Foreign key başka tablodaki kayda bağlanır ve ilişki bütünlüğü sağlar. |
| Rezervasyon ile konaklama farkı nedir? | Rezervasyon gelecekteki planı, konaklama gerçekleşen giriş ve çıkışı kaydeder. İptal edilen rezervasyonun konaklaması oluşmayabilir. |
| İki kullanıcı aynı odayı aynı anda isterse? | Ortak oda satırı üzerinde kısa transaction kilidi kullanılır. Sıradaki işlem ilk işlem tamamlandıktan sonra çakışmayı tekrar görür. Tutma kaydı da süre boyunca envanter hesabına katılır. |
| Transaction neden gerekli? | Birbirine bağlı yazıların tamamı birlikte başarılı olmalı. Bir aşamada hata olursa rollback ile önceki yazılar geri alınır. Personel onayında durum değişikliği ve demo ödeme birlikte yazılır. |
| Beş dakika boyunca bağlantıyı kilitli mi tutuyorsun? | Kısa transaction bittikten sonra kilit bırakılır. Beş dakikalık süreyi tutma satırındaki bitiş zamanı temsil eder. |
| Talep gönderme düğmesine iki kez basılırsa? | Aynı tutma kimliğinin rezervasyon bağlantısı kontrol edilir. Tamamlanmış işlem için ilk rezervasyon döner. Bu davranış idempotent işlemdir. |
| Parametreli SQL ne işe yarar? | Sorgunun yapısı ile kullanıcı değerleri ayrı gönderilir. `?` alanları mysql2 tarafından değerlerle bağlanır. Kullanıcı girdisini sorgu metnine birleştirmem. |
| Trigger, procedure ve function farkı nedir? | Trigger tablo olayıyla otomatik çalışır. Procedure `CALL` ile çağrılan işlem grubudur. Function bir değer döndürür. Projede `fn_oda_tutari` fiyat hesaplar, `sp_check_out` çıkış işlemini yürütür. |
| Index neden eklenir? | Sorgunun filtre ve ilişki alanlarına erişimini hızlandırabilir. Yazma ve depolama maliyeti vardır. Yararını sorgu planıyla incelerim. |
| GET, POST, PATCH ve DELETE nerede kullanılır? | GET okur, POST yeni işlem veya kayıt oluşturur, PATCH kısmi değişiklik yapar, DELETE izin verilen kaydı veya tutmayı kaldırır. |
| 400, 401, 403, 409 ve 410 ne anlatır? | Sırasıyla hatalı girdi, geçersiz oturum, yetersiz yetki, mevcut durumla çakışma ve süresi dolmuş tutma gibi artık kullanılamayan kaynak durumlarını anlatır. |
| Müşteri talebi ile personel onayı neden ayrılıyor? | Müşteri talebi başlatır. Personel otelin operasyon kurallarına göre talebi değerlendirir. Bu ayrımın hangi durumda kayda geçtiğini tamamlanan API ve durum geçişleri üzerinden gösteririm. |
| Gerçek ödeme alıyor musun? | Demo tutarı ve yöntemi MySQL’e kaydediyorum. Banka ve ödeme sağlayıcısı bağlantısı bu ders uygulamasına eklenmedi. |
| Yapay zekâ kullandın mı? | “Evet, geliştirmede yardım aldım. Veritabanı ilişkilerini, istek akışını ve kritik kuralları öğrenerek kod üzerinde gösterebiliyorum. Test ettiğim ve devam eden işleri ayrıca kaydediyorum.” Ardından kendi yazabildiğin sorguyu ve izleyebildiğin bir HTTP isteğini göster. |

## Anladığını kontrol et

- Diyagrama bakmadan beş ana tabloyu ve ilişkilerini anlat.
- Tek rezervasyon isteğinin girdi, kontrol, SQL ve JSON sonucunu göster.
- Müşteri akışıyla personelin sıfırdan oluşturduğu akışı ayrı oturumlarda prova et.
- Aynı oda ve tarih için ikinci isteğin sonucunu kontrol et. Test verisinin hangi oturuma ait olduğunu bil.
- Beş dakikalık süreyi tarayıcı sayacından ve sunucu koşulundan ayrı ayrı açıkla.
- Son test raporunun tarihini ve hangi ortamda çalıştığını kontrol et. Canlı yayın, gerçek MySQL ve sahte bağımlılıklı testleri doğru adlandır.
- Açıklayamadığın satırları not alıp ilgili eğitim belgesinden çalış. Bir tamamlanmış akışı kod ve SQL üzerinde derinlemesine anlat.

