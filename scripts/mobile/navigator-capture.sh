#!/usr/bin/env bash
# Builds the Navigator app (v3), installs it on the booted simulator (iOS) or emulator (Android)
# and runs the app's own Maestro screenshot flows in dark and light (CAPTURE_THEMES, e.g. "light"
# for a light-only run).
#
#   ./scripts/mobile/navigator-capture.sh <ios|android> <app dir> <https://… stack URL>
#
# Six flows per theme, in order (navigator-app/.maestro/screenshots):
#
#   01-sign-in    welcome, phone, email and password, home with the next waypoint
#   02-jobs       jobs, today's route, the order and its sections, change destination, the
#                 step's confirmation, the signature it asks for, offers
#   03-chat       chats, the conversation with dispatch
#   04-vehicle    me, profile, my vehicle, inspections, the checklist
#   05-reports    fuel reports, one report, a new one, issues, one issue, a new one
#   06-account    earnings, settings
#
# Nothing the flows do reaches the server: the step is confirmed only as far as the signature,
# which is closed, and the new fuel report and issue are not sent. So the light run sees the
# same day as the dark one. 01 starts the app from a clean state.
#
# Output: capture/out/navigator-app/<platform>/<shot>[-light].png, and Maestro's debug output in
# debug/<theme>/<flow>/ for a flow that failed. Dark is unsuffixed (NAMING.md).
#
# CAPTURE_PHASE splits the work in two, as for Storefront (default: all):
#   build  builds the app into capture/out/builds/navigator.{apk,app}
#   run    installs that build and runs the flows
#
# Requires: a booted device, maestro on PATH, .navigator-fixtures.json (navigator-fixtures.sh),
# and NAVIGATOR_DRIVER_PASSWORD, the password navigator-fixtures.sh gave the driver.
set -euo pipefail

cd "$(dirname "$0")/../.."
ROOT="$(pwd)"

PLATFORM="$1"
APP_DIR="$(cd "$2" && pwd)"
URL="${3%/}"

APP_ID="io.fleetbase.navigator"
export MAESTRO_DRIVER_STARTUP_TIMEOUT="${MAESTRO_DRIVER_STARTUP_TIMEOUT:-600000}"
# The capture's own env file (navigator-app-env.sh), for both platforms' react-native-config.
export ENVFILE=.env.showcase
PHASE="${CAPTURE_PHASE:-all}"
BUILDS="${ROOT}/capture/out/builds"
read -r -a THEMES <<<"${CAPTURE_THEMES:-dark light}"
for THEME in "${THEMES[@]}"; do
    [[ "$THEME" == dark || "$THEME" == light ]] || { echo "::error::CAPTURE_THEMES: unknown theme ${THEME}" >&2; exit 1; }
done

OUT="${ROOT}/capture/out/navigator-app/${PLATFORM}"
FAILURES="${OUT}/failures.txt"
mkdir -p "$OUT"
: >"$FAILURES"
: >"${OUT}/skipped.txt"

# Absolute: fixture() runs inside the (cd "$shots" && maestro ...) subshell below.
FIXTURES="$PWD/.navigator-fixtures.json"
fixture() { python3 -c "import json; f=json.load(open('$FIXTURES')); v=f.get('$1'); print((v or {}).get('$2', '') if '$2' else v)"; }
LAT="$(fixture driver latitude)"
# The incoming offer (07) is taken as the second driver, in Jurong East.
OFFER_LAT="$(fixture offer_driver latitude)"
OFFER_LNG="$(fixture offer_driver longitude)"
LNG="$(fixture driver longitude)"

