#!/bin/sh
# Migraciones de mysql-logs (ADR-022). Lo corre el servicio `mysql-logs-init` del Compose cada vez que se levanta,
# después de que mysql-logs está sano. Cada migración se aplica una sola vez: se salta si su columna ya existe.
# Hace falta porque los scripts de observabilidad/mysql-logs/ solo corren al crear el volumen, y en local y en la
# VM el volumen ya existe.
set -eu

consola() { MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -h mysql-logs -uroot --batch --skip-column-names logs "$@"; }

existe_columna() {
  [ "$(consola -e "SELECT COUNT(*) FROM information_schema.COLUMNS
                   WHERE TABLE_SCHEMA = 'logs' AND TABLE_NAME = 'app_logs' AND COLUMN_NAME = '$1'")" != "0" ]
}

# Con el volumen nuevo, MySQL da "sano" mientras corre sus scripts de creación, sin aceptar conexiones por la red
# (como Mongo, ver docker-compose.yml). Se espera a poder conectarse y a que exista app_logs.
intentos=0
existe_tabla() {
  [ "$(consola -e "SELECT COUNT(*) FROM information_schema.TABLES
                   WHERE TABLE_SCHEMA = 'logs' AND TABLE_NAME = 'app_logs'" 2>/dev/null)" = "1" ]
}
until existe_tabla; do
  intentos=$((intentos + 1))
  [ "$intentos" -ge 60 ] && { echo "mysql-logs no respondió en 2 minutos"; exit 1; }
  sleep 2
done

if existe_columna email; then
  echo "== 001 búsqueda por email, usuario y venta: ya aplicada"
else
  echo "== 001 búsqueda por email, usuario y venta: aplicando"
  consola < /migraciones/001_busqueda.sql
fi
echo "== mysql-logs al día"
