# Otel Yönetim Sistemi hedefleri

Her hedefi yerelde çalıştırarak doğrula. İlgili README, eğitim notu, Postman istekleri ve test sonuçlarını hedef sonunda güncelle.

| Hedef | Teslim ölçütü |
|---|---|
| 1. SQL incelemesi | Son şema, trigger ve prosedür envanteri ile riskler raporlanır. |
| 2. Yerel temel | Express süreç ve MySQL hazır olma uçları çalışır. Docker kurulumu ve Postman doğrulaması hazırlanır. |
| 3. Personel girişi | JWT ve yönetici/resepsiyon yetkileri. Mevcut PBKDF2 biçiminin Node.js `crypto` ile uyumu doğrulanır. |
| 4. Oda ve misafir | Oda türü, oda ve misafir işlemleri amaçlarına uygun REST metotlarıyla çalışır. |
| 5. Rezervasyon | Müsaitlik ve tarih çakışması kontrolleri, aynı odaya paralel isteklerle doğrulanır. |
| 6. Konaklama ve ödeme | Check-in, check-out ve ödeme akışları başarılı, eşzamanlı ve rollback senaryolarında doğrulanır. |
| 7. Panel, rapor ve geçmiş | Düz HTML/CSS/JavaScript panel, gelir/doluluk raporları ve işlem geçmişi yerelde uçtan uca doğrulanır. |
| 8. Vercel yayını | Yerelde kabul edilen uygulama, Vercel ve harici MySQL bağlantısı ile HTTPS üzerinde doğrulanır. Ubuntu/Docker/Nginx seçeneği için dağıtım notları tamamlanır. |

Mevcut SQL dosyalarını kaynak olarak koru. Şema değişikliği ve veri kaybı riski taşıyan işlemler ayrı onay gerektirir.

## Müşteri rezervasyonu genişletmesi

| İş paketi | Teslim ölçütü |
|---|---|
| Müşteri hesabı ve web ekranı | Ayrı misafir girişi, tarih ve kişi seçimi, oda arama, ek hizmet seçimi ve kendi rezervasyonlarının listesi. |
| Beş dakikalık oda tutma | Müşteri ve resepsiyon aynı oda envanterini kullanır. Çakışan taleplerden yalnız biri başarılı olur. Zaman aşımı veya bırakma odayı yeniden kullanılabilir yapar. |
| Müşteri talebi ve resepsiyon onayı | Müşteri talebi `Beklemede` başlar. Çalışan talebi onaylarken demo ödeme tek seferde kaydedilir. Çalışan sıfırdan rezervasyon da açabilir. Check-in hizmetleri bir kez aktarır, check-out ön ödemeyi bakiyeden düşer. |
| Sunuma hazırlık | README üzerinden tek öğrenme rehberi. Bir talebin tarayıcıdan SQL’e gidişi ve sözlü sınav alıştırmaları. |
| Yerel doğrulama ve Vercel demosu | Önce yeni bir Docker volume’ünde doğrula. Mevcut veya uzak veritabanı için migration ayrı onaya ve doğrulamaya tabi. |
