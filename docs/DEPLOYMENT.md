# Otel Yönetim Sistemi — Üretim Dağıtım (Deployment) Rehberi

Bu belge, Otel Yönetim Sistemi'nin iki desteklenen üretim mimarisinden biriyle güvenli biçimde yayına alınmasını adım adım açıklar:

1. **Vercel + Harici Yönetilen MySQL (TLS)** — Hızlı, sunucusuz (serverless) HTTPS dağıtım.
2. **Ubuntu + Docker Compose + Nginx + Let's Encrypt HTTPS** — Kendi sunucunuzda tam denetimli dağıtım.

---

## 1. Yöntem: Vercel + Harici MySQL (TLS)

### 1.1. Ön Koşullar ve Veritabanı Kurulumu

1. MySQL 8.4 uyumlu bir harici veritabanı hizmeti oluşturun (ör. Aiven for MySQL, AWS RDS, DigitalOcean Managed MySQL veya TLS destekli MySQL 8.4 sunucusu).
2. Veritabanında `OtelYonetimDB` şemasını `utf8mb4` / `utf8mb4_turkish_ci` ile oluşturun ve SQL dosyalarını **sırayla** çalıştırın:
   - `sql/01_sema.sql`
   - `sql/02_baglantilar.sql`
   - `sql/03_triggerlar.sql`
   - `sql/04_islem_logu.sql`
   - `sql/05_normalizasyon.sql`
   - `sql/06_tetikleyiciler.sql`
   - `sql/07_prosedurler_viewlar.sql`
   - *(Opsiyonel, yalnızca test ortamı için)* `sql/08_ornek_veri.sql`
   - *(Müşteri rezervasyonu için)* `sql/09_online_booking.sql` ve müşteri akışına ait sınırlı uygulama izinleri. Mevcut bir veritabanında [kurulum belgesindeki](SETUP.md) onay ve yedek sırasını izle.
   > **Not:** Tetikleyiciler (`06_tetikleyiciler.sql`) ve prosedürler (`07_prosedurler_viewlar.sql`) `DEFINER` bağlamıyla çalışır. Uygulama hesabı için ayrı bir yönetici hesabıyla kurulum yapın.

3. **En az yetkili uygulama kullanıcısı (`otel_app`)** oluşturun ve yalnızca gerekli operasyonel tablolar ile rutinlere yetki verin:

```sql
CREATE USER 'otel_app'@'%' IDENTIFIED BY '<GUCLU_PAROLA>';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'otel_app'@'%';

-- Şema genelinde salt okunur erişim
GRANT SELECT ON OtelYonetimDB.* TO 'otel_app'@'%';

-- Yalnızca operasyonel tablolara yazma yetkisi
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.OdaTipi TO 'otel_app'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.Oda TO 'otel_app'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.Misafir TO 'otel_app'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.Rezervasyon TO 'otel_app'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.RezervasyonOdaTalebi TO 'otel_app'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.Konaklama TO 'otel_app'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.KonaklamaHizmeti TO 'otel_app'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.Odeme TO 'otel_app'@'%';

-- 1 fonksiyon ve 5 saklı yordam için EXECUTE yetkisi
GRANT EXECUTE ON FUNCTION OtelYonetimDB.fn_oda_tutari TO 'otel_app'@'%';
GRANT EXECUTE ON PROCEDURE OtelYonetimDB.sp_musait_odalar TO 'otel_app'@'%';
GRANT EXECUTE ON PROCEDURE OtelYonetimDB.sp_konaklama_hesapla TO 'otel_app'@'%';
GRANT EXECUTE ON PROCEDURE OtelYonetimDB.sp_konaklama_tutari TO 'otel_app'@'%';
GRANT EXECUTE ON PROCEDURE OtelYonetimDB.sp_aylik_rapor TO 'otel_app'@'%';
GRANT EXECUTE ON PROCEDURE OtelYonetimDB.sp_check_out TO 'otel_app'@'%';

FLUSH PRIVILEGES;
```

Müşteri sitesi etkinse `docker/mysql-init.sh` dosyasındaki `Kullanici`, `RezervasyonTutma` ve `RezervasyonTutmaHizmeti` sütun ve tablo izinlerini seçilen uygulama hesabına uygula. Ardından `ONLINE_BOOKING_ENABLED=1` ayarla. `IslemLog` kayıtlarını veritabanı tetikleyicileri yazar.

