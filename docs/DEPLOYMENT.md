# Çalıştırma ve Dağıtım Rehberi (Windows Docker Desktop)

Bu proje tamamen **Windows Docker Desktop** ve **Docker Compose** üzerinde çalışacak şekilde yapılandırılmıştır. Harici bulut servisi veya WSL komutu gerekmez.

## 1. Hızlı Başlatma

1. **Windows Docker Desktop** uygulamasını açın.
2. Proje kökünde `.env` dosyasının hazır olduğundan emin olun (`.env.example` dosyasından kopyalanır):
   - `PORT=3003`
   - `DB_SEED_DEMO=1`
   - `ONLINE_BOOKING_ENABLED=1`
   - `MYSQL_ROOT_PASSWORD`, `DB_PASSWORD`, `JWT_SECRET` (en az 32 bayt)
3. PowerShell'de tek komutla başlatın:

```powershell
docker compose -p otel-local up --build -d --wait
```

4. Demo personel şifrelerini (`yonetici`, `resepsiyon`) belirlemek için:

```powershell
npm run demo:staff-password -- <EnAz8KarakterParola> otel-local
```

## 2. Yerel Portlar ve Erişim

| Servis | Adres | Açıklama |
|---|---|---|
| **Müşteri Vitrini** | `http://127.0.0.1:3003/booking/` | Online oda arama, 5 dk kademeli tutma ve rezervasyon |
| **Personel Paneli** | `http://127.0.0.1:3003/panel/` | Rezervasyon, check-in/out, ödeme, rapor ve RFID yönetimi |
| **Sağlık Kontrolü** | `http://127.0.0.1:3003/api/v1/health/ready` | Uygulama ve MySQL 8.4 canlı durum kontrolü |
| **MySQL 8.4 (Workbench)** | `127.0.0.1:3307` | Yalnızca yerel makineden MySQL Workbench erişimi |

## 3. Günlük Komutlar

```powershell
# Durumu kontrol et
docker compose -p otel-local ps

# Verileri koruyarak durdur
docker compose -p otel-local stop

# Tekrar başlat
docker compose -p otel-local start

# Logları incele
docker compose -p otel-local logs -f app db
```
