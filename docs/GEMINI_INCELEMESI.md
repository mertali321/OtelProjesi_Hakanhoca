# Gemini değişiklikleri incelemesi · 6 Aralık 2026

İnceleme, yerel çalışma dizinindeki değişiklikleri `5bb80b7` ile karşılaştırır. Müşteri ve personel ekranı, rezervasyon, ödeme, rapor ve SQL 10 ayrı ayrı incelendi.

**Düzeltme durumu:** Aşağıdaki bulgular için uygulama düzeltmeleri yapıldı. Ayırma süre kuralları bütün envanter sorgularında birleştirildi, geciken heartbeat yanıtları elendi, personel raporu eski görünümden ayrıldı ve demo katalog SQL 11’e taşındı. Bu tablodaki ifadeler inceleme anında bulunan eski davranışı tarif eder. Son uygulama ve doğrulama [PROGRESS.md](../PROGRESS.md) üst bölümünde.

## Bulgular

| Öncelik | Bulgu ve etkisi | Önerilen düzeltme |
| --- | --- | --- |
| P1 | [Oda ayırma ve talep gönderme](../src/models/bookingModel.js) son 45 saniyedeki heartbeat'i süre koşuluna alternatif sayıyor. [Tarayıcı](../public/booking/booking.js) her 20 saniyede bir heartbeat gönderiyor. Açık kalan sekmede tutma beş dakikayı aşabiliyor ve süresi dolmuş ayırmadan talep gönderilebiliyor. | Uygulamanın bütün tutma sorgularında mutlak son saati koru. Canlılık kontrolü odayı erken bırakabilsin. |
| P1 | [SQL 10](../sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql), 1–3 kimlikli oda türlerinin adını değiştiriyor, katalog fiyatlarını güncelliyor ve üç veya dört rakam dışındaki oda numaralarını yeni numara ve katla değiştiriyor. Bu seçim gerçek ve özel oda kayıtlarına da uyuyor. | Şema geçişini örnek veri düzenlemesinden ayır. Katalog değişikliklerini ayrı demo adımına ve açık onaya bağla. |
| P1 | [Readiness](../src/models/healthModel.js) SQL 10 alanlarını denetlemiyor. [Oda satırı okuması](../src/models/roomInventory.js) kampanya alanını, heartbeat ise yeni sütun ve yazma iznini gerektiriyor. Önceki volume ile servis hazır göründüğü hâlde arama, onay veya heartbeat hata verebilir. Personel [genel bakış ekranı](../public/app.js) yeni görünümü kullanan isteği diğer raporlarla birlikte bekliyor. Görünüm eksikse giriş, çıkış ve oda özetleri de yüklenmiyor. | Geçişe sütun izinlerini ve şema doğrulamasını ekle. Aktif ayırma raporunu özellik bayrağına bağla ve isteğe bağlı bu isteği temel özetlerden ayır. Eski volume ve temiz kurulum için ayrı kabul testi yap. |
| P2 | [Müşteri HTML’i](../public/booking/index.html) ödeme yöntemi seçtiriyor, [JavaScript](../public/booking/booking.js) bu değeri kullanmadan talebi gönderiyor ve “Ödemeniz onaylandı” diyor. API `Beklemede` döndürüyor. | Düğme ve sonucu “Rezervasyon talebini gönder” ve “Personel onayı bekliyor” ile eşleştir. Ödeme tercihi kullanılacaksa önce API sözleşmesini tanımla. |
| P2 | [Geciken heartbeat yanıtı](../public/booking/booking.js), aynı oturumda talep gönderildikten veya ayırma bırakıldıktan sonra önceki ayırmayı tekrar ekranda açabiliyor. | İstek başındaki ayırma kimliğini tut. Yanıt geldiğinde o ayırma hâlâ etkinse ekrana uygula. |
| P2 | [Personel müsaitlik listesi](../src/models/reservationModel.js) yalnız bitiş saatini, kayıt sırasında [ortak envanter kontrolü](../src/models/roomInventory.js) heartbeat'i de dikkate alıyor. Listede boş görünen odaya kaydet denildiğinde `409` alınabilir. [SQL 10 rapor görünümü](../sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql) da tam eşit tarihleri gruplarken envanter örtüşen aralıkları sayıyor. | Liste, kayıt ve raporda aynı aktiflik ve örtüşme koşullarını kullan. |
| P2 | [SQL 10](../sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql) eski tutmaların ek zaman sütunlarını oturumdaki `CURRENT_TIMESTAMP(6)` ile dolduruyor. Uygulama bu değerleri UTC olarak karşılaştırıyor. İstanbul saatli oturumda eski tutmaların aktifliği hesaplanırken saat farkı oluşabilir. | Geçişte mevcut değerlerden UTC tabanlı doldurma uygula. Süresi dolmuş tutmanın geçişten sonra da süresi dolmuş kaldığını test et. |

## Doğrulama

- `npm test`: 168 başarılı, 0 başarısız, 3 koşullu MySQL senaryosu varsayılan koşuda atlandı.
- Güncel kaynakla yeni `otel-gemini-review-1206` Compose projesi ve ayrı bir MySQL volume’ü açıldı. SQL 10 içeren temiz kurulum ve 3015 portunda API readiness başarılı.
- 3015 üzerinde gerçek MySQL eşzamanlılık testi geçti. İlk beş dakika içindeki aynı oda yarışı yalnız bir bekleyen talep üretti. Beş dakika sonrası heartbeat davranışı kod ve sorgu üzerinden incelendi. Hızlandırılmış API denemesi bağlantı kesintisi nedeniyle sonuç vermedi.
- Geciken heartbeat senaryosu taklit tarayıcı durumuyla yeniden üretildi. 3003’te mevcut demo ek hizmet kataloğu isteği `200` döndürdü.
- İnceleme sırasında 3003’teki mevcut veritabanına SQL değişikliği uygulanmadı. Uygulama koduna dokunulmadı.
