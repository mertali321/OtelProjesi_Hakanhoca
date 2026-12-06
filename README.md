# Otel Yönetim Sistemi

Veritabanı dersi için Node.js, Express ve MySQL ile geliştirilen otel yönetim sistemi. Müşteri web sitesinde tarih, oda ve ek hizmet seçerek talep gönderir. Resepsiyonist veya yönetici talebi onaylar, iptal eder ya da panelden kendisi rezervasyon oluşturur.

**Projeyi öğrenmeye** [Kod–Veritabanı Haritasından](docs/KOD_VE_DB_HARITASI.md) (10 dakikalık özet) ve [Sunum ve çalışma rehberinden](docs/SUNUM_REHBERI.md) başla. Bir rezervasyonun tarayıcıdan SQL'e nasıl gittiğini tek akış üzerinden takip edebilirsin.

| Yer | Burada ne var? |
| --- | --- |
| `public/booking/` | **Zeytin & Taş Butik Otel** görselli müşteri vitrini (`images/`) ve 5 dk oda kilidi ekranı |
| `public/index.html`, `public/app.js` | Resepsiyon ve yönetici paneli |
| `src/routes/`, `src/controllers/`, `src/services/`, `src/models/` | 4 katmanlı MVC: HTTP yolları, girdi doğrulama (`src/utils/validators.js`), iş kuralları ve açıklamalı MySQL sorguları |
| `sql/` | Veritabanı şeması, trigger'lar ve prosedürler |
| `tests/`, `postman/` | Otomatik senaryo testleri ve sade açıklamalı Postman koleksiyonu |

## Yerel çalıştırma

Müşteri sitesi ve personel panelini birlikte denemek için [ayrı yerel demo kurulumunu](docs/SETUP.md#müşteri-rezervasyonu-için-yerel-demo) kullan. Örnek kurulumda müşteri ekranı `http://127.0.0.1:3003/booking/`, personel paneli `http://127.0.0.1:3003/panel/` adresindedir. Hazır bir MySQL ile `npm start` kullanma seçeneği aynı belgede açıklanır.

## Belgeler

- [Kod–Veritabanı Haritası (Yeni Başlayan Özeti)](docs/KOD_VE_DB_HARITASI.md)
- [Sunum ve Çalışma Rehberi](docs/SUNUM_REHBERI.md)
- [Kurulum ve çalışma ortamı](docs/SETUP.md)
- [Mevcut API ve Postman kullanımı](docs/API.md)
- [Veritabanı ilişkileri ve doğrulama kapsamı](docs/DATABASE.md)
- [Beş dakikalık oda tutma ve rezervasyon onayı](docs/EDUCATION_ONLINE_BOOKING.md)
- [Vercel ve Ubuntu/Docker/Nginx dağıtım rehberi](docs/DEPLOYMENT.md)
- [İlerleme kaydı](PROGRESS.md), [ajan devir notu](PROJECT_HANDOFF.md) ve [beceri kaynakları](SKILLS.md)

Vercel yayını ders demosunun son aşamasıdır.
