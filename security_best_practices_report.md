# AntiGravity değişiklikleri — güvenlik ve veri bütünlüğü incelemesi

**Tarih:** 5 Aralık 2026. İnceleme Hedef 4–8 kapsamındaki yerel API, panel ve yayın paketine odaklandı. Çalışma dizinindeki uygulama dosyaları Git takibinde olmadığı için kapsamı önceki proje kayıtlarından ve güncel dosyalardan belirledim.

**Özet:** Öncelik, ödemelerin ve rezervasyon durumlarının doğru hesapla ilişkilendirilmesi, eşzamanlı checkout işlemlerinin tutarlılığı ve uzak MySQL bağlantısının doğrulanması. API rotalarında sunucu tarafı rol denetimi ve incelenen sorgularda parametre bağlama mevcut. 106 otomatik test geçti. npm bağımlılık taraması sıfır bilinen güvenlik uyarısı bildirdi. Bulgular kaynak üzerinden doğrulandı. Yarış koşulları ve üretim yapılandırması canlı ortamda yeniden sınanmadı.

## Yüksek öncelik

### 01 · Ödeme yanlış rezervasyona ve konaklamaya bağlanabiliyor

`src/controllers/stayController.js:306–326` iki kimliği birlikte kabul ediyor. `src/models/stayModel.js:472–494` doğrudan yazıyor. `sql/01_sema.sql:169–170` yabancı anahtarları iki kaydın ayrı ayrı varlığını kontrol ediyor. Hesap eşleşmesi kurulmadığı için tahsilat yanlış konaklama bakiyesini düşürebilir ve iki hesapta görünebilir.

**Düzeltme** — Konaklamaya ait rezervasyonu sunucu belirlesin. İstemci iki kimlik gönderirse aynı transaction içinde eşleşmeyi zorunlu tut.

### 02 · Checkout sürerken ödeme veya hizmet eklenebiliyor

`src/services/stayService.js:129–155` açık konaklamayı ayrı bir okumayla kontrol ediyor. Hizmet ve ödeme yazma yolları `src/models/stayModel.js:397–402` ve `:472–494` aynı satırı kilitleyip konaklama durumunu yeniden doğrulamıyor. Checkout prosedürü ise konaklamayı kilitleyerek mevcut ödemeleri ve hizmetleri hesaplıyor. İşlemler çakışırsa tahsil edilmemiş hizmet veya kapanmış hesaba sonradan ödeme kalabilir. `sql/07_prosedurler_viewlar.sql:214–261`.

**Düzeltme** — İlgili yazma yolları ortak sırada konaklama ve varsa rezervasyon satırlarını kilitlesin. Durumu, bağlantıları ve bakiyeyi ilgili transaction içinde doğrula. Kapalı hesaba işlem yapılması gerekiyorsa ayrı bir düzeltme akışı tanımla.

### 03 · Checkout tamamlandıktan sonra oda ikinci kez güncelleniyor

`src/models/stayModel.js:407–421` önce kendi transaction’ını tamamlayan `sp_check_out` prosedürünü çağırıyor, sonra odayı yeniden `Temizlikte` yapıyor. `sql/03_triggerlar.sql:89–100` aynı geçişi ilk transaction içinde uyguluyor. İkinci sorgu hata verirse kayıt ve tahsilat gerçekleşmiş olsa bile API hata dönebilir. Araya yeni check-in girerse dolu odanın durumu ezilebilir.

**Düzeltme** — Prosedürden sonraki ikinci oda güncellemesini kaldır. Oda durumunun checkout ile aynı transaction’da değiştiğini ve başarılı çıkışın tek sonuç ürettiğini test et.

### 04 · Rezervasyonun durum geçişleri denetlenmiyor

`src/controllers/reservationController.js:254–255` genel düzenleme uç noktasında `GirisYapildi` ve `Tamamlandi` dahil tüm durumları kabul ediyor. `src/services/reservationService.js:124–172` geçiş kuralı uygulamıyor. Çıkış yapılmadan rezervasyon tamamlanmış sayılabilir ve tarih çakışması hesabından çıkabilir. `sql/06_tetikleyiciler.sql:59–79`.

**Düzeltme** — Giriş ve tamamlama durumlarını ilgili konaklama işlemlerine bağla. Genel PATCH ve iptal için izinli geçişleri ve aktif konaklama koşullarını transaction içinde denetle.

