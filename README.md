# Otel Yönetim Sistemi

Veritabanı dersi için Node.js, Express ve MySQL ile geliştirilen otel yönetim sistemi. Müşteri web sitesinde tarih, oda türü ve ek hizmet seçerek talep gönderir; resepsiyonist veya yönetici talebi onaylar, iptal eder, check-in/check-out yapar ya da panelden yeni rezervasyon ve oda/fiyat/ekstra yönetimi yürütür.

**Projeyi hocaya anlatmak için** önce [Kod–Veritabanı Haritasını](docs/KOD_VE_DB_HARITASI.md) (10 dakikalık özet), ardından [Öğrenme ve Sunum Planını](docs/OGRENME_VE_SUNUM_PLANI.md) (çalışma sırası + sözlü sınav soruları) incele.

| Klasör / Dosya | Görevi |
| --- | --- |
| `sql/` | MySQL şeması (`01`–`07`), demo verisi (`08`, `11`), online tutma ve kademeli kilit (`09`, `10`) |
| `src/entities/`, `repositories/`, `services/`, `controllers/`, `routes/` | 4 katmanlı mimari (Entity, Repository, Service, Controller), parametreli `mysql2` sorguları ve satır kilidi (`roomInventory.js`) |
| `public/booking/` | **Zeytin & Taş Butik Otel** müşteri vitrini ve online rezervasyon ekranı |
| `public/index.html`, `public/app.js`, `public/rooms/` | Resepsiyon/yönetici paneli (`/panel/`) ve oda/fiyat/ekstra yönetim ekranı (`/panel/rooms/`) |
| `tests/`, `postman/` | Otomatik birim/entegrasyon testleri ve Postman koleksiyonu |

## Yerel Çalıştırma

Müşteri sitesi (`http://127.0.0.1:3003/booking/`), personel paneli (`http://127.0.0.1:3003/panel/`) ve oda/fiyat panelini (`http://127.0.0.1:3003/panel/rooms/`) birlikte çalıştırmak için [kurulum rehberindeki](docs/SETUP.md) Docker Compose adımlarını izle.

## Belgeler (Sade Yapı)

- [Kod–Veritabanı Haritası](docs/KOD_VE_DB_HARITASI.md)
- [Öğrenme ve Sunum Planı](docs/OGRENME_VE_SUNUM_PLANI.md)
- [Veritabanı Şeması ve İlişkileri](docs/DATABASE.md)
- [API Sözleşmesi ve Postman](docs/API.md)
- [Yerel Kurulum](docs/SETUP.md)
- [Dağıtım ve Çalıştırma Rehberi (Windows Docker Desktop)](docs/DEPLOYMENT.md)
- [İlerleme Kaydı](PROGRESS.md) ve [Proje Devir Özeti](PROJECT_HANDOFF.md)
