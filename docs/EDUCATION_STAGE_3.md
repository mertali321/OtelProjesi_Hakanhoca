# Üçüncü aşama eğitim notları

## 1. Hangi dosyalar oluşturuldu veya değiştirildi?

Kimlik doğrulama route, controller, service ve model dosyaları giriş ve kullanıcı sorgularını taşır. Kimlik doğrulama ve rol middleware'leri korumalı endpoint'leri denetler. Yapılandırma `JWT_SECRET` değerini doğrular. İlgili testler login, JWT ve yetki senaryolarını kapsar. Kesin dosya listesi ve çalıştırılmış test sonuçları `PROGRESS.md` dosyasında bulunur.

Postman collection'a `Kimlik doğrulama` klasörü, environment'a boş ve devre dışı kimlik bilgileri eklendi. `docs/API.md`, `docs/SETUP.md` ve bu belge yeni istekleri, kurulum ayarını ve çalışma mantığını açıklar.

## 2. Bu dosyalar ne işe yarar?

Route `/login`, `/me` ve `/admin` adreslerini ilgili akışa bağlar. Controller HTTP girdisini alır ve JSON yanıtı üretir. Service giriş kurallarını uygular. Model kullanıcıyı parametreli SQL ile getirir. JWT middleware gelen tokenı doğrular. Rol middleware yönetici erişimini denetler. Rate limit middleware aynı IP'den kısa sürede gelen çok sayıda login isteğini sınırlar.

## 3. Neden bu yöntem kullanıldı?

JWT korumalı isteklerde kimliği taşır. Node.js'in `crypto` modülündeki PBKDF2-SHA256, gönderilen paroladan salt ve iterasyon sayısıyla özet türetir. `timingSafeEqual` bu sonucu kayıtlı özetle karşılaştırır. Hazır hesaplarda varsayılan iterasyon sayısı 600.000 olur. Doğrudan mysql2 sorguları SQL'in derste açıklanmasını sağlar. MVC katmanları HTTP ayrıntılarını, giriş kurallarını ve veri erişimini farklı sorumluluklarda tutar.

## 4. Kodun çalışma mantığı nedir?

Login girdisi doğrulanır, kullanıcı bulunur, aktiflik ve rol kuralları kontrol edilir, PBKDF2-SHA256 ile parola karşılaştırılır. Başarılı girişte 900 saniyelik JWT ve güvenli kullanıcı bilgisi döner. İstemci sonraki istekte Bearer başlığıyla token gönderir. İmza ve süre doğrulandıktan sonra korumalı işlem devam eder. Yönetici endpoint'i ayrıca yönetici rolünü gerektirir.

JWT imzalama anahtarı en az 32 UTF-8 bayt olmalıdır. JWT şifrelenmiş bir parola kasası değildir. Token içeriğine parola veya hash eklenmez. Tokenı alan kişi geçerlilik süresi içinde onu kullanabileceği için token gizli tutulur.

## 5. HTTP isteği hangi katmanlardan geçer?

```mermaid
flowchart LR
    A[POST login] --> B[Rate limit ve girdi doğrulama]
    B --> C[Route ve controller]
    C --> D[Service]
    D --> E[Model ve mysql2]
    E --> F[MySQL kullanıcı sorgusu]
    D --> G[PBKDF2-SHA256 karşılaştırması]
    G --> H[JWT ve güvenli JSON yanıtı]
```

Korumalı GET isteği route'a ulaşırken JWT middleware'inden geçer. `/admin` için rol kontrolü de uygulanır. Hatalar merkezi hata yanıtıyla HTTP durum koduna dönüştürülür.

## 6. MySQL iletişimi nasıl gerçekleşir?

Model kullanıcı adı veya kimliğini SQL parametresi olarak gönderir. Havuz bağlantıyı tekrar kullanır. Uygulama hesabı SELECT yetkisiyle kullanıcı bilgisini okur. Bu aşamada login sırasında `son_giris_tarihi` veya audit tablosuna kayıt yazılmaz. JWT üretimi Node.js sürecinde gerçekleşir.

## 7. Güvenlik önlemleri nasıl çalışır?

