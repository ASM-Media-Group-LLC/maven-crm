#!/bin/bash
# Uso en el Mac de publicación: distribuir.sh mac /ruta/salida o distribuir.sh windows ID_EJECUCION
# Publicación desde el equipo autorizado. No guarda llaves de los servidores en GitHub.
set -euo pipefail
cd "$(dirname "$0")"
repo=ASM-Media-Group-LLC/maven-crm
: "${MAVEN_WEB_SSH:?Indica la cuenta SSH del servidor de Maven}"
destino=$MAVEN_WEB_SSH
conexion=(ssh -i "$HOME/.ssh/maven-vps" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o BatchMode=yes)
stage=$(mktemp -d)
case "${1:-}" in
  mac)
    app="$2/mac-universal/Maven.app"
    codesign --verify --deep --strict "$app"
    spctl -a -t exec "$app"
    xcrun stapler validate "$app"
    grep -Fxq 'url: https://app.maven-ai.me/assets/descargas' "$app/Contents/Resources/app-update.yml"
    files=(Maven-Mac.dmg Maven-Mac.zip Maven-Mac.zip.blockmap latest-mac.yml)
    for f in "${files[@]}"; do cp "$2/$f" "$stage/"; done
    ;;
  windows)
    [[ "$2" =~ ^[0-9]+$ ]]
    gh api "repos/$repo/actions/runs/$2" --jq '[.head_branch,.path,.conclusion]|join(" ")' | grep -Fxq 'main .github/workflows/app-escritorio.yml success'
    gh run download "$2" --repo "$repo" --name maven-windows-firmado --dir "$stage"
    files=(Maven-Windows.exe Maven-Windows.exe.blockmap latest.yml)
    ;;
  *) echo 'Se necesita mac o windows' >&2; exit 2 ;;
esac
version=$(node - "$stage" "${files[@]}" <<'JS'
const [dir, ...files] = process.argv.slice(2);
const fs = require('node:fs'), {createHash} = require('node:crypto'), assert = require('node:assert/strict');
const info = require('yaml').parse(fs.readFileSync(dir + '/' + files.at(-1),'utf8'));
assert.match(info.version,/^2\.[01]\.\d+$/);
assert.equal(info.path, files.includes('Maven-Mac.zip') ? 'Maven-Mac.zip' : 'Maven-Windows.exe');
assert.deepEqual(info.files.map(f=>f.url).sort(),files.filter(f=>/\.(zip|exe|dmg)$/.test(f)).sort());
for (const f of info.files) {
  const bytes=fs.readFileSync(dir+'/'+f.url);
  assert.equal(bytes.length,f.size);
  assert.equal(createHash('sha512').update(bytes).digest('base64'),f.sha512);
  if(f.url===info.path) assert.equal(info.sha512,f.sha512);
}
console.log(info.version);
JS
)
cd "$stage"
for f in "${files[@]}"; do test -s "$f"; done
shasum -a 256 "${files[@]}" > sumas
remote=$("${conexion[@]}" "$destino" 'mktemp -d /opt/maven-kash/paquete.XXXXXXXX')
[[ "$remote" =~ ^/opt/maven-kash/paquete\.[A-Za-z0-9]+$ ]]
COPYFILE_DISABLE=1 tar -cf - sumas "${files[@]}" | "${conexion[@]}" "$destino" "tar -xf - -C $remote"
"${conexion[@]}" "$destino" bash -s -- "$remote" "$version" "${files[@]}" <<'REMOTE'
set -euo pipefail
cd "$1"
version=$2
shift 2
sha256sum --check sumas
exec 9>/opt/maven-kash/publicacion.lock
flock -x 9
dir=/opt/maven-kash/web-v1/assets/descargas
mkdir -p "$dir"
meta=${!#}
if test -f "$dir/$meta"; then
  anterior=$(sed -n 's/^version: //p' "$dir/$meta" | tr -d '\r')
  test "$(printf '%s\n' "$anterior" "$version" | sort -V | tail -1)" = "$version"
  if test "$anterior" = "$version"; then cmp "$meta" "$dir/$meta"; fi
fi
# Conservar una copia en el servidor y anunciar la nueva versión al final.
for f in "$@"; do
  install -m 644 "$f" "$dir/.$f.tmp"
  mv -f "$dir/.$f.tmp" "$dir/$f"
done
REMOTE
for f in "${files[@]}"; do
  curl -fsS --retry 2 --max-time 240 "https://app.maven-ai.me/assets/descargas/$f" | shasum -a 256 | awk '{print $1}' | grep -Fxq "$(awk -v name="$f" '$2==name{print $1}' sumas)"
done
echo "Maven $version verificado por HTTPS"
