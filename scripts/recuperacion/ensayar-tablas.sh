#!/usr/bin/env bash
# Recibe un volcado binario propio por stdin. No conecta con otras bases.
# El directorio de datos y el archivo descifrado viven solo en memoria.
set -euo pipefail
aislado=$(cat <<'ENSAYO'
set -euo pipefail
umask 077
export PGDATA=/prueba/base
mkdir -p "$PGDATA"
initdb -A trust -U postgres >/dev/null
pg_ctl -D "$PGDATA" -o "-c listen_addresses='' -k /prueba" -l /prueba/log start >/dev/null
cat >/prueba/prueba.dump
pg_restore -l /prueba/prueba.dump > /prueba/indice
export PGHOST=/prueba PGUSER=postgres
grep -E '^[0-9]+; [0-9]+ [0-9]+ (TYPE|SCHEMA|TABLE|SEQUENCE) ' /prueba/indice |grep -v -E ' (TRIGGER|ACL|COMMENT|POLICY|CONSTRAINT|ROW SECURITY) ' >/prueba/tablas
psql -Xq -v ON_ERROR_STOP=1 -c 'create schema if not exists extensions;create extension if not exists vector with schema public;create extension if not exists pgcrypto with schema extensions;create extension if not exists "uuid-ossp" with schema extensions;' >/dev/null
grep ' FUNCTION public mask_email(text) ' /prueba/indice | grep -E '^[0-9]+; [0-9]+ [0-9]+ FUNCTION ' >/prueba/fn
pg_restore -L /prueba/fn --no-owner --no-privileges --schema-only --file=- /prueba/prueba.dump |psql -Xq -v ON_ERROR_STOP=1 >/dev/null
pg_restore -L /prueba/tablas --no-owner --no-privileges --schema-only --file=- /prueba/prueba.dump | perl -0777 -pe 's/ALTER TABLE ONLY [^;]+? ALTER COLUMN [^;]+? SET\s*\(pg_attver=\d+\);//g; s/DEFAULT auth\.uid\(\)//g; s/DEFAULT public\.current_tenant_id\(\)//g; s/\s*\(pg_attver=\d+\)//g; s/CREATE SCHEMA public;/CREATE SCHEMA IF NOT EXISTS public;/g;' | psql -Xq -v ON_ERROR_STOP=1 2>/prueba/err >/dev/null || { echo 'Falló el esquema aislado' >&2; exit 2; }
esperadas=$(grep -c ' TABLE DATA ' /prueba/tablas)
obtenidas=$(psql -XAt -v ON_ERROR_STOP=1 -c "select count(*) from information_schema.tables where table_schema in ('public','storage','auth','supabase_migrations')")
[[ "$obtenidas" -gt 0 && "$esperadas" = "$obtenidas" ]] || { echo 'Faltan tablas' >&2; exit 2; }
echo "Tablas recuperadas $obtenidas"
pg_restore -L /prueba/tablas --no-owner --no-privileges --data-only --exit-on-error --dbname=postgres /prueba/prueba.dump 2>/prueba/dataerr || { echo 'Falló la carga de datos' >&2; exit 2; }
psql -XAtq -v ON_ERROR_STOP=1 <<'SQL'|awk -F'|' '{a[$1]+=$2;n[$1]++}END{for(i in n) print i,n[i],a[i]}'
select format('select %L, count(*) from %I.%I', table_schema, table_schema, table_name) from information_schema.tables where table_schema in ('public','auth','storage','supabase_migrations')
\gexec
SQL

ENSAYO
)
docker run --rm --network none --user postgres --memory 1100m --memory-swap 1100m \
  --tmpfs /prueba:rw,size=800m,mode=1777 -i --entrypoint bash supabase/postgres:17.6.1.054 -c "$aislado"
