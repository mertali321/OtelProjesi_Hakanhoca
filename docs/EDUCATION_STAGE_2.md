# İkinci aşama eğitim notları

## 1. Hangi dosyalar oluşturuldu?

Bu aşama Express başlangıcını, yapılandırmayı, MySQL bağlantı havuzunu, sağlık endpoint'lerini, merkezi hata yönetimini, Docker kurulumunu, otomatik testleri ve Postman dosyalarını kapsar. Dosyaların görevleri aşağıda gösterilir. Doğrulama sonuçları `PROGRESS.md` içinde yer alır.

| Dosyalar | Görev |
|---|---|
| `src/server.js`, `src/app.js` | Sunucu süreci ve Express uygulaması |
| `src/config/env.js`, `src/config/database.js` | Ortam değişkenleri ve mysql2 havuzu |
| `src/routes/healthRoutes.js`, `src/controllers/healthController.js` | Sağlık URL'leri ve HTTP yanıtları |
| `src/services/healthService.js`, `src/models/healthModel.js` | Sağlık işleminin mantığı ve SQL sorguları |
| `src/middlewares/errorHandler.js` | Ortak 404 ve hata yanıtları |
| `tests/health.test.js` | Otomatik HTTP testleri |
| `Dockerfile`, `compose.yaml`, `docker/` | Container kurulumu ve MySQL başlangıcı |
| `.env.example`, `.gitignore`, `.dockerignore` | Ayar örneği ve dosya dışlama kuralları |
| `package.json`, `package-lock.json` | Komutlar ve bağımlılık sürümleri |
| `postman/` | İçe aktarılabilir istekler ve yerel ortam |
| `README.md`, `docs/`, `AGENTS.md`, `PROJECT_PLAN.md`, `PROGRESS.md` | Kurulum, eğitim ve ilerleme kayıtları |

## 2. Dosyalar ne işe yarar?

`routes` URL ile controller arasındaki eşlemeyi yapar. `controllers` HTTP isteğini alıp yanıt oluşturur. `services` işlemin mantığını yürütür. `models` SQL erişimini taşır. `middlewares` ortak istek ve hata davranışlarını uygular. `config` ortam ayarlarını ve bağlantıyı hazırlar. `tests` otomatik kontrolleri içerir. `utils` hedef mimaride ortak yardımcı ihtiyaçları ortaya çıktıkça eklenecektir.

Dockerfile uygulama imajını, `compose.yaml` uygulama ve veritabanı servislerini tanımlar. `.env.example` gerekli değişkenlerin örneğidir. `.env` yerel gerçek değerleri içerir ve Git takibine alınmaz.

## 3. Neden bu yöntem seçildi?

Katmanlar HTTP, iş kuralı ve SQL sorumluluklarını ayrı dosyalarda anlamayı sağlar. Express istek yönlendirmesini, mysql2 doğrudan SQL erişimini sağlar. ORM kullanılmadan sorguları derste göstermek mümkün olur. Bağlantı havuzu her istek için yeni MySQL bağlantısı açmanın maliyetini azaltır.

## 4. Kod hangi sırada çalışır?

Başlangıçta ortam değişkenleri okunur ve yapılandırma doğrulanır. Express uygulaması middleware ve route'ları yükler. Sunucu seçilen host ve portta dinlemeye başlar. Liveness HTTP uygulamasının yanıt verdiğini gösterir. Readiness MySQL'e erişimi dener, başarılıysa 200, erişim kurulamazsa 503 döndürür.

## 5. HTTP isteği hangi katmanlardan geçer?

```mermaid
flowchart LR
    A[Postman veya tarayıcı] --> B[Express middleware]
    B --> C[Route]
    C --> D[Controller]
    D --> E[Service]
    E --> F[Model ve mysql2]
    F --> G[MySQL]
    D --> H[JSON HTTP yanıtı]
    E --> I[Merkezi hata middleware]
    I --> H
```

Her endpoint gerektirdiği katmanları kullanır. Liveness veritabanı sorgusu gerektirmez. Readiness MySQL erişimine kadar ilerler.

## 6. MySQL iletişimi nasıl olur?

Uygulama yapılandırılmış havuzdan bağlantı kullanır ve sorguyu MySQL sunucusuna gönderir. Sonuç promise tamamlanınca işlenir. Sonraki CRUD işlemlerinde kullanıcı değerleri SQL metnine birleştirilmeden parametre olarak aktarılacaktır.

