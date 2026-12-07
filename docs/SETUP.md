# Kurulum ve çalışma ortamı

## Docker Compose ile yerel geliştirme

Node.js uygulaması `app`, MySQL ise `db` servisinde çalışır. Uygulama MySQL'e Compose ağı içindeki `db` adıyla bağlanır. Kalıcı MySQL verileri `otel_mysql_data` volume'ünde tutulur. Compose volume adına proje öneki ekleyebilir. MySQL portu host üzerinde yayımlanmaz.

1. Docker Engine ve Compose desteğini çalıştırın.
2. `.env` henüz yoksa `.env.example` dosyasını `.env` adına kopyalayın.
3. `DB_PASSWORD` ve `MYSQL_ROOT_PASSWORD` değerlerini birbirinden farklı yerel parolalarla doldurun. Üçüncü aşama için `JWT_SECRET` değerini en az 32 UTF-8 bayt uzunluğunda rastgele bir değerle ayarlayın.
4. `docker compose up --build -d` komutuyla servisleri başlatın.
5. `docker compose ps` ve `docker compose logs app db` ile durumu inceleyin.
6. `GET http://127.0.0.1:3000/api/v1/health/ready` isteğini gönderin.

İlk boş MySQL veri dizininde `sql/01_sema.sql` ile `sql/07_prosedurler_viewlar.sql` arasındaki dosyalar sayısal sırayla uygulanır. Bunlar şemayı, ilişkileri, trigger'ları, normalizasyonu, function, procedure ve view'ları oluşturur. `DB_SEED_DEMO=0` varsayılanı örnek veri yüklemeyi kapalı tutar. Yeni ve boş yerel veritabanını örneklerle kurmak için ilk başlatmadan önce `DB_SEED_DEMO=1` seçilebilir.

İlk kurulum betikleri yalnızca boş veri dizininde çalışır. Mevcut volume üzerindeki SQL değişikliği veya seed ayarı, geçmiş kurulumu kendiliğinden yeniden çalıştırmaz. SQL dosyalarının bazıları `ALTER`, `RENAME` ve `DROP` içerdiğinden tamamını mevcut bir veritabanında yeniden çalıştırmak uygun değildir. Veri silme, volume kaldırma ve mevcut veritabanını dönüştürme işlemleri ayrıca onay gerektirir.

MySQL 8.4 imajı kullanılır. İmaj veritabanını SQL dosyalarından önce oluşturduğu için sunucu `utf8mb4` ve `utf8mb4_turkish_ci` ile başlatılır. SQL function kurulumu için `log-bin-trust-function-creators=1` kullanılır. İlk kurulum sonunda uygulama hesabına (`otel_app`) tüm veritabanında `SELECT`, Hedef 4 kapsamında ise yalnızca `OdaTipi`, `Oda` ve `Misafir` tablolarında `INSERT, UPDATE, DELETE` yetkisi verilir (en az yetki ilkesi). Mevcut kalıcı bir Docker volume’ünü sıfırlamadan Hedef 4 yetkilerine yükseltmek için `root` ile bu üç tabloya `GRANT INSERT, UPDATE, DELETE` uygulanır ve `FLUSH PRIVILEGES` çalıştırılır. Veritabanı healthcheck'i son view'a erişimi ve kurulum tamamlandı işaretini kontrol eder. Uygulama, veritabanı sağlıklı olduktan sonra başlar. Her iki serviste `unless-stopped` yeniden başlatma politikası vardır.

Docker Engine Ubuntu WSL içinde çalışıyorsa, proje klasöründe PowerShell'den Compose'u şu şekilde çağırın.

```powershell
Start-Process wsl.exe -ArgumentList '-d','Ubuntu','--','sleep','infinity' -WindowStyle Hidden
wsl -d Ubuntu -u root -- docker compose up --build -d
wsl -d Ubuntu -u root -- docker compose ps
```

İlk komut Ubuntu oturumunu açık tutar. Bu bilgisayarda kısa Compose komutları sona erdiğinde WSL boşta kapanıyordu. Arka plan oturumunu açık tutmak, Docker servislerine Windows'tan erişimin sürmesini sağlar. Bilgisayar yeniden başlatıldığında bu adımı yeniden uygulayın.

Yerel Node.js süreci hâlihazırda 3000 portunu kullanıyorsa iki çalıştırma biçimi için ayrı port seçin veya önce mevcut API sürecini durdurun.

Servisleri verileri koruyarak durdurmak için aşağıdaki komutu kullanın.

```powershell
docker compose stop
```

## Müşteri rezervasyonu için yerel demo

İlk kurulum için yukarıdaki `.env` adımlarını tamamla. Aşağıdaki proje adı, müşteri demosu için ayrı bir MySQL volume’ü seçer. Örnek veriler yalnızca boş bir volume ilk kez açıldığında eklenir.

```powershell
$env:PORT = '3003'
$env:DB_SEED_DEMO = '1'
$env:ONLINE_BOOKING_ENABLED = '1'
docker compose -p otel-booking-local up --build -d --wait
```

Docker, Ubuntu WSL içinde kuruluysa son satır yerine `wsl -d Ubuntu -u root -- env PORT=3003 DB_SEED_DEMO=1 ONLINE_BOOKING_ENABLED=1 docker compose -p otel-booking-local up --build -d --wait` kullan. Müşteri sayfası `/booking/`, personel sayfası `/panel/` ve hazır olma kontrolü `/api/v1/health/ready` adresindedir.

