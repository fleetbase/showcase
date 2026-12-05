#!/usr/bin/env node
// scripts/mobile/navigator-record-sample.mjs
//
// Records the sample data for Navigator's hosted preview (navigator-app src/v3/preview): the web
// build, signed in as the seeded driver against the seeded stack, is walked through the same
// screens as the Maestro screenshot flows, and every API response it gets is kept, with the
// app's storage as it stands once signed in. The preview answers from this file with no server,
// which is how AppHelm shows a branded Navigator and takes its store screenshots.
//
//   NAVIGATOR_WEB_URL=http://localhost:8080 \
//   DRIVER_EMAIL=… DRIVER_PASSWORD=… FIXTURES=.navigator-fixtures.json \
//   node scripts/mobile/navigator-record-sample.mjs ../navigator-app/src/v3/preview/sample-data.json
//
// The web build must be built for the stack (FLEETBASE_HOST, FLEETBASE_WEB_KEY). Tokens and keys
// are scrubbed from the recording: it ships in a public repository.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../capture/package.json', import.meta.url));
const { chromium } = require('playwright');

const out = process.argv[2];
const { NAVIGATOR_WEB_URL: webUrl, DRIVER_EMAIL: email, DRIVER_PASSWORD: password, FIXTURES = '.navigator-fixtures.json' } = process.env;
if (!out || !webUrl || !email || !password) {
    console.error('usage: NAVIGATOR_WEB_URL=… DRIVER_EMAIL=… DRIVER_PASSWORD=… node navigator-record-sample.mjs <out.json>');
    process.exit(2);
}
const fx = JSON.parse(readFileSync(FIXTURES, 'utf8'));

const isApiPath = (pathname) => /(^|\/)(int\/)?v1(\/|$)/.test(pathname) || /^\/public\/navigator(\/|$)/.test(pathname);
const SECRET_KEYS = /^(token|_driver_token|api_key|apiKey|secret|password|access_token|refresh_token|auth_token)$/i;
const SECRET_VALUES = /\b(flb_[A-Za-z0-9]{16,}|\d+\|[A-Za-z0-9]{30,})\b/g;

/** A copy with every token or key replaced, by key name and by shape. */
function scrub(value) {
    if (typeof value === 'string') return value.replace(SECRET_VALUES, 'preview');
    if (Array.isArray(value)) return value.map(scrub);
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_KEYS.test(k) && typeof v === 'string' ? 'preview' : scrub(v)]));
    }
    return value;
}
function scrubStored(key, raw) {
    if (SECRET_KEYS.test(key.split('\\').pop())) return JSON.stringify('preview');
    try {
        return JSON.stringify(scrub(JSON.parse(raw)));
    } catch {
        return scrub(raw);
    }
}

// The dev server and the stack are different origins, and the stack sends no CORS headers for it.
const browser = await chromium.launch({ args: ['--disable-web-security'] });
const context = await browser.newContext({
    viewport: { width: 430, height: 932 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    geolocation: { latitude: fx.driver.latitude, longitude: fx.driver.longitude },
    permissions: ['geolocation', 'notifications'],
    colorScheme: 'dark',
    // The seeded day is in Singapore.
    timezoneId: 'Asia/Singapore',
});
const page = await context.newPage();

const responses = new Map();
page.on('response', async (response) => {
    const request = response.request();
    const url = new URL(response.url());
    if (!isApiPath(url.pathname) || request.method() === 'OPTIONS') return;
    let body = null;
    try {
        const text = await response.text();
        body = text ? JSON.parse(text) : null;
    } catch {
        return;
    }
    const key = `${request.method()} ${url.pathname}${url.search}`;
    responses.set(key, { method: request.method(), url: `${url.pathname}${url.search}`, status: response.status(), body: scrub(body) });
});
page.on('pageerror', (error) => console.log(`  page error: ${process.env.DEBUG ? error.stack : error.message}`));
// The dev server's error overlay would cover the app and catch every tap.
await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const style = document.createElement('style'); style.textContent = '#webpack-dev-server-client-overlay { display: none !important; }'; document.head.append(style); }));
if (process.env.DEBUG) page.on('console', (m) => m.type() === 'error' && console.log(`  console: ${m.text().slice(0, 600)}`));

// A test ID is data-testid on the web, or the id of a button (navigator-app src/v3/ui/Button.tsx).
const byId = (id) =>
    id.endsWith('*') ? `[data-testid^="${id.slice(0, -1)}"], [id^="${id.slice(0, -1)}"]` : `[data-testid="${id}"], [id="${id}"]`;
async function visible(id, timeout = 15000) {
    return page
        .locator(byId(id))
        .first()
        .waitFor({ state: 'visible', timeout })
        .then(() => true)
        .catch(() => false);
}
async function tap(id, timeout = 15000) {
    if (!(await visible(id, timeout))) return false;
    return page
        .locator(byId(id))
        .first()
        .click({ timeout: 10000 })
        .then(() => true)
        .catch(() => false);
}
/** Tap, then wait for the screen it opens. Logged, never fatal: coverage matters more than one screen. */
async function open(link, screen, label) {
    const ok = (await tap(link)) && (await visible(screen, 20000));
    console.log(`${ok ? '✓' : '✗'} ${label}`);
    await page.waitForTimeout(ok ? 2500 : 500);
    return ok;
}