Transaction gerektiren işlemlerde aynı bağlantı alınır, bütün sorgular bu bağlantıda çalışır, başarıda commit ve hatada rollback yapılır. Bağlantı sonunda havuza döner. `sp_check_out` kendi transaction'ını yönettiği için bu procedure'ün Node entegrasyonu ayrıca buna uygun tasarlanmalıdır.

## 7. Güvenlik önlemleri nasıl çalışır?

Ortam değişkenleri gizli bilgileri kaynak kodundan ayırır. `.gitignore` yerel `.env` dosyasının takibini engeller. Merkezi hata yanıtı kullanıcıya veritabanı parolasını veya teknik hata ayrıntılarını taşımaz. Helmet güvenlik başlıklarını ayarlar, Express sürümünü bildiren başlık kapatılır. JSON istek gövdesi 16 KiB ile sınırlandırılır. Docker ağı MySQL erişimini servisler arasında tutar.

JWT, rol bazlı yetkilendirme ve giriş rate limit'i kimlik doğrulama hedefinde ele alınacak. Parola doğrulamasında mevcut PBKDF2 hash biçiminin Node.js `crypto` modülüyle uyumu sınanacak.

## 8. Postman ile nasıl test ederim?

Collection ve environment dosyalarını içe aktarın. `baseUrl` değişkenini yerel adrese ayarlayın. GET isteklerini çalıştırıp status code, header ve JSON gövdesini inceleyin. Readiness için çalışan MySQL ile 200 beklenir. Kontrollü bağlantı hatası testinde 503 beklenir. Otomatik testler bu hata yolunu veritabanını kapatmadan sınayabilir.

## 9 ve 10. Hocanın soruları ve cevap örnekleri

| Soru | Cevap |
|---|---|
| Node.js ne yapıyor? | JavaScript kodunu sunucuda çalıştırıyor. HTTP sunucumuz ve MySQL istemcimiz bu süreçte çalışıyor. |
| Express'in görevi nedir? | HTTP isteklerini middleware ve route'lar üzerinden ilgili controller'a yönlendiriyor. |
| Controller ile service neden ayrı? | Controller HTTP isteği ve yanıtıyla ilgileniyor. Service işlemin kurallarını yürütüyor. |
| Model nedir? | Veritabanına gönderilen sorguların ve veri erişiminin bulunduğu katmandır. |
| Liveness ile readiness farkı nedir? | Liveness uygulamanın HTTP yanıtı verebildiğini, readiness bu aşamada MySQL erişimini de kontrol ediyor. |
| 200, 404 ve 503 ne anlatır? | 200 başarılı isteği, 404 bulunamayan yolu veya kaynağı, 503 geçici olarak hizmet verememeyi anlatır. |
| JSON ne işe yarar? | İstemci ve sunucunun yapılandırılmış veri alışverişi yapmasını sağlar. |
| Neden mysql2 ve havuz kullanıyoruz? | Doğrudan SQL çalıştırmak ve bağlantıları tekrar kullanmak için. |
| Parametreli sorgu SQL injection'ı nasıl engeller? | Kullanıcı değerleri SQL komutunun parçası yapılmadan ayrı veri olarak aktarılır. Dinamik tablo veya sıralama adları için ayrıca izinli değer listesi gerekir. |
| Transaction neden aynı bağlantıda olmalı? | MySQL transaction durumunu bağlantı üzerinde tutar. Başka bağlantıya geçmek aynı transaction'a katılmaz. |
| Docker volume neden var? | Container yeniden oluşturulduğunda MySQL veri dosyalarının kalıcı kalmasını sağlar. |
| Compose içinde DB_HOST neden db? | Compose ağı servis adını veritabanı container'ının adresine çözer. |
| .env.example ile .env farkı nedir? | Örnek dosya beklenen ayarları gösterir. Yerel dosya gerçek parolaları taşır ve Git'e alınmaz. |
| Mock test neyi kanıtlıyor? | Belirlenen girdide uygulamanın HTTP ve hata akışını doğrular. Gerçek MySQL kurulumu ayrıca test edilir. |

Bir aşamanın çalıştığı iddiası, o aşama için kaydedilmiş test sonucu ile değerlendirilir. Sonraki aşamaya geçişte tamamlanan dosyalar, yöntem, istek akışı, güvenlik ve test sonucu bu on maddelik düzende güncellenir.
