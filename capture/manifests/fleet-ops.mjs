// capture/manifests/fleet-ops.mjs
//
// What to capture, where it lives on fleetbase.io, and how to know the page is ready.
//
// Filenames are NOT free choices. Sixteen of the entries below reuse a name that already
// exists in fleetbase.io's public/images/screenshots/fleet-ops/, so the pull request shows a
// reviewable before/after on a file the marketing pages already reference. The two that do
// not (fleet-ops-vehicles-list, fleet-ops-driver-details) are genuinely new and will land as
// additions.
//
// ─────────────────────────────────────────────────────────────────────────────────────────
// SELECTOR STATUS
//
// The table selectors (TABLE, TABLE_ROW) are CONFIRMED — observed on a running v0.7.57 stack.
// The one-off selectors on the non-table entries (order-config, scheduler,
// map-settings, and the two detail pages) are still PROVISIONAL: they are written as tolerant
// comma-separated lists ending in `main`, so they will match something rather than fail, which
// means a wrong one produces a poorly-framed screenshot instead of an error. Confirm each with
//
//     npm run capture -- --only <id> --out ./out
//
// and tighten it. The console ships no data-test-id attributes at all (checked), so these have
// to be structural.
//
// NOT YET CAPTURED, and deliberately absent rather than guessed:
//
//   fleet-ops-fuel-reports-list  /fleet-ops/manage/fuel-reports renders no table and no
//   fleet-ops-issues-list        /fleet-ops/manage/issues        heading on v0.7.57 — the
//                                route resolves but the screen is empty, so the path is
//                                wrong or the feature moved. The API does serve
//                                /int/v1/fuel-reports and /int/v1/issues with 2 rows each,
//                                so the fixtures exist; only the console path is unknown.
//
// `expectRows` is the load-bearing half of every list entry. A stale `waitFor` fails loudly; a
// table that renders empty because the seeder did not populate that resource screenshots as a
// perfectly successful run, and the empty state ships to the website.
// ─────────────────────────────────────────────────────────────────────────────────────────

// Both confirmed against a real v0.7.57 console, not guessed.
//
// TABLE is present whether or not the table has data, so it is the right thing to WAIT on —
// waiting on a row instead would time out on an empty table and report it as a stale
// selector rather than as missing fixtures.
const TABLE = '.next-table-wrapper';

// `:not(.next-table-empty-state-row)` is load-bearing, and the reason is a trap worth naming.
// When an ember-ui table has no data it still renders one <tr>, of class
// next-table-empty-state-row, containing the "nothing here" artwork. A plain
// `tbody tr` selector matches it — so an expectRows check of `min: 1` would PASS on a
// completely empty table and publish a screenshot of the empty state. Excluding it is what
// makes expectRows mean what it says.
const TABLE_ROW = '.next-table-wrapper tbody tr:not(.next-table-empty-state-row)';
// A Layout::Resource::Panel (detail/edit views) once it has slid open.
// In the window UI (v0.10.0) the same panel is a sheet (.fb-sheet) beside its list's window.
const PANEL = '.next-content-overlay.is-open .next-content-overlay-panel, .fb-sheet';

/**
 * Open a tab of the Scope panel (window UI). The ones that do not fit are in its overflow menu,
 * and which those are depends on the panel's width.
 */
async function openScopeTab(page, label) {
    const tab = page.locator('.fleetops-scope-tabs').getByRole('tab', { name: label });
    await page.locator('.fleetops-scope-tabs').waitFor({ state: 'visible' });
    if (await tab.first().isVisible().catch(() => false)) {
        await tab.first().click();
        return;
    }
    await page.locator('.fleetops-scope-tabs [aria-label="More tabs"]').click();
    await page.locator('.tab-overflow-menu-item', { hasText: label }).first().click();
}

/**
 * The Orchestrator's first three steps, up to pressing Run: tick the orders dated today
 * (DispatchDaySeeder::POOL; the pool also lists every undated one), choose four drivers, and
 * spread the work between them. The engine is the organization's: the built-in one, which needs
 * no routing service.
 */
async function planTheDay(page) {
    const rows = page.locator('[data-test-orch-order]');
    const dated = rows.filter({ hasNotText: 'No date or time' });
    await dated.first().waitFor({ state: 'visible' });
    const count = await dated.count();
    for (let i = 0; i < count; i++) await dated.nth(i).click();
    await page.locator('[data-test-orch-next]').click();
    await page.locator('[data-test-orch-tab="drivers"]').click();
    for (const name of ['Amara Chen', 'Marcus Ong', 'Daniel Koh', 'Arjun Pillai']) {
        await page.locator('[data-test-orch-driver]', { hasText: name }).first().click();
    }
    await page.locator('[data-test-orch-next]').click();
    await page
        .locator('.orch-switch-row', { hasText: /balance workload/i })
        .locator('[role="checkbox"], [role="switch"], button, .ui-toggle, span')
        .first()
        .click();
    await page.mouse.move(980, 700);
}

// A seeded service rate (NetworkSeeder::seedServiceRates), opened in its editor or details panel.
const serviceRate = (name) => ({ resource: 'service-rates', query: name, match: { field: 'service_name', value: name } });
const rateEditor = (id, file, name, extra = {}) => ({
    id,
    file,
    resolve: serviceRate(name),
    url: ({ publicId }) => `/fleet-ops/service-rates/edit/${publicId}`,
    waitFor: PANEL,
    extraSettleMs: 1500,
    ...extra,
});
const rateDetails = (id, file, name) => ({
    id,
    file,
    resolve: serviceRate(name),
    url: ({ publicId }) => `/fleet-ops/service-rates/${publicId}`,
    waitFor: PANEL,
    extraSettleMs: 1500,
});