# The Google Services Gradle plugin refuses to build without a Firebase config, which the app's
# own CI writes from a secret. Push notifications play no part in screenshots, so a placeholder
# for the app id is enough when none is present (as for Storefront).
android_firebase_placeholder() {
    local file="$APP_DIR/android/app/google-services.json"
    [[ -f "$file" ]] && return 0
    cat >"$file" <<JSON
{
  "project_info": { "project_number": "000000000000", "project_id": "navigator-screenshots", "storage_bucket": "navigator-screenshots.appspot.com" },
  "client": [
    {
      "client_info": { "mobilesdk_app_id": "1:000000000000:android:0000000000000000", "android_client_info": { "package_name": "${APP_ID}" } },
      "oauth_client": [],
      "api_key": [{ "current_key": "AIzaSyPlaceholderForScreenshotBuilds00000" }],
      "services": { "appinvite_service": { "other_platform_oauth_client": [] } }
    }
  ],
  "configuration_version": "1"
}
JSON
    echo "==> android: placeholder google-services.json (no Firebase config for this build)"
}

build_and_install() {
    case "$PLATFORM" in
        ios)
            # Release for the simulator: the JS is bundled and no signing is needed. arm64 only,
            # the runners' and Apple silicon's simulators.
            if [[ "$PHASE" != run ]]; then
                local log="${BUILDS}/navigator-xcodebuild.log"
                mkdir -p "$BUILDS"
                if ! (cd "$APP_DIR/ios" && xcodebuild \
                    -workspace NavigatorApp.xcworkspace -scheme NavigatorApp \
                    -configuration Release -sdk iphonesimulator \
                    -destination 'generic/platform=iOS Simulator' \
                    -derivedDataPath build CODE_SIGNING_ALLOWED=NO ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \
                    -showBuildTimingSummary build >"$log" 2>&1); then
                    grep -E 'error:|\*\* BUILD FAILED' "$log" | head -n 20
                    tail -n 20 "$log"
                    return 1
                fi
                sed -n '/Build Timing Summary/,/BUILD SUCCEEDED/p' "$log" | head -n 25
                local app
                app="$(find "$APP_DIR/ios/build/Build/Products/Release-iphonesimulator" -maxdepth 1 -name 'NavigatorApp.app' | head -n1)"
                rm -rf "$BUILDS/navigator.app"
                cp -R "$app" "$BUILDS/navigator.app" || return 1
            fi
            if [[ "$PHASE" != build ]]; then
                xcrun simctl uninstall "${SIMULATOR_ID:?set SIMULATOR_ID}" "$APP_ID" >/dev/null 2>&1 || true
                xcrun simctl install "$SIMULATOR_ID" "$BUILDS/navigator.app" || return 1
            fi
            ;;
        android)
            # Release signed with the repository's debug keystore: bundled JS, installable on an
            # emulator. The app's Gradle refuses a release build without an upload key, and reads
            # one from the environment, so the debug key is handed over that way. One ABI, the
            # emulator's.
            if [[ "$PHASE" != run ]]; then
                android_firebase_placeholder
                (cd "$APP_DIR/android" && \
                    ANDROID_NAVIGATOR_APP_UPLOAD_STORE_FILE="$APP_DIR/android/app/debug.keystore" \
                    ANDROID_NAVIGATOR_APP_UPLOAD_STORE_PASSWORD=android \
                    ANDROID_NAVIGATOR_APP_UPLOAD_KEY_ALIAS=androiddebugkey \
                    ANDROID_NAVIGATOR_APP_UPLOAD_KEY_PASSWORD=android \
                    ./gradlew --quiet assembleRelease -PreactNativeArchitectures=x86_64) || return 1
                mkdir -p "$BUILDS"
                cp "$APP_DIR/android/app/build/outputs/apk/release/app-release.apk" "$BUILDS/navigator.apk" || return 1
            fi
            if [[ "$PHASE" != build ]]; then
                adb uninstall "$APP_ID" >/dev/null 2>&1 || true
                adb install -r "$BUILDS/navigator.apk" || return 1
                # What a driver does when the app asks: let it run in the background. Otherwise
                # Home leads with "The phone pauses the app to save battery" (a real check, true
                # of a fresh emulator), over the screenshots.
                adb shell dumpsys deviceidle whitelist +"$APP_ID" >/dev/null || true
            fi
            ;;
    esac
}

