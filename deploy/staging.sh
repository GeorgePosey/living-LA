#!/bin/sh
# Put the last commit on the server as a private copy beside the live site, to look at before publishing:
#   deploy/staging.sh user@server          then: ssh -N -L 8789:127.0.0.1:8789 user@server, and open http://localhost:8789
#   deploy/staging.sh user@server stop     stop it; its map stays for the next time
# It never touches the live copy, and sends neither .env nor .env.tunnel. Publishing is deploy/push.sh.
set -e
cd "$(dirname "$0")/.."; . tools/city.sh; H=$1; PORT=${PORT:-8789}; [ -n "$H" ] || { sed -n '2,5p' "$0"; exit 1; }
. "$CITY_DIR/tiles.env"; N=living-$CITY-staging; V=$(echo "$CITY_FILE" | sed 's/.*-\(.*\)\.tar/\1/')
DC="CITY=$CITY PORT=$PORT docker compose -p $N -f \$HOME/$N/app/deploy/staging.yaml"
if [ "$2" = stop ]; then ssh "$H" "$DC stop"; exit; fi
layers
[ -z "$(git status --porcelain --untracked-files=no)" ] || echo "note: uncommitted changes are not sent"
ssh "$H" "rm -rf $N/app.new && mkdir -p $N/app.new $N/map"; git archive HEAD | ssh "$H" "tar -xf - -C $N/app.new && rm -rf $N/app && mv $N/app.new $N/app"
ssh "$H" "$DC build -q"
if ! ssh "$H" "grep -q '\"v\":\"$V\"' $N/map/city/meta.json 2>/dev/null"; then
  echo "sending the city ($CITY_FILE)"; ssh "$H" "mkdir -p $N/app/release"; rsync --partial "release/$CITY_FILE" "$H:$N/app/release/"
  ssh "$H" "cd $N/app && CITY=$CITY TILES_DIR=\$HOME/$N/map sh tools/get-city.sh release/$CITY_FILE && rm -f release/$CITY_FILE"
fi
for k in $LAYERS; do rsync -a --no-owner --no-group --delete "$TILES/$k/" "$H:$N/map/city/$k/"; done; ssh "$H" "chmod -R a+rX $N/map/city"
ssh "$H" "$DC up -d --force-recreate && for i in \$(seq 1 24); do s=\$(docker inspect -f '{{.State.Health.Status}}' \$($DC ps -q app)); [ \"\$s\" = healthy ] && break; sleep 5; done; curl -fsS localhost:$PORT/api/health && echo"
