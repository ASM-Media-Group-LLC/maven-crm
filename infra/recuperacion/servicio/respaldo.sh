#!/bin/sh
# Copia local verificada durante la contingencia. Ninguna copia se elimina aquí.
set -eu
umask 077
base=/opt/maven-continuidad/datos
test -f "$base/jornada.sqlite"
libre=$(df --output=avail -k "$base" | tail -1)
tamano=$(du -sk "$base" | cut -f1)
if [ "$libre" -lt 10485760 ] || [ "$tamano" -ge 5242880 ]; then
  echo 'Revisar el espacio antes de volver a copiar Maven temporal.' >&2
  exit 1
fi
exec /usr/bin/docker exec maven-continuidad node operador.mjs copia
