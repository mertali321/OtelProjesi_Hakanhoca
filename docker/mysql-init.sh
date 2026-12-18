#!/bin/sh
(
set -eu

# Docker's MySQL entrypoint runs this only while creating a new data directory.
export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"

run_sql() {
    mysql --protocol=socket --user=root --default-character-set=utf8mb4 "$@"
}

for sql_file in /opt/otel/sql/0[1-7]_*.sql; do
    printf 'Importing %s\n' "$sql_file"
    run_sql < "$sql_file"
done

case "${DB_SEED_DEMO:-0}" in
    1|true) run_sql < /opt/otel/sql/08_ornek_veri.sql ;;
    0|false) ;;
    *) printf 'DB_SEED_DEMO must be 0 or 1.\n' >&2; exit 1 ;;
esac

# Online tutma tabloları ve sabit fiyat hesabı, isteğe bağlı eski demo verisinden sonra kurulur.
run_sql < /opt/otel/sql/09_online_booking.sql
run_sql < /opt/otel/sql/10_kampanya_ek_hizmet_ve_kademeli_kilit.sql
run_sql < /opt/otel/sql/12_tablo_koruma_event.sql

# Katalog zenginleştirmesi yalnızca açıkça seçilen sahte demo kurulumunda yapılır.
case "${DB_SEED_DEMO:-0}" in
    1|true) run_sql < /opt/otel/sql/11_demo_catalog.sql ;;
esac

# RFID tabloları ve oda tohumlaması, demo odalar (201/202 dahil) hazır olduktan sonra uygulanır.
run_sql < /opt/otel/sql/13_rfid_kart_ve_oda_doluluk.sql

# Only a simple application-account name is accepted for SQL identifier safety.
case "$MYSQL_USER" in
    ''|*[!a-zA-Z0-9_]*) printf 'MYSQL_USER must contain only letters, digits and underscores.\n' >&2; exit 1 ;;
esac

# Least-privilege access: read-only across the schema, write access ONLY on operational tables (Goals 4–6),
# plus EXECUTE on the 1 function and 5 stored procedures.
# Personel and IslemLog remain read-only (triggers run as DEFINER).
# Kullanici INSERT is column-limited for guest registration. Staff identity and
# account-activation columns cannot be supplied, nor can existing accounts be changed.
run_sql <<SQL
REVOKE ALL PRIVILEGES, GRANT OPTION FROM '$MYSQL_USER'@'%';
GRANT SELECT ON OtelYonetimDB.* TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.OdaTipi TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.EkHizmet TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.SezonFiyati TO '$MYSQL_USER'@'%';
GRANT INSERT, DELETE ON OtelYonetimDB.OdaTipiUcretsizHizmet TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.Oda TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.Misafir TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.Rezervasyon TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.RezervasyonOdaTalebi TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.Konaklama TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.KonaklamaHizmeti TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.Odeme TO '$MYSQL_USER'@'%';
GRANT INSERT (misafir_id, kullanici_adi, sifre_hash, rol) ON OtelYonetimDB.Kullanici TO '$MYSQL_USER'@'%';
GRANT INSERT ON OtelYonetimDB.RezervasyonTutma TO '$MYSQL_USER'@'%';
GRANT UPDATE (rezervasyon_id, birakilma_zamani, son_gorulme_zamani) ON OtelYonetimDB.RezervasyonTutma TO '$MYSQL_USER'@'%';
GRANT INSERT ON OtelYonetimDB.RezervasyonTutmaHizmeti TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.RfidKart TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE, DELETE ON OtelYonetimDB.OdaRfidDurum TO '$MYSQL_USER'@'%';
GRANT INSERT ON OtelYonetimDB.RfidErisimLog TO '$MYSQL_USER'@'%';
GRANT INSERT, UPDATE ON OtelYonetimDB.RfidAyar TO '$MYSQL_USER'@'%';
GRANT EXECUTE ON FUNCTION OtelYonetimDB.fn_oda_tutari TO '$MYSQL_USER'@'%';
GRANT EXECUTE ON PROCEDURE OtelYonetimDB.sp_musait_odalar TO '$MYSQL_USER'@'%';
GRANT EXECUTE ON PROCEDURE OtelYonetimDB.sp_konaklama_hesapla TO '$MYSQL_USER'@'%';
GRANT EXECUTE ON PROCEDURE OtelYonetimDB.sp_konaklama_tutari TO '$MYSQL_USER'@'%';
GRANT EXECUTE ON PROCEDURE OtelYonetimDB.sp_aylik_rapor TO '$MYSQL_USER'@'%';
GRANT EXECUTE ON PROCEDURE OtelYonetimDB.sp_check_out TO '$MYSQL_USER'@'%';
SQL

# The marker is written after every SQL import and permission change succeeds.
touch /var/lib/mysql/.otel-bootstrap-complete
unset MYSQL_PWD
)
