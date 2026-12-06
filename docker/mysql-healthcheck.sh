#!/bin/sh
set -eu

test -f /var/lib/mysql/.otel-bootstrap-complete
export MYSQL_PWD="$MYSQL_PASSWORD"

# TCP also prevents the temporary socket-only bootstrap server from passing.
mysql --protocol=TCP --host=127.0.0.1 --connect-timeout=3 \
    --user="$MYSQL_USER" --database=OtelYonetimDB --batch --skip-column-names \
    --execute='SELECT COUNT(*) FROM vw_oda_durumu' > /dev/null