appearance() {
    case "$PLATFORM" in
        ios) xcrun simctl ui "$SIMULATOR_ID" appearance "$1" ;;
        android) adb shell cmd uimode night "$([[ $1 == dark ]] && echo yes || echo no)" >/dev/null ;;
    esac
}

if [[ "$PHASE" != run ]]; then
    ./scripts/mobile/navigator-app-env.sh "$APP_DIR" "$URL"
fi
if ! build_and_install; then
    echo "navigator: build failed" >>"$FAILURES"
    cat "$FAILURES"
    exit 1
fi
if [[ "$PHASE" == build ]]; then
    echo "==> ${PLATFORM}: build in ${BUILDS#"$ROOT"/}"
    exit 0
fi

FLOWS=(01-sign-in 02-jobs 03-chat 04-vehicle 05-reports 06-account 07-incoming-offer)
# Flows that start the app afresh and sign in themselves: a retry can start from one of these
# instead of from the beginning.
SELF_STARTING=(01-sign-in 07-incoming-offer)

# The emulator's own apps can hang on a busy runner and cover the app with a dialog; see
# android-anr-watcher.sh.
if [[ "$PLATFORM" == android ]]; then
    ./scripts/mobile/android-anr-watcher.sh "$APP_ID" &
    WATCHER=$!
    trap 'kill "$WATCHER" 2>/dev/null || true' EXIT
fi

# Maestro's iOS driver can die mid-flow ("Request for viewHierarchy failed, code: 500") and leave
# the maestro process alive and waiting forever, so a flow gets FLOW_TIMEOUT seconds; then it and
# everything it started are killed and the flow counts as failed, which the theme's retry handles.
FLOW_TIMEOUT="${FLOW_TIMEOUT:-900}"
kill_tree() {
    local child
    for child in $(pgrep -P "$1" 2>/dev/null); do kill_tree "$child"; done
    kill -TERM "$1" 2>/dev/null || true
}
with_timeout() {
    local seconds="$1"; shift
    "$@" &
    local pid=$!
    ( sleep "$seconds"; echo "::warning::killed after ${seconds}s: Maestro stopped responding" >&2; kill_tree "$pid"; sleep 10; kill -KILL "$pid" 2>/dev/null ) &
    local watchdog=$!
    local status=0
    wait "$pid" || status=$?
    kill_tree "$watchdog"
    wait "$watchdog" 2>/dev/null || true
    return "$status"
}

maestro_flow() {
    local flow="$1" suffix="$2" shots="$3" debug="$4"
    (cd "$shots" && maestro test --test-output-dir "$debug" "$APP_DIR/.maestro/screenshots/${flow}.yaml" \
        -e "APP_ID=${APP_ID}" \
        -e "SHOT_SUFFIX=${suffix}" \
        -e "LATITUDE=${FLOW_LAT}" \
        -e "LONGITUDE=${FLOW_LNG}" \
        -e "DRIVER_EMAIL=$(fixture driver_email '')" \
        -e "DRIVER_PASSWORD=${NAVIGATOR_DRIVER_PASSWORD:-}" \
        -e "ROUTE_ORDER=$(fixture route_order '')" \
        -e "OFFER_ORDER=$(fixture offer_order '')" \
        -e "DISPATCH_CHAT=$(fixture dispatch_chat '')" \
        -e "FUEL_REPORT=$(fixture fuel_report '')" \
        -e "ISSUE=$(fixture issue '')" \
        -e "INSPECTION_FORM=$(fixture inspection_form '')" \
        -e "INSPECTION_FAILED=$(fixture inspection_failed '')" \
        -e "OFFER_DRIVER_EMAIL=$(fixture offer_driver_email '')" \
        -e "OFFER_DRIVER_ID=$(fixture offer_driver id '')" \
        -e "INCOMING_PICKUP=$(fixture incoming_pickup '')" \
        -e "INCOMING_DROPOFF=$(fixture incoming_dropoff '')" \
        -e "API_URL=${URL}" \
        -e "API_KEY=$(fixture api_key '')")
}

