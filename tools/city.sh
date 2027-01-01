# Sourced by the scripts here: which city is in use, and where its files are.
#   CITY       folder under cities/ (from the environment, then .env, then boston)
#   CITY_DIR   cities/$CITY
#   TILES      where the baked tiles live: web/public/city, or city/ under TILES_DIR
[ -n "$CITY" ] || CITY=$(sed -n "s/^[[:space:]]*CITY[[:space:]]*=[[:space:]]*['\"]\{0,1\}\([a-z0-9-]*\).*/\1/p" .env 2>/dev/null | head -1)
CITY=${CITY:-boston}; export CITY
CITY_DIR=cities/$CITY
[ -f "$CITY_DIR/city.json" ] || { echo "no city \"$CITY\": $CITY_DIR/city.json is missing"; exit 1; }
[ -n "$TILES_DIR" ] || TILES_DIR=$(sed -n "s/^[[:space:]]*TILES_DIR[[:space:]]*=[[:space:]]*['\"]\{0,1\}\([^'\"]*\).*/\1/p" .env 2>/dev/null | head -1)
TILES=${TILES_DIR:-web/public}/city
# The small layers beside the tiles that are there, in $LAYERS: building records (r/), overlays (o/), the list of past maps (past/),
# the city to come (future/), what is being rebuilt (change/), past earthquakes (quakes/) and possible ones (whatif/), floods (flood/)
# and past storms (storms/). A city may have none; one that its tiles.env names in CITY_LAYERS has to be there, or the script ends here.
layers() {
  LAYERS=; for k in r o past future years tours change quakes whatif flood storms; do for f in meta maps tours; do [ ! -f "$TILES/$k/$f.json" ] || { LAYERS="$LAYERS $k"; break; }; done; done
  for k in $CITY_LAYERS; do case " $LAYERS " in *" $k "*) ;; *) echo "$CITY needs the layer $k/, which is not in $TILES. Nothing was sent. Say with TILES_DIR= which folder has it."; exit 1;; esac; done
  echo "layers beside the tiles:${LAYERS:- none}"
}
# tiles baked before the place was recorded in them are Boston's
tiles_city() { [ -f "$TILES/meta.json" ] || return 0; c=$(sed -n 's/.*"city":"\([a-z0-9-]*\)".*/\1/p' "$TILES/meta.json" | head -1); echo "${c:-boston}"; }