// Whether the page is the window UI (v0.10.0 onwards): its controls differ from the classic
// shell's, so an entry for a screen both have picks its steps by this.
const inCanvas = (page) => page.evaluate(() => Boolean(document.querySelector('.fb-canvas')));

// The window UI's view switch (Map / Table / Board) is a radio group in the top bar.
const pickView = async (page, name) => {
    if (await inCanvas(page)) await page.getByRole('radio', { name }).first().click();
    else await page.getByRole('button', { name }).first().click();
};

// The live map draws no service areas until "Show all Service Areas" is picked from the
// toolbar panel; the first run of these entries showed menus and a feed over a bare map.
const SERVICE_AREAS_BUTTON = '#map-toolbar-service-areas-button .ember-basic-dropdown-trigger, #map-toolbar-service-areas-button [role="button"]';
// Open the Service Areas toolbar panel, retrying: in one v0.7.68 run the click landed while the
// map was still settling and the panel never opened (its items were absent from the DOM).
const openServiceAreasPanel = async (page) => {
    for (let attempt = 0; attempt < 3; attempt++) {
        await page.locator(SERVICE_AREAS_BUTTON).first().click();
        try {
            await areaAction(page, 'Show all Service Areas').waitFor({ state: 'visible', timeout: 4000 });
            return;
        } catch {
            await page.keyboard.press('Escape');
        }
    }
    throw new Error('the Service Areas toolbar panel did not open');
};
// The window UI's map controls sit on the right edge, named by aria-label.
const mapControl = (page, name) => page.locator(`button.fleetops-map-control[aria-label="${name}"]`).first();
const SERVICE_AREAS = ['Singapore Central', 'Singapore East', 'Singapore West'];
// In the window UI the service areas are listed in the Layers panel, each hidden until its eye
// is clicked; showing an area shows its zones too. Leaves the Layers panel open.
const showServiceAreasCanvas = async (page) => {
    await mapControl(page, 'Layers').click();
    for (const name of SERVICE_AREAS) {
        await page.locator(`.fleetops-layers-panel button[aria-label="Show ${name}"]`).click();
    }
    await page.waitForFunction(
        () => [...document.querySelectorAll('.leaflet-overlay-pane path.leaflet-interactive')].filter((p) => p.style.display !== 'none').length >= 7,
        null,
        { timeout: 15000 }
    );
};
const showServiceAreas = async (page) => {
    if (await inCanvas(page)) return showServiceAreasCanvas(page);
    // The polygons are registered hidden as they load; "show all" only reveals layers that
    // already exist, so clicking before they arrive is a silent no-op (it was, in the second
    // run). Wait for all seven — three areas, four zones — then for one to be visible. They are
    // registered hidden again on every page load, so nothing needs hiding afterwards.
    await page.waitForFunction(() => document.querySelectorAll('.leaflet-overlay-pane path.leaflet-interactive').length >= 7, null, { timeout: 30000 });
    await openServiceAreasPanel(page);
    await areaAction(page, 'Show all Service Areas').click();
    await page.waitForFunction(
        () => [...document.querySelectorAll('.leaflet-overlay-pane path.leaflet-interactive')].some((p) => p.style.display !== 'none'),
        null,
        { timeout: 15000 }
    );
};

// The live map's Service Areas toolbar panel, with one area's action submenu open.
const openServiceAreaMenu = async (page, areaName) => {
    if (await inCanvas(page)) {
        await showServiceAreasCanvas(page);
        // An area's actions button shows while its row is pointed at.
        await page.locator('.fleetops-layers-panel-area-focus', { hasText: areaName }).first().hover();
        await page.locator(`.fleetops-layers-panel button[aria-label="Actions for ${areaName}"]`).click();
        await page.locator('.fleetops-service-areas-panel-menu').waitFor({ state: 'visible' });
        return;
    }
    await showServiceAreas(page);
    await openServiceAreasPanel(page);
    await page.locator('.ember-basic-dropdown-content .next-dd-item', { hasText: areaName }).first().click();
    await areaAction(page, `Edit Boundaries: ${areaName}`).waitFor({ state: 'visible' });
};
// An action in the toolbar submenu. Scoped to the dropdown: the live map's right-click menu
// carries hidden items with the same text, and an unscoped getByText().first() resolved to one
// of those in a v0.7.68 run (click timed out on an invisible element).
const areaAction = (page, text) => page.locator('.ember-basic-dropdown-content .next-dd-item', { hasText: text }).first();