### 05 · Uzak MySQL bağlantısında hedef sunucunun kimliği zorunlu değil

`src/config/env.js:27–52` TLS’yi ortam değişkeniyle kapatmaya izin veriyor. TLS açıkken `:38` sertifika zinciri doğrulaması istiyor. Kilitlenen `mysql2` 3.26.0 sürümünde sunucu adı kontrolü için ayrıca `verifyIdentity` gerekiyor. Uygulama bu seçeneği vermiyor. Uzak ağda yanlış sunucuya bağlanma riski, ağ yönlendirmesinin ele geçirilebilmesi ve istemcinin güveneceği bir sertifika bulunması gibi koşullara bağlı. [MySQL TLS ve sunucu kimliği doğrulaması](https://dev.mysql.com/doc/refman/8.4/en/using-encrypted-connections.html)

**Düzeltme** — Üretimde uzak MySQL için doğrulanmış TLS’yi zorunlu tut ve mysql2’de `verifyIdentity: true` etkinleştir. Beklenen sunucu adı ve eşleşmeyen sertifika durumunu ayrı ayrı doğrula.

## Orta öncelik

### 06 · Rezervasyon yazma akışı müsaitlik ve oda kapasitesini denetlemiyor

`src/services/reservationService.js:80–113` ve `:124–167` oda türünü ve fiyatı okuyor. Müsaitlik sorgusunun arızalı, tadilattaki ve açık konaklamalı odalar için uyguladığı filtreleri yazma akışına taşımıyor. Toplam kişi sayısı da oda kapasitesiyle karşılaştırılmıyor. Mevcut trigger aynı odadaki aktif rezervasyon çakışmasını koruyor. `sql/07_prosedurler_viewlar.sql:67–89`, `sql/06_tetikleyiciler.sql:28–37`.

**Düzeltme** — Oda ve rezervasyon satırlarının kilit sırasını belirle. Oda durumu, kapasite ve fiili doluluğu yazma transaction’ında yeniden denetle. Paralel düzenlemelerde fiyat ve tarihlerin tek işlemde hesaplanmasını sağla.

### 07 · Oda durumu aktif konaklamadan bağımsız değiştirilebiliyor

`src/routes/roomRoutes.js:14` iki çalışan rolüne durum düzenleme yetkisi veriyor. `src/models/roomModel.js:119–125` aktif konaklamayı kontrol etmeden güncelliyor. Panel aktif konaklaması olan odayı boş gösterebilir. Aktif konaklama benzersizlik kısıtı ikinci açık konaklama karşısında ayrı koruma sağlar.

**Düzeltme** — İzinli oda durumu geçişlerini tanımla ve oda satırı kilitliyken aktif konaklamayla uyumunu denetle.

### 08 · Ön ödeme ve fiyat iki farklı hesap kaynağına dayanıyor

`src/controllers/reservationController.js:204–205` ve `:250–251` bağımsız ön ödeme alanı kabul ediyor. Checkout `Odeme` satırlarını topluyor. Ayrıca kapanış hesabı kayıtlı rezervasyon toplamı yerine odanın güncel tipi ve tarifesinden tekrar hesaplanıyor. Tarife veya tip değişince tutar değişebilir. `sql/07_prosedurler_viewlar.sql:105–121`, `:227–243`.

**Düzeltme** — Ödeme defterini ön ödemenin tek kaynağı yap. Fiyatın hangi anda sabitlendiğini belirle. Kalıcı fiyat geçmişi için şema değişikliği gerekiyorsa kullanıcı onayı al.

### 09 · Üretim giriş sınırı proxy ve serverless ayarına bağlı

`src/routes/authRoutes.js:9–19` süreç belleğinde sayaç tutuyor. `api/index.js:5–11` uygulamayı yalnızca kendi Vercel örneğinde önbelleğe alıyor. Sayaç örnekler arasında paylaşılmıyor. Nginx rehberi proxy kullanıyor, Express ise varsayılan proxy güven ayarında. Bu topolojide istemciler aynı giriş sınırını paylaşabilir. `src/app.js:44–52`, `docs/DEPLOYMENT.md:175–181`. [Express proxy ayarları](https://expressjs.com/en/guide/behind-proxies/) · [Vercel hız sınırı](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)

**Düzeltme** — Vercel’de giriş sınırını ortak sayaç veya uç katmanı kuralıyla uygula. Nginx’te yalnızca doğrulanmış proxy zincirine güven ve farklı istemcilerin ayrı sayaçları olduğunu sınayarak doğrula.

### 10 · Panel çıkışında önceki oturumun verisi kalıyor

`public/app.js:1277–1300` paneli gizliyor ve tokenı siliyor. Misafir verileri, rapor satırları ve işlem geçmişi DOM veya bellekten temizlenmiyor. `:249–277` eski oturumun devam eden yanıtını ayırt etmiyor. Paylaşılan resepsiyon bilgisayarında önceki yöneticinin verisi aynı sayfada kalabilir.

**Düzeltme** — Çıkışta hassas DOM, form ve önbellekleri temizle. Bekleyen istekleri iptal et ve eski oturuma ait yanıtların paneli güncellemesini engelle.

### 11 · Hassas bilgiler geniş listelerde dönüyor

`src/routes/guestRoutes.js:10–11` her iki çalışan rolüne liste ve ayrıntı erişimi veriyor. `src/models/guestModel.js:1–15` tam kimlik, pasaport, doğum tarihi ve kara liste gerekçesini listede de seçiyor. `src/app.js:51` önbelleği engelleyen middleware’i yalnızca kimlik uçlarına bağlıyor.

**Düzeltme** — Liste yanıtında iş için gereken alanlarla yetin. Kimlik alanlarını yalnızca gereken ayrıntı akışında göster. Hassas misafir, ödeme ve audit yanıtlarında `Cache-Control: no-store` uygula.

### 12 · Vercel statik paneli için güvenlik başlıkları tanımlı değil

`vercel.json:5–7` paneli doğrudan statik dosyalara yönlendiriyor. `src/app.js:50–53` içindeki Helmet, Express’in işlediği yanıtları koruyor. Proje yapılandırmasında Vercel statik yanıtları için CSP ve çerçeveleme politikası yer almıyor. Harici dağıtım ayarı bu incelemede görülmedi.

**Düzeltme** — Statik sayfaları kapsayan CSP ve `frame-ancestors` başlıklarını Vercel’de tanımla ve gerçek panel yanıtında doğrula.

### 13 · Denetim kaydı işlemi yapan kullanıcıyı her zaman göstermiyor

`src/models/stayModel.js:352–363` ve `:397–402` giriş veya ek hizmeti yazarken personel kimliğini kaydetmiyor. `sql/06_tetikleyiciler.sql:207–210` rezervasyon değişikliği için aktör alanını doldurmuyor. Hatalı fiyat veya durum kaydını geriye dönük olarak bir kullanıcıya bağlamak zorlaşıyor.

**Düzeltme** — Personel kimliğini doğrulanmış kullanıcı kaydından çöz ve mevcut alanlara yaz. Audit trigger’ında değişiklik gerekiyorsa bunu ayrı onaya sun.

## Diğer doğrulama bulguları

- `src/controllers/stayController.js:317–325` tutarı yuvarlamadan önce pozitiflik denetliyor. Kuruş altı pozitif değer sıfıra yuvarlanabilir. Kuruş hassasiyetini ve `DECIMAL(10,2)` üst sınırını yazmadan önce doğrula. Aynı akışta kabul edilen ödeme durumlarını `sql/01_sema.sql:166` ile eşleştir.
- `src/models/roomTypeModel.js:109` oda türünü fiziksel olarak siliyor. `sql/01_sema.sql:73` ilişkili sezon fiyatlarını da siler. Gerçek veride silme akışı bağlı sezon fiyatı varsa reddetmeli veya ürün kararıyla arşivlemeye geçmeli.
- İncelenen panelde API verileri `textContent` ile gösteriliyor. Bir HTML enjeksiyon akışı saptanmadı. JWT tarayıcının `sessionStorage` alanında ve sayfa JavaScript’i tarafından okunabilir. CSP ve oturum temizliği bu nedenle önem taşıyor.
- Özellikle checkout ile eşzamanlı ödeme ve hizmet, yanlış ödeme ilişkisi ve yetkisiz durum geçişleri için gerçek MySQL regresyon testleri eklenmeli. Geçen mevcut testler bu varsayımların tamamını sınamıyor.
