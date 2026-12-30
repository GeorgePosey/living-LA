#!/bin/sh
# What has been rebuilt since the fires, brought up to date:  sh cities/la/bake/refresh.sh
# Asks the county and the city for their permits again, redraws the layer and says what changed. About a minute. It writes
# only change/ beside the tiles, on this machine; deploy/push.sh sends it. If a source fails or comes back short, the
# layer is left as it was.
#   TILES_DIR   where the baked tiles are, as for the app (tools/city.sh)
#   GEO         the bake's own downloads and its Python; .geo when unset
set -e
cd "$(dirname "$0")/../../.."; CITY=la; . tools/city.sh; GEO=${GEO:-.geo}
[ -x "$GEO/venv-world/bin/python" ] && [ -d "$GEO/la/survey" ] || { echo "the bake's downloads are not in $GEO; say where they are with GEO="; exit 1; }
[ "$(tiles_city)" = la ] || { echo "no tiles of Los Angeles in $TILES; say where they are with TILES_DIR="; exit 1; }
PYTHONPATH=tools/bake PYTHONWARNINGS=ignore exec "$GEO/venv-world/bin/python" cities/la/bake/change.py "$GEO/la" "$TILES" --fresh "$@"
