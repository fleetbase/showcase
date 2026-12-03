#!/usr/bin/env bash
# Writes the Navigator app's env file for the capture, .env.showcase, pointed at the stack's
# public URL, for the v3 app.
#
#   ./scripts/mobile/navigator-app-env.sh <app dir> <https://… stack URL>
#
# react-native-config compiles the values into the build, so a change needs a new build. Its own
# file, built with ENVFILE=.env.showcase (navigator-capture.sh), so a developer's .env and
# .env.prod are left alone; .gitignore already covers `.env.*`.
set -euo pipefail

cd "$(dirname "$0")/../.."

APP_DIR="$1"
URL="${2%/}"

python3 - "$APP_DIR" "$URL" <<'PY'
import json, os, sys

app_dir, url = sys.argv[1:3]
f = json.load(open('.navigator-fixtures.json'))
version = json.load(open(f'{app_dir}/package.json')).get('version', '1.0.0')

env = {
    'APP_NAME': 'Navigator',
    # The Android build reads its application ID from here (android/app/build.gradle).
    'APP_IDENTIFIER': 'io.fleetbase.navigator',
    'APP_LINK_PREFIX': 'flbnavigator',
    'NAVIGATOR_V3': 'true',
    'FLEETBASE_HOST': url,
    # The organization's key rather than a platform token: a build tied to one organization,
    # which needs nothing set up in the instance's admin settings.
    'FLEETBASE_KEY': f['api_key'],
    # No SOCKETCLUSTER_*: the tunnel only carries the proxy's HTTP port. The app runs without
    # realtime and learns about changes when it next asks, which the flows don't need.
    'DEFAULT_COORDINATES': f"{f['driver']['latitude']},{f['driver']['longitude']}",
    'ANDROID_VERSION_CODE': '1',
    'ANDROID_VERSION_NAME': version,
}
# The Android map needs a key, or it draws an empty grid. iOS uses Apple Maps and needs none.
if os.environ.get('GOOGLE_MAPS_API_KEY'):
    env['GOOGLE_MAPS_API_KEY'] = os.environ['GOOGLE_MAPS_API_KEY']
# Background location on Android release builds is licensed per application ID; without a key
# the tracker still runs, but may say so on screen.
if os.environ.get('TRANSISTORSOFT_LICENSE_KEY_ANDROID'):
    env['TRANSISTORSOFT_LICENSE_KEY_ANDROID'] = os.environ['TRANSISTORSOFT_LICENSE_KEY_ANDROID']

with open(f'{app_dir}/.env.showcase', 'w') as out:
    out.write(''.join(f'{k}={v}\n' for k, v in env.items()))
print(f'==> {app_dir}/.env.showcase written for {url} (v3, version {version})')
PY
