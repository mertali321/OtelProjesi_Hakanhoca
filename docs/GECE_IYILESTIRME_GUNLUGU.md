# Gece Saatlik Swarm İyileştirme Günlüğü

Bu günlük, gece boyunca (`03:00–10:00`, `Europe/Istanbul`) saatlik olarak çalışan Swarm otomasyonunun projeyi tarayıp yaptığı küçük, güvenli iyileştirmeleri ve sabah değerlendirmesi için bıraktığı önerileri kaydeder.

## Kapsam ve Kırmızı Çizgiler

- **Öğrenilebilir Sadelik:** Proje, öğrencinin hocaya kolayca anlatabileceği sadelikte kalır; 4 katmanlı MVC yapısı (`routes → controllers → services → models`) korunur, gereksiz soyutlama eklenmez.
- **Kaynak SQL Dokunulmazlığı:** `sql/01_sema.sql` – `sql/09_online_booking.sql` dosyalarına **asla dokunulmaz**. Trigger, indeks veya şema optimizasyon fikirleri yalnızca her turun altındaki **Sabah Onayına SQL / Trigger Önerileri** başlığına yazılır.
- **Güvenli Sınır:** Her saat en fazla **1–2 küçük, yüksek faydalı** iyileştirme (görsel/erişilebilirlik cilası, tekrar eden kod temizliği, gereksiz ara adım azaltma, sorgu netleştirme) uygulanır ve mutlaka `npm test` + `node --check` ile doğrulanır. Test kırılırsa değişiklik geri alınır.
- **Swarm Modeli:** Tüm alt ajanlar `Gemini 4 Hydrogen (Medium)` (`gemini-4-hydrogen-medium`) ile çalışır.

---

## Başlangıç Tabanı · 6 Aralık 2026 · 02:40

- **Durum:** Zeytin & Taş Butik Otel görselli vitrini (`/booking/`, 7 yerel `.jpg` görsel), `/panel/` cilası, `src/utils/validators.js` ortak doğrulayıcıları, modellere Türkçe `Amaç / Tablolar / SQL Kuralları` notları ve `docs/KOD_VE_DB_HARITASI.md` tamamlandı.
- **Taban Test Sonucu:** `npm test` → **157 geçti**, 0 başarısız, 3 koşullu atlandı (toplam 160 test).
- **Canlı Demo:** `http://127.0.0.1:3003` (`otel-booking-mxa7v8yg`).

---

## Saatlik Turlar

*(Her saat başı yapılan iyileştirme, değiştirilen dosyalar, test sonucu ve varsa Sabah Onayına SQL / Trigger Önerileri buraya eklenecektir.)*
