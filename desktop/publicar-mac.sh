#!/bin/bash
# Arma la app de Mac en ESTE Mac (el de Alvaro), la firma con su Developer ID,
# la manda a Apple a notarizar y la publica como release `mac-v<versión>` de
# GitHub. El workflow app-escritorio-mac comprueba los archivos.
# Tras validar, publicar en el servidor con desktop/distribuir.sh.
#
# Necesita, en ~/.config/maven/firma-mac/ (nunca en el repo):
#   AuthKey_J4M84HWF78.p8  (llave de App Store Connect para notarizar)
#   issuer                 (el Issuer ID de esa llave)
# y el certificado «Developer ID Application: Alvaro Mejia» en el llavero.
set -euo pipefail
cd "$(dirname "$0")"
D="$HOME/.config/maven/firma-mac"
VERSION="2.1.$(date +%y%m%d%H%M)"
SALIDA="${TMPDIR:-/tmp}/maven-mac-$VERSION"

export APPLE_API_KEY="$D/AuthKey_J4M84HWF78.p8"
export APPLE_API_KEY_ID="J4M84HWF78"
APPLE_API_ISSUER="$(cat "$D/issuer")"; export APPLE_API_ISSUER
# Firma: con el certificado del llavero si está; si no (01/12/2026 no estaba y el
# llavero de iCloud no acepta certificados de firma), con el .p12 guardado aquí:
# electron-builder lo mete en un llavero temporal propio, sin ventanas de clave.
unset CSC_LINK CSC_NAME MAVEN_IDENTIDAD
if security find-identity -v -p codesigning | grep -q "Developer ID Application: Alvaro Mejia"; then
  export CSC_NAME="Alvaro Mejia (BPV7M45Q6T)"
else
  export CSC_LINK="$D/maven-developer-id-cadena.p12"
  CSC_KEY_PASSWORD="$(tr -d '\n\r' < "$D/p12.pass")"; export CSC_KEY_PASSWORD
fi

ORIGEN="$PWD"
COPIA=$(mktemp -d)
cp package.json package-lock.json "$COPIA/"
trap 'cp "$COPIA/package.json" "$COPIA/package-lock.json" "$ORIGEN/"' EXIT
npm version "$VERSION" --no-git-tag-version --allow-same-version >/dev/null
# Fuera de iCloud/Documentos: los atributos de iCloud rompen codesign.
npx electron-builder --mac --publish never -c.directories.output="$SALIDA" -c.mac.forceCodeSigning=true

APP="$SALIDA/mac-universal/Maven.app"
codesign --verify --deep --strict "$APP"
spctl -a -t exec "$APP"
xcrun stapler validate "$APP"

cd "$SALIDA"
if [ "${SOLO_ARMAR:-0}" = 1 ]; then echo "$SALIDA"; exit 0; fi
gh release create "mac-v$VERSION" --target "$(git -C "$ORIGEN" rev-parse HEAD)" Maven-Mac.dmg Maven-Mac.zip Maven-Mac.zip.blockmap latest-mac.yml \
  --repo ASM-Media-Group-LLC/maven-crm --title "Maven para Mac $VERSION" \
  --notes "Firmada con el Developer ID y notarizada por Apple. El flujo app-escritorio-mac comprueba el paquete."
echo "Listo: mac-v$VERSION"
