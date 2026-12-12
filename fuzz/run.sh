#!/bin/zsh
set -eu
fuzz=/Users/shanekeulen/code/t3code/apps/web/plugins/crew/fuzz
home=${T3_FUZZ_HOME:-/Users/shanekeulen/code/t3code/.t3/fuzz}
web=${T3_FUZZ_WEB:-http://127.0.0.1:5733}
limit=${1:-3m}
bombadil=${BOMBADIL:-$fuzz/bin/bombadil}
export PATH=/Users/shanekeulen/.local/share/vite-plus/bin:$PATH

pairing=$(cd /Users/shanekeulen/code/t3code/apps/server && node src/bin.ts pair --base-dir "$home" --ttl 10m --label bombadil 2>/dev/null | sed -n 's/^Pairing URL: //p' | head -1)
[ -n "$pairing" ] || { echo "could not mint a pairing link"; exit 1; }
origin="$web/pair#${pairing#*#}"

mkdir -p "$fuzz/out"
stamp=$(date +%Y%m%d-%H%M%S)
"$bombadil" browser test --headless --time-limit "$limit" \
  --instrument-javascript "${T3_FUZZ_INSTRUMENT-}" \
  --width 1280 --height 900 \
  --output-path "$fuzz/out/crew-$stamp.bin" \
  "$origin" "$fuzz/crew.spec.ts"