/** Back through the browser's history until the tab bar shows again. */
async function backToTabs() {
    for (let i = 0; i < 4 && !(await visible('tab-bar', 1500)); i++) await page.goBack().catch(() => {});
}

console.log(`==> recording from ${webUrl}`);
await page.goto(webUrl, { waitUntil: 'networkidle' });

// Sign in by email, as the Maestro flows do.
if (await visible('welcome-screen', 30000)) await tap('welcome-sign-in');
await tap('otp-use-password', 20000);
await page.locator(byId('sign-in-email-input')).first().fill(email);
await page.locator(byId('sign-in-password-input')).first().fill(password);
await tap('sign-in-submit');
for (let i = 0; i < 6; i++) {
    if (await visible('tab-bar', 4000)) break;
    for (const skip of ['onboarding-location-skip', 'onboarding-notifications-skip', 'update-whats-new-sheet-done']) await tap(skip, 1500);
}
if (!(await visible('tab-bar', 30000))) {
    console.error('Sign-in did not reach the tabs. On screen:');
    console.error(await page.evaluate(() => [...document.querySelectorAll('[data-testid], button[id]')].map((e) => e.dataset.testid || e.id).join(' ')));
    await page.screenshot({ path: `${out}.failed.png` });
    process.exit(1);
}
console.log('✓ signed in');
await page.waitForTimeout(6000);

// Home, then the screens the Maestro flows take.
await open('tab-Today', 'today-next-stop', 'Home');
await open('tab-Orders', `order-${fx.route_order}-tracking`, 'Jobs');
await open('jobs-mode-route', 'route-stop-*', "Today's route");
await open('jobs-mode-orders', `order-${fx.route_order}-tracking`, 'Jobs again');
await open(`order-${fx.route_order}-tracking`, 'order-sheet-header', 'Order');
await open('order-index-trip', 'order-index-trip', 'Trip');
await open('order-index-items', 'order-index-items', 'Items');
await open('order-status', 'order-activity-list', 'Activity');
await tap('order-activity-close', 5000);
await open('order-back', 'tab-bar', 'Back to Jobs');
await open('jobs-offers', 'offer-*', 'Offers');
await page.goBack().catch(() => {});
await open('tab-Inbox', `channel-${fx.dispatch_chat}`, 'Chats');
await open(`channel-${fx.dispatch_chat}`, 'conversation-feed', 'Conversation');
await open('conversation-back', 'tab-bar', 'Back to Chats');
await open('tab-Account', 'account-identity', 'Account');
await open('link-ProfileEdit', 'profile-edit', 'Profile');
await open('screen-back', 'account-identity', 'Back to Account');
await open('link-FuelLog', `fuel-${fx.fuel_report}`, 'Fuel log');
await open(`fuel-${fx.fuel_report}`, 'fuel-report', 'Fill-up');
await backToTabs();
await open('tab-Account', 'account-identity', 'Account again');
await open('link-Issues', `issue-${fx.issue}`, 'Issues');
await open(`issue-${fx.issue}`, 'issue-detail', 'Issue');
await backToTabs();
await open('tab-Account', 'account-identity', 'Account again');
await open('link-Earnings', 'earnings-total', 'Earnings');
await backToTabs();
await open('tab-Account', 'account-identity', 'Account again');
await open('link-Settings', 'settings-screen', 'Settings');
await backToTabs();
await open('tab-Account', 'account-identity', 'Account again');
// The vehicle checks last: a started inspection fills the screen, with no way back to the tabs.
await open('account-vehicle', 'vehicle-identity', 'Vehicle');
await open('vehicle-checks', `inspection-form-${fx.inspection_form}`, 'Checks');
await open(`inspection-row-${fx.inspection_failed}`, 'inspection-detail', 'Inspection record');
await page.goBack().catch(() => {});
await visible('inspection-hub', 10000);
await open('inspection-start-primary', 'inspection-checklist', 'Inspection');

const storage = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)])));
await browser.close();

const sample = {
    recordedAt: new Date().toISOString(),
    // Left out: the app's HTTP cache (its keys hold this server's address, and the preview answers
    // the same requests anyway), the version last run (or the preview says "Updated to …") and the
    // inspection the walk started (so the preview's starts afresh).
    storage: Object.fromEntries(
        Object.entries(storage)
            .filter(([key]) => !/(^|\\)v3\.(cache\.|appUpdate\.lastRunVersion$|data\.inspectionDrafts$)/.test(key))
            .map(([key, raw]) => [key, scrubStored(key, raw)])
    ),
    responses: Array.from(responses.values()).sort((a, b) => a.url.localeCompare(b.url) || a.method.localeCompare(b.method)),
};
writeFileSync(out, `${JSON.stringify(sample, null, 1)}\n`);
console.log(`==> ${sample.responses.length} responses and ${Object.keys(sample.storage).length} stored values in ${out}`);