### 1.2. Vercel Ortam Değişkenleri

Vercel Proje Ayarları → **Environment Variables** bölümüne aşağıdaki değişkenleri ekleyin:

| Değişken | Zorunlu | Örnek / Önerilen Değer | Açıklama |
| --- | --- | --- | --- |
| `JWT_SECRET` | Evet | `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` çıktısı | En az 32 bayt rastgele gizli anahtar. |
| `DB_HOST` | Evet | `mysql-xxxx.aivencloud.com` | Harici MySQL sunucu adresi. |
| `DB_PORT` | Evet | `3306` (veya sağlayıcı portu) | MySQL port numarası (1–65535). |
| `DB_NAME` | Evet | `OtelYonetimDB` | Veritabanı adı. |
| `DB_USER` | Evet | `otel_app` | En az yetkili uygulama kullanıcısı. |
| `DB_PASSWORD` | Evet | `<GUCLU_PAROLA>` | Uygulama kullanıcısı parolası. |
| `DB_SSL` | Evet (Üretim) | `1` | Doğrulanmış TLS (`rejectUnauthorized: true`) açar. |
| `DB_SSL_CA` | Opsiyonel | Base64 kodlu PEM veya ham PEM sertifikası | Sağlayıcı özel CA sertifikası gerektiriyorsa eklenir. |
| `DB_CONNECTION_LIMIT` | Önerilen | `4` (3–5 arası) | Serverless işlev başına maksimum MySQL bağlantısı. |
| `DB_ALLOW_PUBLIC_KEY_RETRIEVAL` | Hayır | `0` (bırakın / ayarlamayın) | Uzak/TLS bağlantılarda kullanılmaz. |

> **Özel CA sertifikasını Base64 olarak hazırlama:**
> ```bash
> base64 -w 0 ca.pem
> ```
> Çıktıyı `DB_SSL_CA` değişkenine tek satır olarak yapıştırabilirsiniz. `src/config/env.js` hem ham PEM hem de Base64 kodlu PEM biçimini destekler.

### 1.3. Yönlendirme ve Serverless Davranış Notları

- `vercel.json`, `/api/(.*)` ve `/` isteklerini `api/index.js` sunucusuz işlevine, `/panel` ve `/panel/(.*)` isteklerini ise `public/` altındaki statik yönetim paneline yönlendirir.
- `api/index.js`, sıcak başlatmalarda (warm invocations) Express uygulamasını ve MySQL bağlantı havuzunu önbellekte tutar. Bu nedenle `DB_CONNECTION_LIMIT` değerini **3 ile 5** arasında tutmak, eşzamanlı serverless örneklerinin MySQL `max_connections` sınırını doldurmasını önler.
- **Hız sınırı (Rate-Limit) uyarısı:** `/api/v1/auth/login` uç noktasındaki `express-rate-limit` varsayılan olarak bellek içi (in-memory) depo kullanır. Vercel gibi çok örnekli sunucusuz ortamlarda bu sayaç soğuk başlatmalarda sıfırlanır ve örnekler arasında paylaşılmaz. Üretimde dağıtık koruma için **Vercel WAF / Firewall Rate Limiting** kuralları veya Redis tabanlı bir hız sınırı deposu eklenmesi önerilir.

### 1.4. Vercel Dağıtım ve HTTPS Doğrulama Kontrol Listesi

```bash
# Vercel CLI ile dağıtım
vercel --prod
```

Dağıtım sonrası doğrulama:

