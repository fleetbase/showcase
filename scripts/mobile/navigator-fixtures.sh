#!/usr/bin/env bash
# Reads what the Navigator app needs from the seeded stack (scripts/navigator-fixtures.php) and
# writes it to .navigator-fixtures.json: the API key, the driver's email and position, and the
# public ids of the records the flows open. Run after `seed.sh navigator`.
#
# NAVIGATOR_DRIVER_PASSWORD, when set, becomes the driver's password for this run; the flows
# sign in with it. The workflow generates one per run.
set -euo pipefail

cd "$(dirname "$0")/../.."

CODE="$(base64 <scripts/navigator-fixtures.php | tr -d '\n')"
OUT="$(docker compose exec -T \
    -e "SHOWCASE_ORG_NAME=${SHOWCASE_ORG_NAME:-Fleetbase Pte Ltd}" \
    -e "NAVIGATOR_DRIVER_PASSWORD=${NAVIGATOR_DRIVER_PASSWORD:-}" \
    application php artisan tinker --execute="eval(base64_decode('${CODE}'));" 2>&1 || true)"

if printf '%s\n' "$OUT" | grep -q 'NAVIGATOR_FIXTURES_ERROR'; then
    echo "::error::$(printf '%s\n' "$OUT" | grep -o 'NAVIGATOR_FIXTURES_ERROR=.*' | cut -d= -f2-)"
    exit 1
fi

JSON="$(printf '%s\n' "$OUT" | grep -oE 'NAVIGATOR_FIXTURES=\{.*\}' | cut -d= -f2- | tail -n1)"
if [[ -z "$JSON" ]]; then
    echo "::error::scripts/navigator-fixtures.php printed no NAVIGATOR_FIXTURES line"
    printf '%s\n' "$OUT" | tail -n 20
    exit 1
fi

printf '%s\n' "$JSON" >.navigator-fixtures.json

python3 - <<'PY'
import json
f = json.load(open('.navigator-fixtures.json'))
for key in ('api_key', 'driver_email', 'driver', 'route_order', 'offer_order', 'dispatch_chat', 'fuel_report', 'issue', 'inspection_form', 'inspection_failed', 'offer_driver_email', 'offer_driver', 'incoming_pickup', 'incoming_dropoff'):
    if not f.get(key):
        raise SystemExit(f'::error::.navigator-fixtures.json is missing {key}')
if not f.get('driver_password'):
    print('::warning::NAVIGATOR_DRIVER_PASSWORD was not set: the driver keeps the seeded password nobody knows, so the flows cannot sign in')
# A credential of a throwaway stack, but it still doesn't belong in a public log.
print('::add-mask::' + f['api_key'])
print(f"==> Navigator fixtures: driver {f['driver_email']} at {f['driver']}, route order {f['route_order']}, "
      f"offer {f['offer_order']}")
PY
