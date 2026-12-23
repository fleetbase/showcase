<p align="center">
  <a href="https://fleetbase.io">
    <img src="https://user-images.githubusercontent.com/58805033/191936702-fed04b0f-7966-4041-96d0-95e27bf98248.png" alt="Fleetbase logo" width="400">
  </a>
</p>

<h1 align="center">Fleetbase Showcase</h1>

<p align="center">
  <a href="LICENSE.md"><img src="https://img.shields.io/github/license/fleetbase/showcase" alt="License: AGPL-3.0"></a>
  <a href="https://github.com/fleetbase/showcase/actions/workflows/screenshots.yml"><img src="https://github.com/fleetbase/showcase/actions/workflows/screenshots.yml/badge.svg" alt="Console Screenshots"></a>
  <a href="https://github.com/fleetbase/showcase/actions/workflows/storefront-app-screenshots.yml"><img src="https://github.com/fleetbase/showcase/actions/workflows/storefront-app-screenshots.yml/badge.svg" alt="Storefront app screenshots"></a>
  <a href="https://github.com/fleetbase/showcase/actions/workflows/passenger-app-screenshots.yml"><img src="https://github.com/fleetbase/showcase/actions/workflows/passenger-app-screenshots.yml/badge.svg" alt="Passenger app screenshots"></a>
  <a href="https://github.com/fleetbase/showcase/actions/workflows/navigator-app-screenshots.yml"><img src="https://github.com/fleetbase/showcase/actions/workflows/navigator-app-screenshots.yml/badge.svg" alt="Navigator app screenshots"></a>
  <a href="https://github.com/fleetbase/fleetbase/releases"><img src="https://img.shields.io/github/v/release/fleetbase/fleetbase?label=fleetbase" alt="Latest Fleetbase release"></a>
  <a href="https://discord.gg/V7RVWRQ2Wm"><img src="https://img.shields.io/discord/699834923032248430?logo=discord&label=Discord" alt="Discord"></a>
</p>

<p align="center">
  <strong>The screenshot pipeline behind <a href="https://fleetbase.io">fleetbase.io</a></strong>
  <br>
  <a href="https://github.com/fleetbase/fleetbase">Fleetbase</a>
  ·
  <a href="https://www.fleetbase.io/docs">Documentation</a>
  ·
  <a href="https://github.com/fleetbase/storefront-app">Storefront app</a>
  ·
  <a href="https://fleetbase.github.io/showcase/">Latest screenshots</a>
</p>

---