- [ ] `GET https://<alan-adiniz>/` → `200 OK`, Türkçe başlangıç JSON'u ve `x-powered-by` başlığının **olmadığını** doğrulayın.
- [ ] `GET https://<alan-adiniz>/api/v1/health/live` → `200 OK` (`{"status":"ok"}`).
- [ ] `GET https://<alan-adiniz>/api/v1/health/ready` → `200 OK` (`{"status":"ready"}`, TLS üzerinden MySQL bağlantısı ve şema doğrulandı).
- [ ] `GET https://<alan-adiniz>/panel` → Yönetim ve resepsiyon paneli HTTPS üzerinden hatasız açılıyor.
- [ ] `GET https://<alan-adiniz>/api/v1/rooms` (token olmadan) → `401 Unauthorized` (`UNAUTHORIZED`).
- [ ] `POST https://<alan-adiniz>/api/v1/auth/login` → Geçerli hesap ile `200 OK`, yanıt başlığında `Cache-Control: no-store`.
- [ ] Güvenlik başlıkları (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options`) mevcut.

---

## 2. Yöntem: Ubuntu + Docker Compose + Nginx + Let's Encrypt HTTPS

### 2.1. Sunucu Hazırlığı ve Güvenlik Duvarı (UFW)

Ubuntu 22.04 / 24.04 sunucusunda Docker Engine ve Compose eklentisini kurun, yalnızca SSH (22), HTTP (80) ve HTTPS (443) portlarına izin verin:

```bash
sudo apt update && sudo apt install -y ca-certificates curl gnupg nginx certbot python3-certbot-nginx ufw

# Güvenlik duvarı — 3000 ve 3306 kesinlikle dışarıya açılmaz
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status
```

### 2.2. Uygulama Kurulumu ve `.env` Yapılandırması

```bash
git clone <REPO_URL> /opt/otel-yonetim
cd /opt/otel-yonetim
cp .env.example .env
chmod 600 .env
```

`.env` dosyasında güçlü değerler tanımlayın:

```dotenv
HOST=127.0.0.1
PORT=3000
JWT_SECRET=<en-az-32-bayt-rastgele-anahtar>

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=OtelYonetimDB
DB_USER=otel_app
DB_PASSWORD=<guclu-uygulama-parolasi>
DB_ALLOW_PUBLIC_KEY_RETRIEVAL=1
DB_SSL=0
DB_CONNECTION_LIMIT=10

MYSQL_ROOT_PASSWORD=<guclu-root-parolasi>
DB_SEED_DEMO=0
```

Konteynerleri başlatın:

```bash
docker compose up -d --build
docker compose ps
```

> `compose.yaml` içinde `app` servisi yalnızca `127.0.0.1:3000` arayüzüne bağlanır; MySQL (`db`) ise yalnızca iç `hotel` Docker ağından erişilebilir.

### 2.3. Örnek `nginx.conf` Reverse Proxy Yapılandırması

`/etc/nginx/sites-available/otel-yonetim.conf` dosyasını oluşturun:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name otel.ornek.com;

    client_max_body_size 32k;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_connect_timeout 10s;
        proxy_read_timeout 30s;
        proxy_send_timeout 30s;
    }
}
```

Siteyi etkinleştirin ve yapılandırmayı doğrulayın:

```bash
sudo ln -s /etc/nginx/sites-available/otel-yonetim.conf /etc/nginx/sites-enabled/otel-yonetim.conf
sudo nginx -t
sudo systemctl reload nginx
```

### 2.4. Let's Encrypt HTTPS Sertifikası

```bash
sudo certbot --nginx -d otel.ornek.com --redirect --hsts --staple-ocsp
sudo certbot renew --dry-run
```

### 2.5. Güvenlik Duvarı ve En Az Yetki Kontrol Listesi

- [ ] `sudo ufw status` çıktısında yalnızca `22`, `80` ve `443` açık; `3000` ve `3306` dışarıdan erişilemez.
- [ ] `ss -tulpn` çıktısında Node.js yalnızca `127.0.0.1:3000` üzerinde dinliyor.
- [ ] `docker/mysql-init.sh` ile oluşturulan `otel_app` hesabı yalnızca operasyonel tablolarda (`OdaTipi`, `Oda`, `Misafir`, `Rezervasyon`, `RezervasyonOdaTalebi`, `Konaklama`, `KonaklamaHizmeti`, `Odeme`) yazma ve 1 fonksiyon + 5 prosedürde `EXECUTE` yetkisine sahip.
- [ ] `Personel`, `Kullanici`, `EkHizmet`, `SezonFiyati` ve `IslemLog` tabloları `otel_app` için salt okunur.
- [ ] `DB_SEED_DEMO=0` olarak ayarlandı; üretimde demo hesapları ve örnek veriler kapalı.
- [ ] `curl -fsS https://otel.ornek.com/api/v1/health/ready` → `{"status":"ready"}`.
- [ ] `.env` dosyasının izinleri `600` ve git deposuna eklenmemiş.
