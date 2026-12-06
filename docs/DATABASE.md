# Veritabanı ve doğrulama kapsamı

Kök dizindeki `er_diyagram.png` temel otel ilişkilerini gösterir. `sql/01_sema.sql` ile `sql/08_ornek_veri.sql` arası bu yapıyı kurar. Müşteri sitesi için eklenen iki tablonun tanımı `sql/09_online_booking.sql` dosyasındadır.

## Kurulum sırası ve son yapı

| Sıra | İçerik |
|---|---|
| 01 | İlk şema ve InnoDB tabloları |
| 02 | Oda atama, kullanıcı-misafir ve konaklama-personel ilişkileri |
| 03 | Rezervasyon çakışması ve oda durum trigger'ları |
| 04 | Rezervasyon ve ödeme işlem logları |
| 05 | Normalizasyon, tablo adlarının tekilleştirilmesi, aktif oda unique indeksi ve hesaplanan hizmet tutarı |
| 06 | Son rezervasyon, konaklama, kullanıcı ve log trigger tanımları |
| 07 | Bir function, beş procedure ve iki view |
| 08 | İsteğe bağlı sahte örnek veri |
| 09 | Müşteri oda ayırması, hizmet fiyatı kayıtları ve çevrimiçi konaklama hesabı |

Son yapıda 14 tablo bulunur. `EkHizmetler`, `KonaklamaHizmetleri` ve `IslemLogu` adları 05 aşamasında `EkHizmet`, `KonaklamaHizmeti` ve `IslemLog` olur. `Rezervasyon.oda_tipi_id` kaldırılır. Eski oda atanmamış kayıtların oda tipi `RezervasyonOdaTalebi` tablosunda korunur.

## İlişkiler

- `OdaTipi`, odaları ve sezon fiyatlarını gruplar. Her oda bir oda tipine bağlıdır.
- `Misafir`, rezervasyonların ve fiili konaklamaların konuğudur.
- `Rezervasyon`, misafir, seçilmiş oda ve oluşturan kullanıcıya bağlanır. `Konaklama`, gerçek giriş ve çıkış zamanlarını tutar. Rezervasyonsuz konaklamada rezervasyon ilişkisi boş olabilir.
- `Kullanici`, bir personel veya bir misafirle ilişkilendirilebilir. Trigger aynı kullanıcıda iki ilişkinin birlikte doldurulmasını engeller.
- `Odeme`, rezervasyona ve/veya konaklamaya, ayrıca tahsil eden kullanıcıya bağlanır.
- `KonaklamaHizmeti`, konaklama ile hizmet kataloğu arasındaki ücretli işlemleri tutar. `toplam_tutar`, adet ve birim fiyatın çarpımından hesaplanır.
- `TemizlikKaydi`, oda ve personeli bağlar. `IslemLog`, ilgili işlem ve kullanıcı bilgilerini tutar.

`uq_konaklama_aktif_oda` indeksi bir odada birden çok açık konaklamayı engeller. Rezervasyon trigger'ları oda satırını kilitleyerek çakışan tarihleri kontrol eder. Tarih aralığında giriş dahil, çıkış hariç kabul edilir. Bir rezervasyonun çıkış günü başka rezervasyon başlayabilir.

## Müşteri talebinin iki ek tablosu

- `RezervasyonTutma` misafiri, odayı, tarihleri, fiyatı ve son gönderim saatini tutar. Talep gönderilince `rezervasyon_id` alanı `Beklemede` olan rezervasyona bağlanır.
- `RezervasyonTutmaHizmeti` ayırma başına seçilen ek hizmeti, adedi ve o anda geçerli birim fiyatı saklar. Check-in bu değerleri `KonaklamaHizmeti` satırlarına taşır.

Personel onayı mevcut `Rezervasyon.durum` alanını `Onaylandi` yapar ve `Odeme` ekler. Bekleyen talep iptal edilince `Iptal` durumu tarih çakışması sorgusunun dışına çıkar. Personelin onay akışı için 09 üzerine ek şema değişikliği gerekmedi.

## SQL işlevleri

`fn_oda_tutari`, sezonlara göre oda ücretini hesaplar. `sp_musait_odalar`, tarih ve oda tipine göre müsait odaları getirir. `sp_konaklama_hesapla` ve `sp_konaklama_tutari`, oda ve ek hizmet ücretlerini toplar. `sp_aylik_rapor`, gelir ve doluluk döndürür. `sp_check_out`, transaction içinde çıkış ve kalan tahsilat kaydını oluşturur.

`vw_gunluk_giris_cikis` günlük planlanan hareketleri, `vw_oda_durumu` oda durumuyla son tamamlanmış temizlik zamanını gösterir.

## İncelemede belirlenen konular

- Checkout güncel oda tipi ve sezon fiyatlarıyla yeniden hesaplama yapar. Rezervasyonda kararlaştırılan fiyatın korunması sonraki finans aşamasında kararlaştırılmalıdır.
- Checkout önceki ödemeleri `Odeme` tablosundan okur. `Rezervasyon.on_odeme_tutari` ile tutarlılık ayrıca incelenmelidir.
- `Doviz` ödeme yöntemi vardır, ödeme para birimi ve kur alanları bulunmaz. Gelir raporunun para birimi sözleşmesi finans aşamasında netleştirilmelidir.
- Günlük çıkış görünümü rezervasyonsuz konaklamaları ve geçmiş tarihli gecikmiş çıkışları kapsamaz.
- Nullable durum alanları ve pozitif tutar/kapasite gibi alan kuralları backend doğrulamasında ele alınmalıdır.

## Çalışma zamanı doğrulaması

İkinci aşamadaki sağlık kontrolü `SELECT 1` ile MySQL erişimini ve `OdaTipi` tablosuna sorgu göndermeyi kontrol eder. Gerçek veritabanı kurulumunun kabulü için tablo sayısı, son trigger'lar, function, procedure, view ve indeksler ayrıca incelenmelidir. Rezervasyon yarışları, checkout rollback ve finans hesabı ilgili endpoint'ler geliştirilirken gerçek MySQL üzerinde test edilmelidir. Doğrulanan komutlar ve sonuçları `PROGRESS.md` dosyasında tutulur.