Uygulama özelliği `ONLINE_BOOKING_ENABLED=1` ile açar. Temiz Docker kurulumu SQL 09 ve 10 şema eklerini yükler. Kampanya örnekleri SQL 11’den, yalnızca ilk kurulumda `DB_SEED_DEMO=1` seçildiğinde yüklenir. Mevcut bir veritabanında geçiş için önce yedek ve kullanıcı onayı alınır. SQL 09 sonrasında `sp_konaklama_hesapla` için `EXECUTE`, heartbeat için `RezervasyonTutma.son_gorulme_zamani` sütununda `UPDATE` dahil, `docker/mysql-init.sh` içindeki sınırlı uygulama izinleri kontrol edilir.

Yeni bir demo konteynerinde `/panel/` giriş ekranında takılmamak için `yonetici` ve `resepsiyon` hesaplarına kendi seçtiğiniz en az 8 karakterli parolayı şu komutla atayın (isteğe bağlı olarak sonuna Compose proje adını ekleyin):

```powershell
npm run demo:staff-password -- <SeçtiğinParola> otel-booking-local
```

## Hazır MySQL ile yerel Node.js

Bu yol Node.js 26 veya üzeri ve hazırlanmış bir MySQL 8 veritabanı içindir. Yerel denemede Windows için MySQL 8.0.46, Compose dosyasında MySQL 8.4 kullanıldı. Uygulama açılışında tablo oluşturma veya migration çalıştırma yapılmaz.

`.env` dosyasını oluşturup hazır veritabanının erişim bilgilerini girin. `DB_USER`, uygulama için ayrılan kullanıcı olmalıdır. SQL kurulumunu yönetici hesabıyla yapmak ve uygulamayı sınırlı yetkili hesapla çalıştırmak ayrı sorumluluklardır.

| Değişken | Yerel varsayılan veya anlamı |
|---|---|
| `HOST` | `127.0.0.1` |
| `PORT` | `3000` |
| `DB_HOST` | `127.0.0.1` |
| `DB_PORT` | `3306` |
| `DB_NAME` | `OtelYonetimDB` |
| `DB_USER` | Hazır MySQL uygulama kullanıcısı |
| `DB_PASSWORD` | Uygulama kullanıcısının parolası |
| `DB_ALLOW_PUBLIC_KEY_RETRIEVAL` | Güvenilen yerel MySQL bağlantısında `1`. Uzak bağlantıda doğrulanan TLS kullanılmalı. |
| `MYSQL_ROOT_PASSWORD` | Docker ilk kurulumu için yönetici parolası |
| `DB_SEED_DEMO` | `0`, Docker ilk kurulumunda örnek veri seçimi |
| `JWT_SECRET` | En az 32 UTF-8 baytlık JWT imza anahtarı |
| `ONLINE_BOOKING_ENABLED` | `0`, müşteri rotaları ve ekranını açmak için `1` |

```powershell
npm ci
npm test
npm start
```

Geliştirme sırasında dosya değişimlerini takip ederek yeniden başlatmak için `npm run dev` kullanın. `.env` değişiminden sonra süreci yeniden başlatın. Linux kabuğunda dosya kopyalama komutu `cp .env.example .env` olur.

## JWT ve hazır hesaplar

`JWT_SECRET` bütün tokenları imzalamak ve doğrulamak için kullanılır. Geliştirme ortamında rastgele anahtar üretmek için aşağıdaki komutu çalıştırıp sonucunu yalnızca yerel `.env` dosyasına ekleyin.

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Anahtarı Git'e veya Postman environment dosyasına eklemeyin. UTF-8 bayt sayısı karakter sayısıyla her zaman aynı değildir. Rastgele ASCII çıktı bu belirsizliği azaltır. `JWT_SECRET` değiştirildiğinde önceki anahtarla üretilmiş tokenlar doğrulanmaz. `.env` dosyasını güncelledikten sonra uygulamayı yeniden başlatın. Docker ortamında uygulamanın yeni değeri alması için `docker compose up -d --force-recreate app` kullanın.

Giriş için `Kullanici` tablosunda hazırlanmış, aktif ve PBKDF2-SHA256 hash'li parolaya sahip bir hesap gerekir. Mevcut örnek veri parolaları bilinmiyorsa giriş bilgisi tahmin edilmez. Hesap hazırlama ayrı bir yerel kurulum işlemidir. API bu aşamada kullanıcı oluşturmaz, parola değiştirmez ve giriş için SQL yazma yetkisi istemez. Postman'in boş ve devre dışı kimlik bilgilerini [API belgesindeki adımlarla](API.md) yerel olarak doldurun.

Yerel deneme veritabanı hazırlanmış bu Windows bilgisayarda `.env` dosyası port olarak `33316` kullanır. Bilgisayar yeniden başlatılırsa `PROGRESS.md` içindeki yerel MySQL profiliyle veritabanını açıp `npm start` çalıştırın.

## Sorun giderme

- Liveness başarılı ve readiness başarısızsa uygulama HTTP isteği alabiliyor, MySQL erişimi ise incelenmelidir. Servis adını, portu, kullanıcıyı, parolayı ve MySQL servis durumunu kontrol edin.
- Docker içindeki uygulamanın `DB_HOST` değeri `db` olmalıdır. Yerel Node.js süreci bilgisayardaki MySQL'e `127.0.0.1` üzerinden bağlanır.
- Port kullanım hatasında `PORT` ve Compose host port eşlemesini birlikte kontrol edin.
- SQL ilk kurulum hatasında önce `docker compose logs db` çıktısını inceleyin. Verileri silerek yeniden denemek yerine hatalı SQL aşamasını belirleyin.

## Yayın hedefi

Yerel Compose ortamı bu aşamanın çalışma ortamıdır. Vercel yayını, harici MySQL erişimi, TLS bağlantısı, ortam değişkenleri ve bağlantı havuzu sınırları son aşamada doğrulanacaktır. Ubuntu, Nginx ve HTTPS ile bağımsız sunucu yayını ayrıca kararlaştırılacak bir dağıtım yoludur.