Every product screenshot on [fleetbase.io](https://fleetbase.io) and in the Fleetbase
documentation comes from here. On each Fleetbase release, this repository boots that release
**from its published Docker images**, seeds a fictional demo company, captures the console in
dark and light, and proposes only the screenshots that actually changed as a pull request to
the website. The same seeded stack drives the [Storefront app](https://github.com/fleetbase/storefront-app)
on an iOS Simulator and an Android Emulator.

It is published as a working reference: how to run Fleetbase from the official images, how to
seed it with realistic data, and how to make screenshots of a web app reproducible enough to
automate. It is not a supported product, and most people will want
[Fleetbase itself](https://github.com/fleetbase/fleetbase).

- **Real releases, nothing built:** every image is pinned to the release tag, so a screenshot shows exactly what that version ships.
- **Fictional, deterministic data:** fixed names, places and timestamps (a logistics company in Singapore), with no Faker and no random ids, so two runs produce the same pixels.
- **Two gates before publishing:** a DOM hash and a pixel comparison, so a pull request only carries screens that really changed.
- **Dark and light:** every screen in both themes, named by one rule ([NAMING.md](NAMING.md)).

**Browse the latest screenshots:** [the console](https://fleetbase.github.io/showcase/console/),
area by area, and [the Storefront app](https://fleetbase.github.io/showcase/storefront-app/) on
iOS and Android, each in dark and light and from the most recent run.

## How it works

```
fleetbase/fleetbase release vX.Y.Z
  └─ publishes fleetbase-console:vX.Y.Z and fleetbase-api:vX.Y.Z
     └─ repository_dispatch → this repository
          │
          boot the published images behind one proxy on http://localhost
          → provision → seed → capture (Playwright) → compare → pull request on fleetbase.io
```

It lives apart from the main repository so that demo data and marketing tooling stay out of
the product, and so the same pipeline can also capture extensions that are not part of the
open-source monorepo.

## Quick start

You need Docker and Node 22. The console image is amd64-only, so on Apple silicon it runs
under emulation (see [caveats](#running-locally-caveats)).

```bash
RELEASE_TAG=v0.7.74 ./scripts/up.sh
```

```bash
./scripts/provision.sh
```

```bash
SHOWCASE_PASSWORD='ShowcaseDemo1!' ./scripts/seed.sh
```

```bash
cd capture && npm ci && npx playwright install chromium && cd ..
```

```bash
SHOWCASE_PASSWORD='ShowcaseDemo1!' ./scripts/capture.sh iam
```

`SHOWCASE_PASSWORD` is the password of the seeded demo users on your local stack; pick any.
The console is then on [http://localhost](http://localhost), and the screenshots land in
`capture/out/`.

Always capture through `scripts/capture.sh` rather than calling the capture package directly.
It enforces an order that matters: authenticate, freeze server-side timestamps, then capture
with the token already in hand. A login performed *inside* the capture writes `last_login`,
which the IAM users screen renders, so the file would differ on every run. With the login
inside, 6 of 8 files were byte-identical across two runs; with this order, 8 of 8 are.

## GitHub Actions

| Workflow | What it does | Trigger |
| --- | --- | --- |
| [Console Screenshots](.github/workflows/screenshots.yml) | Captures the console areas you choose (`iam`, `fleet-ops`, `admin`, `general`, `developers`, `ledger`, `pallet`, `extensions`, `storefront`) and uploads them as an artifact. | Fleetbase release (`repository_dispatch: fleetbase-release`) or by hand |
| [Storefront app screenshots](.github/workflows/storefront-app-screenshots.yml) | Captures the Storefront app on iOS and Android, per edition, in dark and light, and uploads a review gallery. | Storefront app release (`repository_dispatch: storefront-app-release`) or by hand |
| [Passenger app screenshots](.github/workflows/passenger-app-screenshots.yml) | Captures the Passenger app on iOS and Android through a whole trip, in dark and light, and uploads a review gallery. | By hand (`repository_dispatch: passenger-app-release` once passenger-app sends it) |
| [Navigator app screenshots](.github/workflows/navigator-app-screenshots.yml) | Captures the Navigator driver app (v3) on iOS and Android through a seeded driver's day, in dark and light, and uploads a review gallery. | By hand (`repository_dispatch: navigator-app-release` once navigator-app sends it) |

Each run also uploads a review gallery (`console-gallery`, `storefront-app-gallery`), and
[Publish gallery](.github/workflows/publish-gallery.yml) puts the newest of each from main on
[GitHub Pages](https://fleetbase.github.io/showcase/).

Both open a pull request on fleetbase.io only when asked to: the `open_pr` input, or
`OPEN_PR_ON_RELEASE=true` for release runs. A plain run only produces images to look at.

Secrets: `SHOWCASE_PASSWORD` (required), `FLEETBASE_IO_TOKEN` (only for `open_pr`),
`PASSENGER_APP_TOKEN` (the Passenger app's checkout while that repository is private), and the
optional map and payment keys described below.

Prefer the workflows over a local run for anything you intend to publish: the runners are
amd64, and their fonts render the way the published screenshots do.

## Things that will surprise you

**1. Everything is on port 80, and that is not negotiable.** The published console image is
built `ENVIRONMENT=production`, so `API_HOST` is empty and `disableRuntimeConfig` is true: it
never fetches `/fleetbase.config.json`, even though the image ships one, so mounting a config
over it does nothing. `@fleetbase/ember-core`'s fetch service then falls back to
`` `${window.location.protocol}//${window.location.hostname}` ``, **dropping the port**. The
API therefore has to answer on the same origin on the default port, which is what
`docker/caddy/Caddyfile` is for. It is also how a real deployment is shaped, so the screenshots
are more faithful this way, not less.

**2. Some prefixes are both a console route and an API route.** `/storefront/int/v1/dashboard`
is the API; `/storefront/products` is the console. The same goes for `ledger`, `valhalla`,
`vroom`, `customer-portal`, `ai` and `oauth`. The proxy's `@api` matcher is ordered
accordingly.

Get this wrong and nothing looks broken: an unclaimed API path falls through to the console,
which answers `200 text/html` for anything, the app fails to parse JSON, and the screen renders
as an empty table that screenshots perfectly. Two guards exist because of this:
`scripts/assert-routes.sh` diffs the matcher against `php artisan route:list` at provision
time, and the capture fails any entry whose `/int/` request comes back as HTML.

**3. The theme comes from the server, not the browser.** Playwright's `colorScheme` does
nothing on its own: `GET int/v1/settings/branding` returns `brand.default_theme` (`"dark"` on a
stock install) and the console applies it over `prefers-color-scheme`. The one lever that wins
is the persisted user option at `<user uuid>:theme` in the `@fleetbase/storage:user-options`
bucket, which is why the capture fetches the uuid from `auth/session` before the browser
starts. Discovering it after boot is a race that silently leaves every capture on the brand
theme.

**4. An empty table still renders a row.** It has the class `next-table-empty-state-row`, so a
plain `tbody tr` selector matches it, and an `expectRows` check of `min: 1` would pass on a
table with no data. The manifests' `TABLE_ROW` excludes it. That is the difference between
"the seeder failed" and "we published a picture of an empty state".

**5. Two shells, one set of file names.** v0.10.0 replaced the console's sidebar layout with
the window UI: a dock of modules, windows over a shared live map, a taskbar of workspace tabs,
record sheets and flyouts. The capture detects which shell booted (`.fb-canvas` is the window
UI) and runs only the entries meant for it: an entry with `shell: 'classic'` or
`shell: 'canvas'` runs on that shell alone, one without runs on both and picks its steps with
`inCanvas(page)`. A screen both shells have keeps one file name, so a v0.10 run replaces the
old picture rather than adding a second one. The taskbar's workspaces are answered from a
fixture (`capture/src/workspace.mjs`) and never written back, so every screen shows the same
tabs whatever ran before it.

**6. The API's clock is frozen too, but only during the capture.** The browser runs at the
fixture date (2026-01-20 08:00 in Singapore), and a lot of what the console shows is worked out
by the API from its own "now": how many days late a purchase order is, which lots have expired,
an order's "Done by", a dashboard's last-seven-days chart. Left on the real clock those read
"332 days late" and an empty chart, and change on every run. `scripts/capture.sh` writes the
fixture instant to `storage/app/.showcase-clock` and reloads Octane; `docker/api/clock.php`,
prepended to every PHP script in the API container, then pins Carbon's "now" to it. The file is
removed when the capture ends, so provisioning and seeding run on the real clock.

**7. Records open over their list.** In the window UI a record loaded from its own URL gets a
window of its own on the left half of the screen, with nothing beside it. An entry's `over`
names the page to load first (`over: '/ledger/billing/invoices'`, or several in order); the
record is then opened inside the running console and lands as a sheet over the table, as a click
on its row does. A window that does not fill the screen fails the entry, unless the entry says
`snapped: true` because that is the picture (the Orchestrator docked beside the map).

## Capturing a release that is not published yet

`SKIP_PULL=1` makes `scripts/up.sh` use local images for `RELEASE_TAG` instead of pulling
them (the proxy, registry stand-in, socket, cache and database are still pulled). Build
`fleetbase/fleetbase-console:<tag>` and `fleetbase/fleetbase-api:<tag>` from the release
branch first, then:

```bash
SKIP_PULL=1 RELEASE_TAG=v0.10.0-preview ./scripts/up.sh
```

CI never does this: the workflow always boots published release tags.

## Repository layout

| Path | What |
| --- | --- |
| `docker-compose.yml` | The stack. Every image is pinned to `${RELEASE_TAG}`; nothing is built. |
| `docker/caddy/Caddyfile` | The single-origin proxy and its ordered path map. |
| `docker/api/` | The API's capture-time clock: `clock.php`, prepended by `showcase-clock.ini`. See surprise 6. |
| `docker/registry/server.mjs` | A stand-in for the Registry Service, which the Extensions screens read from. See [Extensions](#extensions). |
| `docker/routing/server.mjs` | A stand-in for an OSRM server, answering the API from recorded road routes. See [Road routes](#road-routes). |
| `scripts/` | `up` → `provision` → `seed` → `capture`, plus `assert-routes`, `freeze-timestamps` and `record-routes`. |
| `scripts/mobile/` | The mobile app captures: tunnel, fixtures, app `.env`, build and Maestro run, for Storefront, (`passenger-*`) Passenger, whose driver actor is `passenger-driver.py`, and (`navigator-*`) Navigator. |
| `seeders/` | The demo data, bind-mounted into the API container as `Database\Seeders\Showcase\`. |
| `capture/` | The Playwright capture package, its manifests (one per console area), the compare and the galleries. |
| [`COVERAGE.md`](COVERAGE.md) | Which fleetbase.io screenshots are generated here, and which are not yet. |
| [`NAMING.md`](NAMING.md) | How every published file is named. |

## Seeders

They are bind-mounted to `/fleetbase/api/database/seeders/Showcase`, which is already inside
the image's `Database\Seeders\` PSR-4 prefix, so there is no autoload surgery and editing one
is a file save rather than a rebuild. `scripts/seed.sh` re-dumps the autoloader anyway, which
is what makes *adding* a class work.

Areas share tables (users, most notably), so each tags its own rows
(`seeders/*/Concerns/BelongsTo*.php`); otherwise one area's purge would delete another's.

`seeders/Concerns/SeedsShowcaseData.php` is a deliberate fork of Fleet-Ops' `SeedsTestingData`.
It has to be: that trait declares `SEED_NAME` as a **constant**, and PHP rejects a class that
redeclares a trait constant with a different value, so a showcase seeder using it would tag
its rows `fleetops-testing` and be purged by Fleet-Ops' own seeder.

There is no Faker: the published API image is installed `--no-dev`, and fixed values are what
determinism wants anyway. The people and companies in the seed data are fictional; the
places are real Singapore locations.

## Road routes

Fleet-Ops gets route lines from a routing engine, and none works without a key or a server of
your own: a new organization is on Fleetbase's hosted Valhalla, which refuses a request without
a key, and the API will not send its traffic to the public OSRM demo server. Without an engine
the order details draw no route, and the tracking page joins the stops with straight lines.

So the seeded organization uses OSRM, and the `routing` service answers for one:

| Piece | What it does |
| --- | --- |
| `seeders/FleetOps/data/routes.json` | One OSRM answer per leg between seeded coordinates, fetched once (© OpenStreetMap contributors, ODbL). |
| `docker/routing/server.mjs` | The API's `OSRM_HOST` (`osrm.example.com` in the stack, the name the Routing settings print). Serves routes and tables from that file, never from the network. |
| `seeders/FleetOps/Concerns/DrivesRecordedRoads.php` | Lets the seeders put drivers on those roads and plan the day with their durations. |
| `capture/src/tiles.mjs` | Answers the browser's own OSRM requests from the capture's cache. |

One leg missing is enough to turn every line straight: Fleet-Ops stops asking an engine that
failed for two minutes. After changing seeded coordinates or adding stops, reseed (it warns
about missing legs), then:

```bash
./scripts/record-routes.sh
```

with no arguments it records what the stand-in was asked for and lacked.

## Extensions

From Fleetbase v0.9.0 (registry-bridge 0.3.0) the Extensions screens do not read a catalogue
from the instance's database. The API asks the [Registry Service](https://github.com/fleetbase/registry)
for it, and for what the instance has installed and bought. So this area is seeded differently
from the others:

| Piece | What it does |
| --- | --- |
| `seeders/Extensions/catalog.json` | The catalogue: 24 extensions in 9 categories, with prices, versions, highlights, setup steps and which are installed or bought. The one file to edit. |
| `docker/registry/server.mjs` | The `registry` service in the stack. It answers the API's Registry Service requests from `catalog.json`, in the service's own response shapes. It keeps no state. |
| `seeders/Extensions/RegistryServiceSeeder.php` | Registers the instance with the stand-in, the way an admin does from Registry Config, and records the installed extensions with their auto-update policies. |
| `seeders/Extensions/media/` | Icons and screenshots, served to the browser at `/showcase-registry/` by the proxy. |

The real service is not booted because it publishes no image, and seeding it would mean
writing its internal tables from here. The screens only need its answers.

The catalogue mixes extensions that exist (flespi, Samsara, LocoNav, Lalamove) with
integrations that are planned and not released (Shopify, Uber Direct, QuickBooks and others),
and a few invented third-party publishers. It is demo data, like the rest of the seed.

It has no core modules. Fleet-Ops, Storefront, Ledger, Customer Portal, Pallet, AI, Valhalla
and VROOM ship with Fleetbase and are not installed from the registry, so they are not listed
there; a test keeps them out.

To add or change an extension, edit `catalog.json`, then draw its icon:

```bash
npm install --prefix /tmp/fa @fortawesome/free-solid-svg-icons@6
```

```bash
node seeders/Extensions/build-icons.mjs /tmp/fa/node_modules/@fortawesome/free-solid-svg-icons
```

`capture/test/extensions.test.mjs` checks that the catalogue, the stand-in and the manifest
still agree (every extension has its icon, every captured screen has the data it is named for):

```bash
cd capture && node --test test/extensions.test.mjs
```

On releases before v0.9.0 `ExtensionsSeeder` runs `MarketplaceSeeder` instead, which writes the
old marketplace tables, and the manifest captures the old screens. Both sets are gated on the
registry-bridge version the console reports.

## Storefront app screenshots (iOS and Android)

`.github/workflows/storefront-app-screenshots.yml` captures the Storefront mobile app on the iOS Simulator (iPhone 16 Pro Max, 1320×2868) and the Android Emulator (Pixel 7 Pro), against the same seeded release stack, and proposes the changed images under `public/images/screenshots/storefront-app/{ios,android}/` on fleetbase.io.

- **The flows live in the app**, in [`storefront-app/.maestro/screenshots`](https://github.com/fleetbase/storefront-app/tree/main/.maestro/screenshots), so a screen and the flow that walks through it change in the same pull request. This repo provides the stack, the build settings and the publishing.
- **Trigger:** storefront-app's release workflow sends `repository_dispatch` `storefront-app-release` with the tag; or run it by hand with `app_ref`, `release_tag`, `platforms`, `themes` (e.g. `light` for a light-only run) and `open_pr`. Release runs open the pull request when `OPEN_PR_ON_RELEASE` is `true`, as for the console.
- **How the devices reach the stack:** iOS only runs on macOS, macOS runners can't run the Docker stack, and iOS only allows HTTPS to unknown hosts. So the stack job opens a `cloudflared` quick tunnel (`scripts/mobile/tunnel.sh`) and starts the stack with it as `APP_URL`, so image URLs resolve too. The captures run in parallel jobs, one per platform and edition: Android on an emulator (Ubuntu, KVM), iOS on the simulator (macOS). They hand over through artifacts (`mobile-stack`, encrypted with `SHOWCASE_PASSWORD` and the run id, and `done-<platform>-<edition>`), because job outputs only arrive once a job has finished, and the gallery and publish jobs merge the editions' outputs (`scripts/mobile/merge-captures.sh`).
- **What the app is built with:** `scripts/mobile/fixtures.sh` reads the seeded store and network keys, the SDK key, the store and food-truck coordinates and the review customer from the database (`scripts/mobile-fixtures.php`), and `scripts/mobile/app-env.sh` writes the app's `.env` per edition: store, network, food trucks and a Network's food trucks (`HOME_SCREEN=foodTrucks` with the store or network key). For the trucks homes the customer is placed inside the truck's zone. Besides the store's truck, the Storefront seeder gives the network member store Rochor Noodle House a truck (van GBB-1010), so the Network edition has trucks too. Each edition is its own Release build, because the values are compiled in, which is why each edition gets a job of its own. iOS builds arm64 only, and CocoaPods resolves through its CDN instead of cloning the Specs repository the app's Podfile names.
- **Signing in:** the real flow, with Storefront's review-account bypass. Each run generates a code, starts the stack with `STOREFRONT_BYPASS_VERIFICATION_CODE` and `STOREFRONT_REVIEW_ACCOUNTS=+6591000201` (the seeded customer Ava Chen, who has order history and an order in progress at the store and in the Network, so both editions capture account, orders and checkout), and passes both to the flow.
- **Determinism:** fixed devices and locale, status bar overrides on both platforms (9:41, full battery), animations off on Android, seeded timestamps. Map tiles still vary slightly; the pixel gate absorbs that. There is no DOM on a phone, so the compare is pixels-only.
- **Review:** every run uploads `storefront-app-gallery`, and runs on main publish it to [GitHub Pages](https://fleetbase.github.io/showcase/storefront-app/) (`.github/workflows/publish-gallery.yml`). It shows every expected screen side by side (iOS and Android, dark and light), with gaps marked and failed flows listed (`capture/bin/gallery-mobile.mjs`, screen list in `capture/src/storefront-app-screens.mjs`). A run goes red when any flow stopped early.
- **Output:** `capture/out/storefront-app/<platform>/*.png`, encoded to lossless WebP by `capture/bin/encode-mobile.mjs` (the existing app screenshots are lossless). Dark is unsuffixed, light is `-light`, names follow [NAMING.md](NAMING.md).

Optional secrets: `STOREFRONT_APP_GOOGLE_MAPS_API_KEY` (Android map tiles: a key with the Maps SDK for Android enabled for package `com.storefront.app` and the React Native debug signing SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`; falls back to `GOOGLE_MAPS_API_KEY`), and the org's `STRIPE_TEST_KEY` / `STRIPE_TEST_SECRET` (secrets or variables): the seeded Stripe gateways get the test keys and the app is built with the publishable one, so checkout creates a real test payment.

Locally, with a booted simulator and `maestro` installed:

```bash
URL="$(./scripts/mobile/tunnel.sh)"
APP_URL="$URL" STOREFRONT_BYPASS_VERIFICATION_CODE=123456 STOREFRONT_REVIEW_ACCOUNTS=+6591000201 ./scripts/up.sh
./scripts/provision.sh && SHOWCASE_PASSWORD='…' ./scripts/seed.sh && ./scripts/mobile/fixtures.sh
SIMULATOR_ID=<udid> STOREFRONT_BYPASS_VERIFICATION_CODE=123456 ./scripts/mobile/capture.sh ios ../storefront-app "$URL" store
```

## Passenger app screenshots (iOS and Android)

`.github/workflows/passenger-app-screenshots.yml` captures the [Passenger app](https://github.com/fleetbase/passenger-app), the white-label rider app on Fleet-Ops, on the same devices as the Storefront app, and proposes the changed images under `public/images/screenshots/passenger-app/{ios,android}/` on fleetbase.io when `open_pr` is set. It is run by hand for now (`app_ref`, `release_tag`, `platforms`, `themes`, `open_pr`).

- **The flows live in the app**, in `passenger-app/.maestro/screenshots`, seven of them in order: sign-in and home, the account screens, booking up to "Finding your driver", then one per step of the trip (on the way, arrived, in progress, the fare and the rating).
- **A driver plays the other half of the trip.** Between flows, `scripts/mobile/passenger-driver.py` takes the rider's request through the Fleetbase API, the way Navigator would: it accepts as whichever seeded driver holds the offer (sequential dispatch offers one driver at a time), moves the car, and advances the order through `started → arrived → in_progress → completed`. After the rating it deletes the trip, so the light run's history is the same as the dark run's.
- **The data:** `./scripts/seed.sh organization`, `developers` (the API key) and `passenger` (seeders/Passenger), and nothing else. Passenger is not part of `all`, because online drivers in the CBD would change the console's Fleet-Ops screens; the other areas are left out of this run because their delivery service rates would show as car classes (Fleet-Ops quotes every rate the company has). It makes the company's `passenger` order config from Fleet-Ops' template if the release has not already (it does from Fleet-Ops v0.7.2), with the offer timeout raised to the 120-second maximum so a slow runner can photograph the search first; Standard (sedans) and XL (MPVs) service rates priced from the trip's distance and time; drivers online around Marina Bay Sands; and the rider Sophie Lim (`+6591000301`) with saved Home and Work places and five past trips.
- **Signing in:** the real flow. Each run generates a code and starts the stack with `FLEETOPS_CUSTOMER_VERIFICATION_BYPASS_CODE` and `FLEETOPS_CUSTOMER_REVIEW_ACCOUNTS=+6591000301`, Fleet-Ops' review-account bypass for its customer API.
- **What the app is built with:** `scripts/mobile/passenger-fixtures.sh` reads the API key (the Developers area's "Production Backend"), the order config, the rider, the pickup and the online drivers from the database (`scripts/passenger-fixtures.php`), and `scripts/mobile/passenger-app-env.sh` writes the app's `.env`: `FLEETBASE_HOST` (the tunnel), `FLEETBASE_API_KEY`, `FLEETBASE_ORDER_CONFIG=passenger`, and for Android `GOOGLE_MAPS_API_KEY` (the `PASSENGER_APP_GOOGLE_MAPS_API_KEY` secret, or Storefront's `STOREFRONT_APP_GOOGLE_MAPS_API_KEY` when it is not set). iOS draws Apple Maps and needs no key.
- **Private repository:** until passenger-app is public, its checkout uses `PASSENGER_APP_TOKEN`, a fine-grained token with read access to the contents of `fleetbase/passenger-app`. This repository is public, so a run's artifacts (the gallery included) can be downloaded by anyone signed in to GitHub; run it once the app is ready to be seen.
- **Review:** every run uploads `passenger-app-gallery` (`capture/bin/gallery-mobile.mjs --app passenger-app`, screen list in `capture/src/passenger-app-screens.mjs`). It is not published to GitHub Pages yet.
- **Output:** `capture/out/passenger-app/<platform>/*.png`, encoded to lossless WebP by `capture/bin/encode-mobile.mjs`. Names follow [NAMING.md](NAMING.md).
- **Not fixed between runs:** the final fare (`passenger-app-fare-details`) is repriced from the trip the driver actually made, so its amount moves by a few cents, and the pixel gate will propose it on most runs. The pickup reads "Current location" unless the stack has a Google Maps key to name it from its coordinates.

Locally, with a simulator booted and the stack seeded with those three areas. On a busy machine, `docker compose stop scheduler` first: its scheduled jobs can slow the API enough for the flows' waits to run out, and the capture doesn't need them.

```bash
./scripts/mobile/passenger-fixtures.sh
```

```bash
SIMULATOR_ID=booted PASSENGER_VERIFICATION_CODE=<the code the stack was started with> ./scripts/mobile/passenger-capture.sh ios ../passenger-app http://localhost
```

## Navigator app screenshots (iOS and Android)

`.github/workflows/navigator-app-screenshots.yml` captures the [Navigator app](https://github.com/fleetbase/navigator-app), the Fleet-Ops driver app, v3 (`NAVIGATOR_V3=true`), on the same devices as the Storefront and Passenger apps, and proposes the changed images under `public/images/screenshots/navigator-app/{ios,android}/` on fleetbase.io when `open_pr` is set. It is run by hand for now (`app_ref`, `release_tag`, `platforms`, `themes`, `open_pr`).

- **The flows live in the app**, in `navigator-app/.maestro/screenshots`, six of them in order: sign-in and home; jobs (orders, today's route, the order, its activity, change destination, the next step and its signature, offers); chats; me and the vehicle (profile, my vehicle, inspections, the checklist, a failed check's result); fuel reports and issues (the lists, one of each, a new one of each); earnings and settings.
- **Nothing the flows do reaches the server.** The next step is taken only as far as the signature it asks for, which is closed unsigned, and the new fuel report, issue and inspection are not sent, so the light run sees the same day as the dark run and no actor is needed between flows.
- **The data:** `./scripts/seed.sh organization`, `developers` (the API key) and `navigator` (seeders/Navigator), and nothing else. Navigator is not part of `all`: an online driver and his orders would change the console's Fleet-Ops screens. It seeds the driver Hafiz Rahman (`hafiz.rahman@demo.fleetbase.io`), online since 07:45 near Kallang in a Toyota HiAce, on a pay plan that shows pay; today's orders on real Singapore places, two done, one on the way with its current waypoint and a signature to collect, two this afternoon, one tomorrow, and three from earlier days with their pay; an unassigned job nearby offered to him; a chat with dispatch (with a photo) and one about the order; fuel reports, issues, and a published pre-trip inspection with a passed and a failed check. Times are clock times on the run's own date in Singapore, because the app's day is the phone's: a run that crosses midnight in Singapore sees "today" change under it.
- **Signing in:** email and password. The phone screen is captured, then its password option, because a texted code needs an SMS the stack can't send. Each run generates a password and `scripts/mobile/navigator-fixtures.sh` sets it on the seeded driver (`NAVIGATOR_DRIVER_PASSWORD`).
- **What the app is built with:** `scripts/mobile/navigator-fixtures.sh` reads the API key (the Developers area's "Production Backend"), the driver and the public ids the flows open from the database (`scripts/navigator-fixtures.php`), and `scripts/mobile/navigator-app-env.sh` writes `.env.showcase` in the app, which the build reads through `ENVFILE` (the app's own `.env` is left alone): `NAVIGATOR_V3=true`, `FLEETBASE_HOST` (the tunnel), `FLEETBASE_KEY`, and when set `GOOGLE_MAPS_API_KEY` (the `NAVIGATOR_APP_GOOGLE_MAPS_API_KEY` secret, or Storefront's) and `TRANSISTORSOFT_LICENSE_KEY_ANDROID` (`NAVIGATOR_TRANSISTORSOFT_LICENSE_KEY_ANDROID`). Android is a release build signed with the repository's debug keystore.
- **Review:** every run uploads `navigator-app-gallery` (`capture/bin/gallery-mobile.mjs --app navigator-app`, screen list in `capture/src/navigator-app-screens.mjs`). It is not published to GitHub Pages yet.
- **Output:** `capture/out/navigator-app/<platform>/*.png`, encoded to lossless WebP by `capture/bin/encode-mobile.mjs`. Screens the v2 images on fleetbase.io already show keep their names (see [NAMING.md](NAMING.md) and [COVERAGE.md](COVERAGE.md) for the pages that use them); the v2 images directly under `navigator-app/` are not replaced, so those pages keep showing them until they point at a platform folder.

Locally, with a simulator booted and the stack seeded with those three areas:

```bash
NAVIGATOR_DRIVER_PASSWORD=<a password for this run> ./scripts/mobile/navigator-fixtures.sh
```

```bash
SIMULATOR_ID=booted NAVIGATOR_DRIVER_PASSWORD=<the same password> ./scripts/mobile/navigator-capture.sh ios ../navigator-app http://localhost
```

## Google Maps variants

The console can render its *live operations map* with Google Maps instead of Leaflet
(Fleet-Ops → Settings → Map). With a `GOOGLE_MAPS_API_KEY` in the environment — the
`GOOGLE_MAPS_API_KEY` repository secret in CI, or `GOOGLE_MAPS_API_KEY=… ./scripts/up.sh`
locally — `scripts/capture.sh` runs a second pass after the Leaflet one: it switches the
showcase organization's map provider to Google, captures every manifest entry that declares
`map.google` with a `-google` suffix (`fleet-ops-live-orders-panel-google.webp`,
`…-google-light.webp`), and switches back.

What to know before enabling it:

- Only the live map (orders index, order details, the drawer's position listing and, from
  v0.10.0, the window UI's map backdrop behind Fleet-Ops windows) switches providers.
  Geofence and service-area editors, place pickers and the tracking page are Leaflet-only in
  the engine, so there is nothing to capture for them. The map follows the console theme, so
  the pass yields dark and light variants like every other entry.
- In CI the key is only handed to the run when the repository variable `GOOGLE_MAPS_PASS` is
  `"true"`; set both the `GOOGLE_MAPS_API_KEY` secret and that variable to turn the pass on.
- Restrict the key by HTTP referrer to `http://proxy/*` (the capture container) and
  `http://localhost/*` (a laptop). The key is never written into the image set; the console
  fetches it from the API at runtime.
- Google's terms forbid caching tiles, so this pass hits the network live and its output is
  not byte-stable between runs. `compare.mjs` therefore reports Google captures but does not
  stage them into the fleetbase.io pull request unless run with `--include-google`.
- Keep Google's logo and attribution visible in anything published.

## Running locally: caveats

Output from a native macOS run is visually correct but **not** byte-comparable to CI — CoreText
and FreeType rasterise glyphs differently, so every file would read as changed. For a
comparable run, execute the capture inside `mcr.microsoft.com/playwright:v1.62.1-noble`.

The console image is published **amd64-only** (the API is multi-arch), so it runs under
emulation on Apple silicon — slowly enough that the browser can exceed Playwright's default
30-second navigation timeout. `CAPTURE_NAV_TIMEOUT_MS` raises it; the default here is already
120s for that reason. If a local capture is painful, run the workflow instead.

The capture package needs **Node 22** (`engines` says so). Node 18 cannot expand the glob in the
test script and cannot load the bundled sharp binary, and the failure looks like missing test
files rather than a wrong runtime.

If your own Fleetbase dev stack already owns port 38000, set `WSS_PORT` to something else. You
lose the realtime screens — the console has `38000` compiled in — but everything else captures.

## Contributing

Issues and pull requests are welcome, particularly for seed data that makes a screen look more
like real use, and for determinism fixes. This repository serves the Fleetbase website first,
so changes that would alter published screenshots are reviewed with that in mind. For
Fleetbase itself, head to the [main repository](https://github.com/fleetbase/fleetbase) and
its [Discord](https://discord.gg/V7RVWRQ2Wm).

## Security

Please report security issues privately; see [SECURITY.md](SECURITY.md).

## License

The code is licensed under the [GNU Affero General Public License v3.0](LICENSE.md), the same
license as Fleetbase.

Bundled media keeps its own terms: the store and product photos in `seeders/Storefront/images/`
are from [Unsplash](https://unsplash.com) under the [Unsplash License](https://unsplash.com/license)
(credits in the folder's READMEs); the extension icons in `seeders/Extensions/icons/` and
`seeders/Extensions/media/icons/` use
[Font Awesome Free](https://fontawesome.com/license/free) icons (CC BY 4.0). The Fleetbase name
and logo are not covered by the license.
