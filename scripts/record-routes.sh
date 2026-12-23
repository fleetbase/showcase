#!/usr/bin/env bash
# Record the road routes the API's routing stand-in answers with (docker/routing/server.mjs).
#
#   ./scripts/record-routes.sh                          # every leg the stand-in was asked for and lacks
#   ./scripts/record-routes.sh '103.851,1.2816;103.8318,1.3048'   # these legs (lng,lat;lng,lat)
#
# The only place this reaches the public OSRM demo server: each missing leg is fetched once and
# written to seeders/FleetOps/data/routes.json, which is committed. Run it after changing seeded
# coordinates or adding stops, then reseed: the seeders read the same file.
set -euo pipefail

cd "$(dirname "$0")/.."

LEGS=("$@")
if [[ ${#LEGS[@]} -eq 0 ]]; then
    while IFS= read -r leg; do
        LEGS+=("$leg")
    done < <(docker compose logs --no-log-prefix routing 2>/dev/null | sed -n 's/^not recorded: //p' | sort -u)
fi
if [[ ${#LEGS[@]} -eq 0 ]]; then
    echo "Nothing to record."
    exit 0
fi

docker run --rm --user "$(id -u):$(id -g)" \
    -v "$PWD/docker/routing:/srv/routing:ro" \
    -v "$PWD/seeders/FleetOps/data:/srv/data" \
    node:22-alpine node /srv/routing/server.mjs --record "${LEGS[@]}"

docker compose restart routing >/dev/null
echo "✔ Recorded. Reseed Fleet-Ops: ./scripts/seed.sh fleet-ops"