- PBKDF2-SHA256 hash karşılaştırması düz parola saklamaya ihtiyaç duymadan doğrulama yapar.
- JWT imza kontrolü tokenın değiştirilmesini, süre kontrolü süresi bitmiş tokenın kullanımını engeller.
- Yönetici rolü gerektiren endpoint resepsiyonistin isteğinde 403 döndürür.
- Parametreli sorgular kullanıcı değerlerini SQL komut metninden ayırır.
- Login IP başına 15 dakikada 10 istekle sınırlandırılır.
- Merkezi hata yanıtları parola hash'ini ve gizli anahtarı içermez.
- `.env` yerel anahtarı taşır. Paylaşılan örnek ve Postman dosyaları boş kimlik bilgileriyle tutulur.

## 8. Postman ile nasıl test edebilirim?

Sağlık klasörünü mevcut ortamda çalıştırın. Kimlik doğrulama klasörünün ilk üç isteği, eksik girişte 400 ve tokensız korumalı isteklerde 401 bekler. Hazır hesap için yerel `username` ve `password` değerlerini doldurup etkinleştirin. Login isteğini çalıştırın. Dönen tokenı elle yerel `accessToken` alanına koyarak `/me` isteğini gönderin. Yönetici tokenını `managerAccessToken` alanında kullanarak `/admin` isteğini gönderin.

Hazır hesap veya token değeri bulunmayan istekler atlanır. Collection betikleri tokenı kaydetmez. İstekleri tekrar tekrar çalıştırmak login limitine ulaşabilir. Gerçek hesapla denenmiş sonuçlar ve otomatik test sonuçları ilerleme dosyasında ayrı kaydedilir.

## 9 ve 10. Hocanın soruları ve cevap örnekleri

| Soru | Cevap |
|---|---|
| PBKDF2-SHA256 ile JWT hangi görevleri yapar? | PBKDF2-SHA256 girişte parolayı hash ile karşılaştırır. JWT sonraki isteklerde imzalı kimlik bilgisi taşır. |
| Hash'i çözerek parolayı buluyor muyuz? | PBKDF2-SHA256 verilen salt ve iterasyon sayısıyla yeniden türetme yapar. timingSafeEqual sonucu kayıtlı özetle karşılaştırır. Giriş kodu parolayı hash'ten geri üretmez. |
| Token neden 900 saniye geçerli? | Kısa geçerlilik süresi tokenın kullanılabileceği zamanı sınırlar. Süre dolunca tekrar giriş gerekir. |
| Tokenın içeriği değişirse ne olur? | İmza doğrulaması başarısız olur ve istek 401 alır. |
| 401 ile 403 farkı nedir? | 401 kimliğin doğrulanamadığını, 403 doğrulanmış kullanıcının gerekli yetkiye sahip olmadığını belirtir. |
| Rolü istemciden alırsak ne olur? | Kullanıcı kendi isteğini değiştirebilir. Yetki kararı sunucunun doğruladığı kullanıcı bilgisine dayanmalıdır. |
| JWT_SECRET neden ortam değişkeninde? | İmza anahtarının kaynak koduna ve Git geçmişine girmesini engellemek için. |
| Rate limit neyi sınırlar? | Aynı IP'nin 15 dakika içinde gönderebildiği login isteği sayısını 10 ile sınırlar. |
| Login sırasında veritabanında ne değişiyor? | Bu aşamada değişiklik yapılmıyor. Kullanıcı okunuyor ve Node.js içinde token oluşturuluyor. |
| Neden parolayı yanıt içinde göndermiyoruz? | İstemcinin ihtiyacı kullanıcı kimliği, kullanıcı adı ve rolüdür. Parola ve hash gizli tutulur. |
| Her test gerçek MySQL'e mi bağlanıyor? | Otomatik testler kontrollü veri erişimiyle HTTP ve hata senaryolarını doğrulayabilir. Gerçek MySQL ve hazır hesap denemeleri ayrıca kaydedilir. |

Bu açıklamalar üçüncü aşamanın tasarımını anlatır. Gerçekten çalıştırılan doğrulamalar ve sınırlamalar `PROGRESS.md` dosyasında belirtilir.
