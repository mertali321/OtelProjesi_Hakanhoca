# Müşteri rezervasyonu ve oda tutma

## Derste gösterilecek akış

1. `/booking/` adresinde tarih ve kişi sayısı seç. Oda listesinden bir oda ve istediğin hizmetleri seç.
2. Demo hesabı oluştur veya giriş yap. **Odayı 5 dakika ayır** dediğinde sunucu kesin tutarı ve son gönderim saatini gösterir.
3. **Rezervasyon talebini gönder** düğmesini kullan. Talep, koduyla birlikte hem müşteri geçmişinde hem de personel panelinde onay bekliyor olarak görünür.
4. Personel panelinde **Onayla** düğmesini kullan. Demo ödeme bu adımda kaydedilir. Ardından check-in sırasında seçilen hizmetleri ve check-out sırasında sıfır kalan bakiyeyi kontrol et.
5. Ayrı bir denemede son adımı göndermeden bekle. Süre dolduğunda aynı oda ve tarihler için ikinci müşteri ayırma yapabilir. Gönderilmiş bir talepte personelin **İptal et** düğmesi odayı tekrar açar.

## Kodun çalışma mantığı

Müşteri hesap rotalarının JWT audience değeri personel rotalarından ayrı. Kayıt, `Misafir` ile `Kullanici` bağlantısını aynı transaction içinde yazar. Sunucu rolü `Misafir` olarak belirler ve korumalı isteklerde hesabı veritabanından yeniden okur.

Odayı tutarken servis önce ilgili müşteri ve oda satırlarını kısa süreyle kilitler. MySQL’de tutma kaydını yazdıktan sonra transaction ve satır kilidi biter. Beş dakika boyunca odayı, son kullanma saati bulunan bu kayıt ayırır. Sonraki tarama `bitis_zamani > UTC_TIMESTAMP(6)` koşulunu kullanır. Tarayıcı geri sayımı gösterir.

Oda fiyatı ve ek hizmetler sunucuda kuruş cinsinden hesaplanır, fiyatlar tutma kaydına yazılır. Müşteri gönderdiğinde sunucu tutmayı `Beklemede` bir rezervasyona bağlar. Aynı tutma tekrar gönderilirse mevcut kayıt döner. Personel onayında rezervasyon durumu ve demo ödeme tek transaction içinde kaydedilir. Talep iptal edilirse oda yeniden müsait olur.

Check-in, onaylı hizmet fiyatlarını konaklama satırlarına bir kez aktarır. Konaklama tutarı için yenilenen prosedür çevrimiçi rezervasyonun sabit oda fiyatını kullanır. Check-out, rezervasyona bağlı demo ödemesini mevcut bakiye hesabından düşer.

## Sözlü sınav soruları

| Soru | Cevap |
|---|---|
| İki müşteri aynı anda aynı odayı seçerse hangisi kazanır? | Oda satırına ilk kilidi alıp uygun tutmayı yazan işlem. İkinci işlem sıraya girer ve ilk kayıt bittikten sonra çakışmayı görür. |
| JavaScript geri sayımı durursa oda açık kalır mı? | Süreyi MySQL’deki zaman belirler. Sonraki müsaitlik sorgusu dolmuş tutmayı kendiliğinden dışarıda bırakır. |
| Talep gönder düğmesine iki kez basılırsa ne olur? | Tutma kaydının rezervasyon bağlantısı aynı transaction’da yazılır. Sunucu ikinci istekte aynı rezervasyonu döndürür. Personel onayında aynı mantık tek demo ödeme oluşmasını sağlar. |
| Müşteri tutarı değiştirip gönderebilir mi? | İstek oda, tarih ve hizmet seçimlerini taşır. Fiyatı sunucu katalog ve sezon hesabından çıkarır. |
| Neden müşteri tokenı resepsiyon sayfasında geçmez? | Ayrı JWT audience ve rol kuralları kullanılır. |