run_flow() {
    local flow="$1" theme="$2" suffix="$3" shots="$4"
    local debug="${OUT}/debug/${theme}/${flow}"
    mkdir -p "$debug"
    FLOW_LAT="$LAT" FLOW_LNG="$LNG"
    if [[ "$flow" == 07-incoming-offer ]]; then
        FLOW_LAT="$OFFER_LAT" FLOW_LNG="$OFFER_LNG"
    fi
    # The emulator's own GPS at the driver as well as Maestro's setLocation, as for Passenger:
    # the issue form needs a position fix, and the offer is listed by distance from it.
    if [[ "$PLATFORM" == android ]]; then
        adb emu geo fix "$FLOW_LNG" "$FLOW_LAT" >/dev/null 2>&1 || true
    fi
    # Where takeScreenshot writes has moved between Maestro versions, so run in SHOTS with SHOTS
    # as the output directory and collect by name from anywhere it may have landed.
    if with_timeout "$FLOW_TIMEOUT" maestro_flow "$flow" "$suffix" "$shots" "$debug"; then
        # takeScreenshot may write into the output directory: keep the shots, drop the rest.
        find "$debug" -name 'navigator-app-*.png' -exec mv {} "$shots/" \; 2>/dev/null || true
        rm -rf "$debug"
        return 0
    fi
    find "$debug" -name 'navigator-app-*.png' -exec mv {} "$shots/" \; 2>/dev/null || true
    return 1
}

for THEME in "${THEMES[@]}"; do
    appearance "$THEME"
    SUFFIX=""
    [[ "$THEME" == light ]] && SUFFIX="-light"
    SHOTS="$(mktemp -d)"
    touch "$SHOTS/.start"

    # One retry for the whole theme, from a fresh start: the first launch after an install
    # sometimes loses the driver (iOS "driver not ready in time") or a tap.
    START=0
    for ATTEMPT in 1 2; do
        FAILED=""
        for FLOW in "${FLOWS[@]:$START}"; do
            echo "==> ${PLATFORM} (${THEME}): ${FLOW}"
            STARTED=$SECONDS
            if ! run_flow "$FLOW" "$THEME" "$SUFFIX" "$SHOTS"; then
                # Over in seconds, before a step ran: Maestro lost the device, not the app, which
                # is still where the flow starts from. Once more in place.
                if (( SECONDS - STARTED < 20 )); then
                    echo "==> ${FLOW} stopped before it began; again in place"
                    run_flow "$FLOW" "$THEME" "$SUFFIX" "$SHOTS" && continue
                fi
                FAILED="$FLOW"
                break
            fi
        done
        [[ -z "$FAILED" ]] && break
        echo "==> ${THEME}: attempt ${ATTEMPT} stopped at ${FAILED}"
        START=0
        for i in "${!FLOWS[@]}"; do
            if [[ "${FLOWS[$i]}" == "$FAILED" && " ${SELF_STARTING[*]} " == *" $FAILED "* ]]; then
                START=$i
            fi
        done
    done
    [[ -n "$FAILED" ]] && echo "${THEME}: stopped at ${FAILED}; partial screenshots kept" >>"$FAILURES"

    find "$SHOTS" "${OUT}/debug" "$APP_DIR/.maestro" "$HOME/.maestro/tests" -name 'navigator-app-*.png' -newer "$SHOTS/.start" -exec mv {} "$OUT/" \; 2>/dev/null || true
    rm -rf "$SHOTS"
done

COUNT="$(find "$OUT" -maxdepth 1 -name 'navigator-app-*.png' | wc -l | tr -d ' ')"
echo "==> ${PLATFORM}: ${COUNT} screenshots in ${OUT#"$ROOT"/}"
if [[ -s "$FAILURES" ]]; then
    echo "::warning::Some ${PLATFORM} flows failed:"
    cat "$FAILURES"
fi
