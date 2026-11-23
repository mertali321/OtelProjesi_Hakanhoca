# Otel Rezervasyon ve Konaklama Yönetim Sistemi

MySQL 8.0 ve Flask.

## Kurulum

1. MySQL Workbench'te `sql/01_...` ile `sql/07_...` arasındaki dosyaları sırayla çalıştır. Önceki sürümde (01–04) kalan bir veritabanında önce yedek al, ardından 05–07'yi uygula.
2. Boş bir deneme kurulumuna örnek veriyi eklemek için `sql/08_ornek_veri.sql` dosyasını çalıştır.
3. Git deposunun kökünde PowerShell ile Flask'ı başlat:

```powershell
py -m venv .venv
& .\.venv\Scripts\python.exe -m pip install -r flask_app/requirements.txt
$env:DB_USER = 'root'
$env:DB_PASSWORD = Read-Host 'MySQL parolası' -MaskInput
$env:JWT_SECRET_KEY = & .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))"
& .\.venv\Scripts\python.exe -m flask --app flask_app.app run --port 3000
```

Arayüz [127.0.0.1:3000](http://127.0.0.1:3000) adresinde açılır. MySQL için varsayılanlar `DB_HOST=127.0.0.1`, `DB_PORT=3306` ve `DB_NAME=OtelYonetimDB`.

Örnek kurulumda `misafir`, `resepsiyon` ve `yonetici` hesaplarının deneme şifresi `OtelDemo2026!`. Kendi personel hesabını eklemek için Flask komutu `personel-hesabi-olustur`.

## Teslim

- [ER diyagramı](er_diyagram.png) ve [proje raporu](teslim/proje_raporu.pdf)
- [Postman koleksiyonu](teslim/otel.postman_collection.json) ve [test videosu](teslim/test-tanitimi.mp4)
- `tests/indeks_karsilastir.py` ve `tests/veritabani_dogrula.py --test-veritabani`, ayrı örnek MySQL kurulumunda çalıştırılır. Test betikleri bağlantı için `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD` ve `MYSQL_DATABASE` değişkenlerini kullanır.
