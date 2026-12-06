# Proje çalışma talimatları

- Kullanıcıyla Türkçe iletişim kur. Kod isimlendirmelerini İngilizce yaz. Kritik sorguları, transaction sınırlarını ve iş kurallarını eğitim notlarında açıkla.
- Hedefleri `PROJECT_PLAN.md` sırasıyla küçük teslimler halinde uygula. Her hedef sonunda `PROGRESS.md`, ilgili belgeler, testler ve Postman dosyalarını güncelle. Doğrulama kapsamını sonuç raporunda açıkça belirt.
- Her somut iş paketi veya değişiklikten hemen sonra `PROJECT_HANDOFF.md` dosyasını güncelle. Eklenen dosyaları ve davranışları, çalıştırılan testler ile sonuçlarını ve kalan işleri ayrı başlıklarda güncel tut. Bir sonraki ajan, sohbet geçmişi olmadan buradan devam edebilmeli.
- Node.js, Express, mysql2 ve doğrudan parametreli SQL kullan. ORM veya ek arayüz framework'ü ekleme. Kimlik doğrulamasında bcrypt kullanma.
- Orijinal SQL dosyalarının üzerine yazma. Mevcut veritabanı yapısını değiştiren veya veri kaybı riski taşıyan işlemlerden önce kullanıcı onayı al. Entegrasyon testlerinde izole veri ve sahte örnekler kullan.
- Gizli değerleri ortam değişkenlerinde tut. `.env` dosyasını sürüm kontrolüne ekleme. Vercel dağıtımını son hedefte ele al.
- Büyük hedeflerde bağımsız iş paketlerini yapılandırılmış varsayılan modelle en çok beş doğrudan alt ajana devret. Dosya sahipliğini açıkça belirle, sonuçları ana ajan olarak birleştir ve bütünleşik teslimi doğrula.

## Arayüz çalışması

- Panel ve arayüz bileşenleri için önce `DESIGN.md` dosyasını oku. Impeccable, Hallmark ve Taste’i mevcut HTML, CSS ve JavaScript yapısına uyarla. Arayüz çalıştığında Impeccable ve Jury ile görsel ve işlevsel tarayıcı kontrolü yap, doğrulanan bulguları `PROGRESS.md` dosyasına yaz.
- Video, etkileşimli medya veya 3D çıktılarda `DESIGN.md` içindeki ilgili araçları kullan. Referans sitelerden yararlanırken otel projesinin özgün görsel dilini koru.

## Beceri kaydı ve alt ajan raporları

- Devralırken `PROJECT_HANDOFF.md` ve `SKILLS.md` dosyalarını oku. Yeni kullandığın her beceri için ad, kullanım amacı, kaynak, sürüm ve indirme yolunu `SKILLS.md` içine yaz.
- Her alt ajana iş paketi, dosya sahipliği, arayüz ve kabul ölçütünü ver. Alt ajan başlarken kapsamını, çalışma sırasında önemli bulgu veya engeli, iş paketi bitince sonucu ana ajana bildirir.
- Alt ajan raporuna iş paketi, durum, değişen dosyalar, kullanılan beceriler, çalıştırılan kontroller ve sonuçları, kalan işler ve bütünleştirme adımını yaz. Testin gerçek servisle mi taklit bağımlılıkla mı çalıştığını belirt.
- Ana ajan raporları kaynak ve test sonuçlarıyla değerlendirir. Ortak `PROJECT_HANDOFF.md` ve `PROGRESS.md` dosyalarını ana ajan günceller. Kullanıcıyla önemli gelişmeleri çalışma sırasında paylaşır ve teslimde tek rapor verir. Alt ajan özelliği bulunmayan ortamda ana ajan aynı kayıt düzeniyle iş paketlerini sırayla yürütür.
