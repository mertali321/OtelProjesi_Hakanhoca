---
name: Otel Yönetim Sistemi
colors:
  canvas: "#F6F4EF"
  surface: "#FFFFFF"
  text: "#232C28"
  mutedText: "#506158"
  primary: "#24574D"
  focus: "#136E61"
  controlBorder: "#75877D"
typography:
  body:
    fontFamily: "system-ui, sans-serif"
    fontSize: "1rem"
    lineHeight: 1.5
  table:
    fontFamily: "system-ui, sans-serif"
    fontSize: "0.875rem"
    lineHeight: 1.5
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
---

# Otel Yönetim Sistemi tasarım dili

## Yön

Resepsiyonist, vardiya başında bugünkü giriş ve çıkışları görür, oda veya misafir arar ve en sık kullandığı işleme doğrudan ulaşır. Yönetici rapor ve işlem geçmişine aynı gezinmeden ulaşır. İmpeccable’ın **Operate** yaklaşımıyla ilk ekranı bu görevler belirler. Arayüzün görsel karakteri sıcak açık zemin, koyu yeşil ana işlem rengi ve ince bölüm çizgilerinden gelir. Türkçe etiketler günlük otel dilini kullanır.

## Yerleşim ve bileşenler

- Sayfa başlığı, birincil işlem ve ilgili filtreler içeriğin başında yer alır. İlk panel görünümünde bugünkü giriş ve çıkış listelerine öncelik ver. Özet sayıları tek bir yatay satırda göster.
- Oda, rezervasyon ve misafir listelerinde semantik HTML tabloları kullan. Tarih, oda numarası ve tutarlarda sekmeli rakamlar kullan. Tarihleri `tr-TR`, tutarları TRY biçiminde göster. Dar ekranda birincil işlem ve temel satır bilgileri görünür kalsın. Kalan tablo sütunları etiketli bir yatay kaydırma alanında erişilebilir olsun.
- Birincil düğme sayfanın ana işlemini belirtir. İkincil işlem ve satır eylemleri daha düşük görsel ağırlık taşır. Form alanlarında kalıcı etiket ve alanın yanında düzeltme mesajı kullan. Boş, yükleniyor, hata ve başarılı durumların her biri kullanıcının işine devam etmesini sağlamalı.
- Durumu Türkçe metinle göster. Uygun ve tamamlanmış işlemlerde `#245740` / `#E7F3E9`, bekleyen işlemlerde `#704A13` / `#FFF1D7`, hata ve iptalde `#832C37` / `#FBE9EB`, bilgi durumunda `#295574` / `#E6F0F7` metin/zemin çiftini kullan.
- Klavye odağında 2 px görünür dış çizgi ve 2 px boşluk kullan. Açılır pencere kapanınca odağı açan öğeye döndür. Hareketi durum değişimine bağla. Kısa renk veya opaklık geçişleri yaklaşık 140 ms sürsün ve azaltılmış hareket tercihi uygulandığında kaldırılsın.

## Tarayıcı kontrolü

Hedef 7’de yerel uygulamayı 390, 768 ve 1280 px genişliklerinde kontrol et. Klavyeyle gezinmeyi, uzun Türkçe metinleri, form hatalarını, boş listeleri ve azaltılmış hareketi dene. Rezervasyon oluşturma ve check-in akışlarını başlangıçtan sonuç durumuna kadar doğrula. Impeccable ile yerleşimi, Jury değerlendirmesiyle kullanılabilirlik, içerik, erişilebilirlik ve performans kanıtlarını incele. Ölçümleri gerçek arayüz açıldığında kaydet.

## Beceri ve kaynak kullanımı

- Tasarımı geliştirirken bu belgedeki ortak stilleri kullan. Impeccable görev akışını ve erişilebilirliği, Hallmark görsel tutarlılığı, Taste tipografi, hizalama ve gereksiz metnin ayıklanmasını destekler. Awwwards ve Jury görsel inceleme ile tarayıcı kontrolünü destekler. [Impeccable](https://github.com/pbakaus/impeccable) · [Hallmark](https://github.com/Nutlope/hallmark) · [Taste](https://github.com/Leonxlnx/taste-skill) · [Awwwards ve Jury](https://github.com/juliobsz/skills)
- Awesome DESIGN.md tasarım kararlarını belgeleme biçimi için referanstır. React Bits’teki geçişleri etkileşim fikri olarak incele ve uygun davranışı panelin düz CSS ve JavaScript’iyle uygula. Site Clone becerilerini kendi panelimizin veya kullanım izni olan bir referansın yapısını incelemek için kullan. [Awesome DESIGN.md](https://github.com/VoltAgent/awesome-design-md) · [React Bits](https://github.com/DavidHDev/react-bits) · [Site Clone](https://github.com/cth9191/site-clone)
- Sunum videosu veya ileri görsel çalışma gündeme geldiğinde hareketli medya için Oil Motion ve Animate, oda veya kat planı görselleştirmesi için Blueprint ve Blender to Web kullan. AnyMachine, hareketli bir mekanizma görselleştirmesi gerektiğinde kullanılacak teknik referanstır. [Oil Motion](https://github.com/oil-oil/oil-motion) · [Animate](https://github.com/cth9191/animate) · [Blueprint](https://github.com/Nyxera0x/blueprint) · [Blender to Web](https://github.com/cth9191/blender-to-web) · [AnyMachine](https://github.com/apekshik/anymachine)