export default {
    area: 'fleet-ops',

    // Dark owns the unsuffixed filename because the ~150 files already published are dark
    // (measured: mean luminance 29.7/255 on fleet-ops-drivers-list.webp). Light variants get
    // a -light.webp suffix, which is purely additive — no existing reference changes.
    defaultTheme: 'dark',
    themes: ['dark', 'light'],

    // 1440x900 at deviceScaleFactor 2 is 2880x1800, the exact dimensions of every file
    // currently in the library, and the same logical viewport console/testem.js uses.
    viewport: { width: 1440, height: 900 },

    entries: [
        // ── Operations ──────────────────────────────────────────────────────────────────
        //
        // The three entries the monorepo README leads with. Their selectors are PROVISIONAL
        // until confirmed on a running stack (see the header).
        {
            id: 'live-orders-panel',
            file: 'fleet-ops-orders-map',
            // The orders index opens on the Map view: a Leaflet map with the active orders
            // listed in the side panel. The panel is NOT open by default — its state lives in
            // the app-cache localStorage bucket, which the capture wipes on every boot for
            // determinism — so open it from the toolbar the way an operator does.
            url: '/fleet-ops',
            waitFor: '.leaflet-container',
            interact: async (page) => {
                // The window UI's map controls: Active orders is the first, on the right edge.
                if (await inCanvas(page)) await page.locator('button[aria-label="Active orders"]').first().click();
                else await page.locator('#map-toolbar-view-orders-button').click();
            },
            // The Overlay puts `is-open` on its root and the caller's class on the inner
            // panel, so the two never sit on one element.
            waitForAfterInteract: '.next-content-overlay.is-open .orders-panel, .fleetops-active-orders-panel',
            // The live map is the one surface the engine can render with Google Maps; the
            // Google pass (scripts/capture.sh, with GOOGLE_MAPS_API_KEY) captures this entry
            // again as fleet-ops-live-orders-panel-google.
            map: { settleTiles: true, google: { waitFor: '.google-live-map-container .gm-style' } },
            extraSettleMs: 2500,
        },
        {
            id: 'orders-kanban',
            file: 'fleet-ops-orders-board',
            url: '/fleet-ops',
            waitFor: '.leaflet-container, main',
            // Board view groups orders by activity, one column per step of the order config's
            // flow — which is why the last-mile fixtures exist: five statuses is five thin
            // columns, ten is a board.
            //
            // The board only groups by a config's flow once that config is chosen in its
            // "Select Order Type" filter; with none chosen it shows the generic columns
            // (Created / Dispatched / Started / Completed) with every order in Created.
            interact: async (page) => {
                await pickView(page, 'Board');
                if (await inCanvas(page)) {
                    // The type filter is a chip in the context bar: "All types". Its menu is built
                    // as the chip is drawn, and the board loads the order types only once it opens,
                    // so a menu opened before they arrive holds "All types" alone: reopen until
                    // the type is there.
                    const trigger = page.locator('.fb-chip-menu .fb-chrome-menu-trigger', { hasText: 'All types' }).first();
                    const option = page.locator('.fb-chrome-menu-panel .fb-chrome-menu-item', { hasText: 'Last-Mile Delivery' }).first();
                    for (let attempt = 0; attempt < 6; attempt++) {
                        await trigger.click();
                        try {
                            await option.waitFor({ state: 'visible', timeout: 2500 });
                            await option.click();
                            return;
                        } catch {
                            await page.keyboard.press('Escape');
                        }
                    }
                    throw new Error('the board type menu never listed Last-Mile Delivery');
                }
                await page.locator('.order-board-type-filter').first().click();
                await page.locator('.ember-power-select-option', { hasText: 'Last-Mile Delivery' }).first().click();
            },
            // A column that only the last-mile flow has. Column titles are
            // titleize(humanize(status)), hence the loose match.
            waitForAfterInteract: 'text=/enroute dropoff/i',
            extraSettleMs: 2500,
        },
        {
            id: 'multi-waypoint-order',
            file: 'fleet-ops-order-details-multi-stop',
            // FLT-2007: picked up, three stops, driver and vehicle assigned, mid-route. The
            // details view is a panel over the map, so the route and the activity timeline
            // both render.
            resolve: {
                resource: 'orders',
                query: 'FLT-2007',
                match: { field: 'internal_id', value: 'FLT-2007' },
            },
            url: ({ publicId }) => `/fleet-ops/${publicId}`,
            // The details panel is an Overlay that slides in once the order resolves; waiting
            // only for the map captured the route with no panel at all. Require the panel to
            // be open so a failed order load is a failed capture, not a wrong one.
            waitFor: '.next-content-overlay.is-open .next-content-overlay-panel, .fb-sheet',
            // Also captured on Google Maps (the details panel sits over the same live map).
            map: { settleTiles: true, google: {} },
            extraSettleMs: 3000,
        },
        {
            id: 'pickup-dropoff-order',
            file: 'fleet-ops-order-details-pickup-dropoff',
            // FLT-3007: one pickup, one drop-off, its driver on the way to the pickup.
            //
            // Not one that is past its pickup: Fleet-Ops 0.8.0 keeps a status per stop only for
            // orders with waypoints, so the details of a two-stop order still read "0 of 2 stops
            // done" and route the driver back to the pickup (TrackingContextBuilder::stops).
            resolve: {
                resource: 'orders',
                query: 'FLT-3007',
                match: { field: 'internal_id', value: 'FLT-3007' },
            },
            url: ({ publicId }) => `/fleet-ops/${publicId}`,
            waitFor: PANEL,
            map: { settleTiles: true },
            extraSettleMs: 3000,
        },
        {
            id: 'orders-table-list',
            file: 'fleet-ops-orders-list',
            // operations has path '/' and orders has path '/' inside it, so the orders index
            // is the engine root.
            url: '/fleet-ops',
            // The orders index opens on the MAP view — the table is in the DOM but hidden, so
            // waiting on it directly times out. The published filename says "table list", so
            // switch views first. Map / Table / Board are the three toggles.
            waitFor: '.leaflet-container, main',
            interact: async (page) => {
                await pickView(page, 'Table');
            },
            waitForAfterInteract: TABLE,
            expectRows: { selector: TABLE_ROW, min: 7 },
            // Rows stream in after the view switch, and the two-identical-frames check can
            // land inside a pause in that streaming. Measured: without this, the light variant
            // differed between two otherwise identical runs.
            extraSettleMs: 2000,
        },
        {
            id: 'order-config-details',
            file: 'fleet-ops-order-config-details',
            url: '/fleet-ops/order-config',
            waitFor: '.order-config-container, [data-test-id="order-config"], main',
            extraSettleMs: 400,
        },
        {
            id: 'order-config-activity-flow',
            file: 'fleet-ops-order-config-activity-flow',
            url: '/fleet-ops/order-config',
            waitFor: 'main',
            // Select the seeded Cold-Chain Delivery config, then open its Activity Flow tab: the
            // node graph OrderConfigSeeder::coldChainFlow defines, which branches at the pickup,
            // the temperature check and the drop-off.
            //
            // Selectors from the engine template (addon/templates/operations/order-config.hbs):
            // the picker is a DropdownButton with class .order-config-select-button whose
            // items are a.next-dd-item, and the tabs are .fleetops-pill-tabs .ui-tab with the
            // title in a <span>. The tabs do not exist until a config is selected — the first
            // attempt clicked a role=button named "Activity Flow" before selecting anything,
            // and timed out on a tab that was not there.
            interact: async (page) => {
                if (await inCanvas(page)) {
                    // The window UI's order config page: configs listed on the left, tabs on top.
                    await page.locator('.fleetops-oc-item', { hasText: 'Cold-Chain Delivery' }).first().click();
                    await page.locator('.fleetops-oc-tab', { hasText: 'Activity Flow' }).first().click();
                } else {
                    await page.locator('.order-config-select-button').first().click();
                    await page.locator('a.next-dd-item', { hasText: 'Cold-Chain Delivery' }).first().click();
                    await page
                        .locator('.fleetops-pill-tabs .ui-tab', { hasText: /activity flow/i })
                        .first()
                        .click();
                }
                // Fleet-Ops v0.7 rebuilt the editor (order-config-manager/activity-flow); its
                // controls are in .oc-flow-zoom — in, out, fit. It lays the steps out left to
                // right at full size. Fitting all of them makes each too small to read, so go
                // one step out and scroll along to where the flow branches, as a user would.
                const steps = page.locator('.joint-element');
                await page.waitForFunction(() => document.querySelectorAll('.joint-element').length >= 13, null, { timeout: 20000 });
                await page.waitForTimeout(800);
                await page.locator('.oc-flow-zoom button').nth(1).click();
                const first = steps.filter({ hasText: 'Arrived at Pickup' }).first();
                await first.waitFor({ state: 'visible' });
                await page.evaluate(() => {
                    const pane = document.querySelector('.activity-flow-graph-container');
                    const step = [...pane.querySelectorAll('.joint-element')].find((el) => el.textContent.includes('Arrived at Pickup'));
                    pane.scrollLeft += step.getBoundingClientRect().left - pane.getBoundingClientRect().left - 16;
                });
                // The pointer rests on the zoom button otherwise, drawn pressed.
                await page.mouse.move(700, 790);
            },
            waitForAfterInteract: '.fleetops-pill-tabs .ui-tab.active, .fleetops-oc .oc-flow-zoom',
            extraSettleMs: 2500,
        },
        {
            id: 'service-rate-list',
            file: 'fleet-ops-service-rate-list',
            url: '/fleet-ops/service-rates',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 6 },
        },
        // operations/service-rates/*: one seeded rate per calculation method, in its editor.
        rateDetails('service-rate-details', 'fleet-ops-service-rate-details', 'Same Day CBD'),
        rateEditor('service-rate-fixed-rate', 'fleet-ops-service-rate-fixed-rate', 'Same Day CBD'),
        rateEditor('service-rate-per-meter', 'fleet-ops-service-rate-per-meter', 'Airport Express'),
        rateEditor('service-rate-per-drop', 'fleet-ops-service-rate-per-drop', 'Multi-Drop Saver'),
        rateEditor('service-rate-multi-zone-distance', 'fleet-ops-service-rate-multi-zone-distance', 'Island-wide Zonal'),
        rateDetails('service-rate-multi-zone-distance-details', 'fleet-ops-service-rate-multi-zone-distance-details', 'Island-wide Zonal'),
        rateEditor('service-rate-parcel', 'fleet-ops-service-rate-parcel', 'Parcel Standard'),
        rateEditor('service-rate-algorithm', 'fleet-ops-service-rate-algorithm', 'Dynamic Pricing', {
            // The formula and its variable list sit below the rate details; bring them up.
            interact: async (page) => {
                await page.locator(`${PANEL} textarea, ${PANEL} .code-editor, ${PANEL} [contenteditable]`).last().scrollIntoViewIfNeeded();
            },
        }),
        {
            // operations/service-areas-geofences/service-areas: the toolbar panel listing the
            // service areas, with Singapore Central's actions open.
            id: 'service-area-controls',
            file: 'fleet-ops-service-area-controls',
            url: '/fleet-ops',
            waitFor: '.leaflet-container',
            interact: (page) => openServiceAreaMenu(page, 'Singapore Central'),
            map: { settleTiles: true },
            extraSettleMs: 1500,
        },
        {
            // ...and the same area in edit-boundaries mode: dashed outline, draggable handles.
            id: 'service-area-edit',
            file: 'fleet-ops-service-area-edit',
            url: '/fleet-ops',
            waitFor: '.leaflet-container',
            interact: async (page) => {
                await openServiceAreaMenu(page, 'Singapore Central');
                if (await inCanvas(page)) await page.locator('.fleetops-service-areas-panel-menu').getByText('Edit boundary').first().click();
                else await areaAction(page, 'Edit Boundaries: Singapore Central').click();
            },
            waitForAfterInteract: '.leaflet-editing-icon',
            map: { settleTiles: true },
            extraSettleMs: 1500,
        },
        {
            // README and platform pages: service areas and zones on the live map, with the
            // drawer open on the Geofences feed (ConnectivitySeeder::seedGeofenceEvents).
            id: 'geofences-map',
            file: 'fleet-ops-geofences-map',
            url: '/fleet-ops',
            waitFor: '.leaflet-container',
            interact: async (page) => {
                await showServiceAreas(page);
                if (await inCanvas(page)) {
                    // The Scope panel holds the classic drawer's tabs; Geofences is in its overflow.
                    await mapControl(page, 'Layers').click();
                    await mapControl(page, 'Scope').click();
                    await page.locator('.fleetops-scope-tabs [aria-label="More tabs"]').click();
                    await page.locator('.tab-overflow-menu-item', { hasText: 'Geofences' }).first().click();
                    return;
                }
                await page.locator('.notch').first().dblclick();
                await page.getByRole('tab', { name: /geofences/i }).first().click();
            },
            waitForAfterInteract: '.geofence-events-panel',
            expectRows: { selector: '.geofence-events-panel .divide-y > div', min: 6 },
            map: { settleTiles: true },
            extraSettleMs: 2000,
            // The drawer's open state is persisted (app cache); minimise it again so the
            // other live-map screens are unaffected.
            cleanup: async (page) => {
                if (await inCanvas(page)) return;
                await page.locator('.notch').first().dblclick();
            },
        },
        {
            id: 'scheduler',
            file: 'fleet-ops-scheduler',
            url: '/fleet-ops/scheduler',
            // No map here, despite what the name suggests — verified on v0.7.57, the scheduler
            // renders zero .leaflet-container elements. An earlier version declared
            // `map: { settleTiles: true }` and hung for the full 45s timeout waiting on tiles
            // that never existed.
            waitFor: '.scheduler-container, main',
            // The capture day's orders on their drivers' rows (DispatchDaySeeder); without them
            // this is a grid of empty lanes.
            expectRows: { selector: '.ec-event, .fc-event', min: 10 },
            extraSettleMs: 750,
        },
        {
            // The day's routes: every driver's stops in order, on the roads between them.
            id: 'routes',
            file: 'fleet-ops-routes',
            shell: 'canvas',
            url: '/fleet-ops/routes',
            waitFor: '.fleetops-routes-card',
            expectRows: { selector: '.fleetops-routes-card', min: 12 },
            map: { settleTiles: true },
            extraSettleMs: 3000,
        },
        {
            // The same day under the live map: Scope's Routes tab as lanes, every route under
            // way along the clock with its stops and how late it runs.
            id: 'routes-scope',
            file: 'fleet-ops-routes-scope',
            shell: 'canvas',
            url: '/fleet-ops',
            waitFor: '.leaflet-container',
            interact: async (page) => {
                await mapControl(page, 'Scope').click();
                await openScopeTab(page, 'Routes');
                await page.locator('[data-test-route-view="lanes"]').click();
                // Off the panel and away from the vans, which open a card when hovered.
                await page.mouse.move(1330, 420);
            },
            waitForAfterInteract: '[data-test-route-lane]',
            // The seven under way: its filter starts on Active.
            expectRows: { selector: '[data-test-route-lane]', min: 7 },
            map: { settleTiles: true },
            extraSettleMs: 2500,
        },
        {
            // Orchestrator, step 3: the day's ten open orders, four drivers and the run's rules.
            id: 'orchestrator-workbench',
            // The workbench docks beside the live map, which fills the rest of the screen.
            snapped: true,
            file: 'fleet-ops-orchestrator-workbench',
            shell: 'canvas',
            url: '/fleet-ops/orchestrator',
            waitFor: '[data-test-orch-order]',
            interact: planTheDay,
            waitForAfterInteract: '[data-test-orch-run]',
            map: { settleTiles: true },
            extraSettleMs: 3000,
        },
        {
            // Orchestrator, step 4: the plan the built-in engine proposes for them. Nothing is
            // committed; the run itself is recorded, and scripts/freeze-timestamps.php drops it.
            id: 'orchestrator-run',
            // The workbench docks beside the live map, which fills the rest of the screen.
            snapped: true,
            file: 'fleet-ops-orchestrator-run',
            shell: 'canvas',
            url: '/fleet-ops/orchestrator',
            waitFor: '[data-test-orch-order]',
            interact: async (page) => {
                await planTheDay(page);
                await page.locator('[data-test-orch-run]').click();
                await page.locator('[data-test-orch-route]').first().waitFor({ state: 'visible', timeout: 45000 });
                await page.mouse.move(700, 740);
            },
            waitForAfterInteract: '[data-test-orch-review]',
            expectRows: { selector: '[data-test-orch-route]', min: 4 },
            map: { settleTiles: true },
            extraSettleMs: 4000,
        },

        // ── Management ──────────────────────────────────────────────────────────────────
        {
            id: 'drivers-list',
            file: 'fleet-ops-drivers-list',
            url: '/fleet-ops/manage/drivers',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 3 },
        },
        {
            id: 'vehicles-list',
            // No published file under this name today — this entry adds one.
            file: 'fleet-ops-vehicles-list',
            url: '/fleet-ops/manage/vehicles',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 25 },
        },
        {
            id: 'fleets-list',
            file: 'fleet-ops-fleets-list',
            url: '/fleet-ops/manage/fleets',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 9 },
        },
        {
            id: 'places-list',
            file: 'fleet-ops-places-list',
            url: '/fleet-ops/manage/places',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 6 },
        },
        {
            id: 'contacts-list',
            file: 'fleet-ops-contacts-list',
            url: '/fleet-ops/manage/contacts',
            waitFor: TABLE,
            // Four `contact`-type fixtures. The customers are on a sibling tab and do not
            // count towards this table.
            expectRows: { selector: TABLE_ROW, min: 4 },
        },
        {
            id: 'vendors-list',
            file: 'fleet-ops-vendors-list',
            url: '/fleet-ops/manage/vendors',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 2 },
        },

        // ── Connectivity and maintenance ────────────────────────────────────────────────
        {
            id: 'devices-list',
            file: 'fleet-ops-devices-list',
            url: '/fleet-ops/connectivity/devices',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 2 },
        },
        {
            id: 'maintenance-schedules',
            file: 'fleet-ops-maintenance-schedules-list',
            url: '/fleet-ops/maintenance/schedules',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 1 },
        },

        // ── Settings ────────────────────────────────────────────────────────────────────
        {
            id: 'map-settings',
            file: 'fleet-ops-map-settings',
            url: '/fleet-ops/settings/map',
            waitFor: 'form, .settings-container, main',
            extraSettleMs: 300,
        },

        // ── Detail pages ────────────────────────────────────────────────────────────────
        // These are why src/resolve.mjs exists. The seeders assign a fresh uuid to every
        // record on every run, so the public_id in the URL is only knowable at runtime; what
        // is stable is the name the seeder sets deliberately.
        {
            id: 'driver-details',
            file: 'fleet-ops-driver-details',
            resolve: {
                resource: 'drivers',
                query: 'Amara Chen',
                match: { field: 'name', value: 'Amara Chen' },
            },
            url: ({ publicId }) => `/fleet-ops/manage/drivers/${publicId}`,
            // Confirmed: the details view renders inside the management layout, not an
            // overlay panel — no .overlay-panel-body exists on v0.7.57.
            waitFor: '.next-table-wrapper, main',
            extraSettleMs: 500,
        },

        // ── Trailers ───────────────────────────────────────────────────────────────────
        // Three docs pages (resources/trailers/*) and no screenshot anywhere: these are the
        // first entries that create images the library never had. TrailerSeeder seeds four
        // trailers, one towed by JUR-07 and carrying equipment.
        {
            id: 'trailers-list',
            file: 'fleet-ops-trailers-list',
            url: '/fleet-ops/manage/trailers',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 4 },
            extraSettleMs: 500,
        },
        {
            id: 'trailer-details',
            file: 'fleet-ops-trailer-details',
            resolve: {
                resource: 'trailers',
                query: 'TRL-01',
                match: { field: 'code', value: 'TRL-01' },
            },
            url: ({ publicId }) => `/fleet-ops/manage/trailers/${publicId}`,
            // A Layout::Resource::Panel over the list, like the order details panel.
            waitFor: '.next-content-overlay.is-open .next-content-overlay-panel, .fb-sheet',
            extraSettleMs: 1500,
        },
        {
            id: 'trailer-connections',
            file: 'fleet-ops-trailer-connections',
            resolve: {
                resource: 'trailers',
                query: 'TRL-01',
                match: { field: 'code', value: 'TRL-01' },
            },
            url: ({ publicId }) => `/fleet-ops/manage/trailers/${publicId}/connections`,
            waitFor: '.next-content-overlay.is-open .next-content-overlay-panel, .fb-sheet',
            extraSettleMs: 1500,
        },
        {
            id: 'trailer-equipment',
            file: 'fleet-ops-trailer-equipment',
            resolve: {
                resource: 'trailers',
                query: 'TRL-01',
                match: { field: 'code', value: 'TRL-01' },
            },
            url: ({ publicId }) => `/fleet-ops/manage/trailers/${publicId}/equipment`,
            waitFor: '.next-content-overlay.is-open .next-content-overlay-panel, .fb-sheet',
            extraSettleMs: 1500,
        },

        // ── Pri-1 batch: screens the docs describe that need no new fixtures ───────────
        // From COVERAGE.md → "Screenshots that do not exist yet". Settings pages regenerate
        // library images; the rest are new names.
        ...['avatars', 'notifications', 'payments', 'routing', 'scheduling', 'orchestrator', 'navigator-app', 'custom-fields', 'telematics'].map((page) => ({
            id: `settings-${page}`,
            file: {
                avatars: 'fleet-ops-avatar-settings',
                notifications: 'fleet-ops-notification-settings',
                payments: 'fleet-ops-payment-settings',
                routing: 'fleet-ops-routing-settings',
                scheduling: 'fleet-ops-scheduling-settings',
                orchestrator: 'fleet-ops-orchestrator-settings',
                'navigator-app': 'fleet-ops-navigator-app-settings',
                'custom-fields': 'fleet-ops-custom-fields-settings',
                telematics: 'fleet-ops-telematics-settings',
            }[page],
            url: `/fleet-ops/settings/${page}`,
            waitFor: 'main form, main .content-panel, main',
            extraSettleMs: 1200,
        })),
        {
            id: 'vehicle-capacity',
            file: 'fleet-ops-vehicle-edit-capacity',
            // resources/vehicles/capacity-and-payload: the edit form's Capacity & Dimensions
            // block. JUR-07, the Hino that tows TRL-01.
            resolve: { resource: 'vehicles', query: 'GBB-1007', match: { field: 'plate_number', value: 'GBB-1007' } },
            url: ({ publicId }) => `/fleet-ops/manage/vehicles/edit/${publicId}`,
            waitFor: PANEL,
            interact: async (page) => {
                await page.getByText('Capacity & Dimensions', { exact: false }).first().scrollIntoViewIfNeeded();
            },
            extraSettleMs: 1000,
        },
        {
            id: 'place-details',
            file: 'fleet-ops-place-details',
            resolve: { resource: 'places', query: 'Raffles Quay', match: { field: 'name', value: 'Raffles Quay' } },
            url: ({ publicId }) => `/fleet-ops/manage/places/${publicId}`,
            waitFor: PANEL,
            map: { settleTiles: true },
            extraSettleMs: 1500,
        },
        {
            id: 'order-config-new',
            file: 'fleet-ops-order-config-create',
            // operations/order-configurations/order-types: the New Order Config dialog.
            url: '/fleet-ops/order-config',
            waitFor: '.order-config-select-button, .fleetops-oc-list',
            interact: async (page) => {
                if (await inCanvas(page)) {
                    // The + beside "Find a config"; its label is a tooltip, not an accessible name.
                    await page.locator('.fleetops-oc-list-head button').first().click();
                    return;
                }
                await page
                    .getByRole('button', { name: /new order config/i })
                    .first()
                    .click();
            },
            waitForAfterInteract: '.modal-dialog, .modal, .flb--modal.show, [role="dialog"]:not(.next-content-overlay)',
            extraSettleMs: 1000,
        },
        {
            id: 'order-update-activity',
            file: 'fleet-ops-order-update-activity',
            // operations/orders/order-lifecycle: the next-activity chooser on FLT-2007.
            resolve: { resource: 'orders', query: 'FLT-2007', match: { field: 'internal_id', value: 'FLT-2007' } },
            url: ({ publicId }) => `/fleet-ops/${publicId}`,
            waitFor: PANEL,
            // The panel header collapses its action buttons into one DropdownButton (ember-ui
            // renders an `items` array as an ellipsis trigger), so "Update activity" is not a
            // button on the page until that dropdown is open — the first attempt clicked a
            // button that does not exist and timed out.
            interact: async (page) => {
                if (await inCanvas(page)) {
                    // The order sheet's own button, first in its header.
                    await page.locator('.fb-sheet').getByRole('button', { name: /update activity/i }).first().click();
                    return;
                }
                await page.locator('.next-content-overlay.is-open .ember-basic-dropdown-trigger').first().click();
                await page
                    .getByText(/update activity/i)
                    .first()
                    .click();
            },
            // The window UI opens it as a flyout beside the order sheet.
            // waitForSelector waits on the first match, so the map's minimized drawer (a dialog
            // too) is left out.
            waitForAfterInteract: '.modal-dialog, .modal-content, .ember-modal-dialog, .fb-flyout, [role="dialog"]:not(.next-content-overlay):not(.fb-sheet):not(.next-drawer)',
            extraSettleMs: 1500,
        },
        {
            id: 'order-new',
            file: 'fleet-ops-order-create',
            // operations/orders/managing-orders. Replaces the hand-made create-order shot.
            url: '/fleet-ops/new',
            waitFor: `${PANEL}, main form`,
            map: { settleTiles: true },
            extraSettleMs: 2000,
        },
        {
            id: 'zones',
            file: 'fleet-ops-zones-map',
            // operations/service-areas-geofences/zones: the live map with the service-area
            // panel open (zones are drawn on the map already; the panel lists them).
            url: '/fleet-ops',
            waitFor: '.leaflet-container',
            interact: async (page) => {
                await showServiceAreas(page);
                // The window UI's Layers panel, left open, lists the areas and their zones.
                if (await inCanvas(page)) return;
                await openServiceAreasPanel(page);
            },
            waitForAfterInteract: '.ember-basic-dropdown-content, .fleetops-layers-panel',
            map: { settleTiles: true },
            extraSettleMs: 2000,
        },
        {
            id: 'work-order-details',
            file: 'fleet-ops-work-order-details',
            resolve: { resource: 'work-orders', query: 'FLT-WO-OPEN', match: { field: 'code', value: 'FLT-WO-OPEN' } },
            url: ({ publicId }) => `/fleet-ops/maintenance/work-orders/${publicId}`,
            waitFor: PANEL,
            extraSettleMs: 1500,
        },
        {
            id: 'part-details',
            file: 'fleet-ops-part-details',
            resolve: { resource: 'parts', query: 'Donaldson P550', match: { field: 'name', value: 'Donaldson P550' } },
            url: ({ publicId }) => `/fleet-ops/maintenance/parts/${publicId}`,
            waitFor: PANEL,
            extraSettleMs: 1500,
        },
        {
            id: 'equipment-details',
            file: 'fleet-ops-equipment-details',
            resolve: { resource: 'equipment', query: 'Carrier X4-7500', match: { field: 'name', value: 'Carrier X4-7500' } },
            url: ({ publicId }) => `/fleet-ops/maintenance/equipment/${publicId}`,
            waitFor: PANEL,
            extraSettleMs: 1500,
        },
        {
            id: 'equipment-list',
            file: 'fleet-ops-equipment-list',
            url: '/fleet-ops/maintenance/equipment',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 5 },
            extraSettleMs: 500,
        },
        {
            id: 'parts-inventory',
            file: 'fleet-ops-parts-list',
            url: '/fleet-ops/maintenance/parts',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 2 },
            extraSettleMs: 500,
        },
        {
            id: 'maintenance-log',
            file: 'fleet-ops-maintenances-list',
            url: '/fleet-ops/maintenance/maintenances',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 2 },
            extraSettleMs: 500,
        },
        {
            id: 'device-details',
            file: 'fleet-ops-device-details',
            resolve: { resource: 'devices', query: 'DEV-CEN-001', match: { field: 'serial_number', value: 'DEV-CEN-001' } },
            url: ({ publicId }) => `/fleet-ops/connectivity/devices/${publicId}`,
            waitFor: PANEL,
            extraSettleMs: 1500,
        },
        {
            id: 'sensors-list',
            file: 'fleet-ops-sensors-list',
            url: '/fleet-ops/connectivity/sensors',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 2 },
            extraSettleMs: 500,
        },
        {
            id: 'telematics-providers',
            file: 'fleet-ops-telematics-list',
            url: '/fleet-ops/connectivity/telematics',
            waitFor: TABLE,
            expectRows: { selector: TABLE_ROW, min: 1 },
            extraSettleMs: 500,
        },
        {
            id: 'fuel-integrations',
            file: 'fleet-ops-fuel-integrations-list',
            // recipes/fuel-provider-integrations: the integrations page (intro/empty state
            // is the honest picture until a provider is connected).
            url: '/fleet-ops/connectivity/fuel-integrations',
            waitFor: 'main',
            expectRows: false,
            extraSettleMs: 1200,
        },

        // ── Fleet-Ops v0.6.72: customer tracking page ──────────────────────────────────────
        // The company's tracking-page settings, and the public page itself for FLT-2007 (three
        // stops, mid-route). The capture session is staff of the owning company, so the page
        // opens on the full tracked view (map, stops, activity) rather than the coarse status a
        // stranger sees; the file keeps the published `fleet-ops-order-tracking` name so the docs
        // pick up the new page in place. Then the same page at phone width, which is how
        // customers open it, and the company's own page at its seeded slug with no number: the
        // lookup screen. Tracking numbers come from FleetOpsSeeder::trackingNumberFor (matching
        // the freeze). `.tp-chip` is on both the tracked and the coarse view, never the skeleton.
        {
            id: 'tracking-page-settings',
            file: 'fleet-ops-tracking-page-settings',
            url: '/fleet-ops/settings/tracking-page',
            // The slug field renders once the settings have loaded (not on a load failure).
            waitFor: '#tracking-page-slug',
            requires: { 'fleetops-engine': '>=0.6.72' },
            extraSettleMs: 2000,
        },
        {
            id: 'tracking-page',
            file: 'fleet-ops-order-tracking',
            fromSeed: true,
            url: ({ publicId }) => `/~/track/${publicId}`,
            waitFor: '.tp-root .tp-chip',
            requires: { 'fleetops-engine': '>=0.6.72' },
            map: { settleTiles: true },
            extraSettleMs: 2500,
        },
        {
            id: 'tracking-page-mobile',
            file: 'fleet-ops-order-tracking-mobile',
            fromSeed: true,
            url: ({ publicId }) => `/~/track/${publicId}`,
            viewport: { width: 390, height: 844 },
            waitFor: '.tp-root .tp-chip',
            requires: { 'fleetops-engine': '>=0.6.72' },
            map: { settleTiles: true },
            extraSettleMs: 2500,
        },
        {
            id: 'tracking-page-lookup',
            file: 'fleet-ops-order-tracking-lookup',
            fromSeed: true,
            url: ({ publicId }) => `/~/t/${publicId}`,
            waitFor: '.tp-root #tp-tracking-number',
            requires: { 'fleetops-engine': '>=0.6.72' },
            extraSettleMs: 1500,
        },

        // ── The window UI (canvas shell, v0.10.0 onwards) ────────────────────────────────
        {
            // Fleet-Ops' pages from its dock button, open over the dashboard: the menu every
            // module has in the dock. ArrowRight on a dock button opens its menu without
            // leaving the page, as a pointer resting on it does with "open on hover".
            id: 'module-menu',
            file: 'fleet-ops-module-menu',
            shell: 'canvas',
            url: '/',
            waitFor: '.fb-dock [data-dock-item="fleet-ops"]',
            interact: async (page) => {
                await page.locator('.fb-dock [data-dock-item="fleet-ops"]').first().focus();
                await page.keyboard.press('ArrowRight');
            },
            waitForAfterInteract: '.fb-dock-flyout:not([hidden]) .fb-dock-flyout-page',
            extraSettleMs: 1200,
        },
        {
            // Two pages side by side in one tab: Drivers, and Vehicles opened beside it from the
            // context bar's Split (which asks for the page in the search palette).
            id: 'drivers-vehicles-split',
            file: 'fleet-ops-drivers-list-split',
            shell: 'canvas',
            url: '/fleet-ops/manage/drivers',
            waitFor: TABLE,
            interact: async (page) => {
                await page.locator('.fb-context-bar-split').first().click();
                await page.locator('.fb-command-palette-input').fill('Vehicles');
                await page.locator('.fb-command-palette [role="option"], .fb-command-palette li', { hasText: 'Vehicles' }).first().waitFor({ state: 'visible' });
                await page.keyboard.press('Enter');
            },
            waitForAfterInteract: '.fb-canvas.is-split .fb-split-pane',
            expectRows: { selector: TABLE_ROW, min: 30 },
            // The window UI's live map backdrop: captured again over Google Maps in the Google pass.
            map: { google: { waitFor: '.google-live-map-container .gm-style' } },
            extraSettleMs: 2500,
        },
    ],
};
