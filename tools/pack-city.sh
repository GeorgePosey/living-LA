#!/bin/sh
# Package the baked city for a release or for copying to a server:  tools/pack-city.sh
set -e
cd "$(dirname "$0")/.."; . tools/city.sh
command -v sha256sum >/dev/null || sha256sum() { shasum -a 256 "$@"; }   # macOS before 15 has only shasum
V=$(sed -n 's/.*"v":"\([0-9a-f]*\)".*/\1/p' "$TILES/meta.json"); [ -n "$V" ] || { echo "no baked city; run npm run bake"; exit 1; }
[ "$(tiles_city)" = "$CITY" ] || { echo "the tiles in $TILES are for $(tiles_city), not $CITY"; exit 1; }
mkdir -p release; F=living-$CITY-city-$V.tar
if tar --version 2>/dev/null | grep -q GNU; then
  tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -cf "release/$F" -C "$(dirname "$TILES")" city
else
  # macOS and the BSDs: their tar has no --sort or --mtime, so list the files in order and leave the Mac's own extras out
  O=$PWD/release/$F
  (cd "$(dirname "$TILES")" && find city ! -name .DS_Store | LC_ALL=C sort | COPYFILE_DISABLE=1 tar --no-recursion --no-xattrs --no-mac-metadata --uid 0 --gid 0 --numeric-owner -cf "$O" -T -)
fi
S=$(sha256sum "release/$F" | cut -d' ' -f1)
# keep the address the tiles are published at; a new city fills it in once it has a release
U=$(sed -n 's/^CITY_URL=//p' "$CITY_DIR/tiles.env" 2>/dev/null || true)
L=$(grep -B1 '^CITY_LAYERS=' "$CITY_DIR/tiles.env" 2>/dev/null || true)   # the line above it says what it is
{ printf 'CITY_FILE=%s\nCITY_SHA256=%s\n' "$F" "$S"; [ -z "$L" ] || printf '%s\n' "$L"; printf 'CITY_URL=%s\n' "$U"; } > "$CITY_DIR/tiles.env"
ls -lh "release/$F"; echo "pinned in $CITY_DIR/tiles.env"; [ -n "$U" ] || echo "set CITY_URL in $CITY_DIR/tiles.env to where you publish the file, so others can run tools/get-city.sh"
