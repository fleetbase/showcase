import assert from 'node:assert/strict';
import test from 'node:test';
import manifest from '../manifests/fleet-ops.mjs';
import { fileNameFor } from '../src/capture.mjs';

test('every entry declares the fields the capture loop requires', () => {
    for (const entry of manifest.entries) {
        assert.ok(entry.id, 'entry is missing an id');
        assert.ok(entry.file, `[${entry.id}] is missing a file`);
        assert.ok(entry.url, `[${entry.id}] is missing a url`);
        assert.ok(entry.waitFor, `[${entry.id}] is missing a waitFor selector`);
    }
});

test('entry ids and output filenames are unique', () => {
    const ids = manifest.entries.map((entry) => entry.id);
    const files = manifest.entries.map((entry) => entry.file);
    assert.equal(new Set(ids).size, ids.length, 'duplicate entry id');
    assert.equal(new Set(files).size, files.length, 'duplicate output filename');
});

test('a dynamic url is always paired with a resolve block or a seeded id', () => {
    // A function url reads publicId, which only resolveAll() or the seeders' SEEDED_FIXTURES
    // (`fromSeed`) can supply. Without one the URL renders as "undefined" and the run captures
    // a 404 page that looks plausible.
    for (const entry of manifest.entries) {
        if (typeof entry.url === 'function' && !entry.fromSeed) {
            assert.ok(entry.resolve, `[${entry.id}] has a dynamic url but no resolve block`);
            assert.ok(entry.resolve.resource, `[${entry.id}] resolve is missing a resource`);
            assert.ok(entry.resolve.match?.field, `[${entry.id}] resolve is missing match.field`);
        }
    }
});

test('list views assert a minimum row count', () => {
    // The check that turns "the seeder produced nothing for this resource" into a failed run
    // instead of a published screenshot of an empty state.
    // An entry that shows a list page's empty state on purpose says so with expectRows: false.
    const listEntries = manifest.entries.filter((entry) => entry.file.endsWith('-list') && entry.expectRows !== false);
    assert.ok(listEntries.length > 0, 'expected at least one list entry');
    for (const entry of listEntries) {
        assert.ok(entry.expectRows?.min > 0, `[${entry.id}] is a list view with no expectRows.min`);
    }
});

test('the default theme owns the unsuffixed filename', () => {
    // Dark is the theme of every file already published on fleetbase.io, and the site
    // references those paths as literal strings. Suffixing dark would rename all of them.
    assert.equal(manifest.defaultTheme, 'dark');
    assert.ok(manifest.themes.includes('dark'));

    const entry = manifest.entries[0];
    assert.equal(fileNameFor(manifest, entry, 'dark'), `${entry.file}.webp`);
    assert.equal(fileNameFor(manifest, entry, 'light'), `${entry.file}-light.webp`);
});

test('the viewport renders at the dimensions the published library uses', () => {
    // 1440x900 at deviceScaleFactor 2 is 2880x1800 — measured on the current files. A
    // mismatch would make compare.mjs report every single file as "resized".
    assert.deepEqual(manifest.viewport, { width: 1440, height: 900 });
});

// ── Every area, and the two console shells ──────────────────────────────────────────────
//
// v0.10.0 replaced the console's header and sidebar with the window UI (a dock, windows, a
// taskbar). An entry for one of the two says so with `shell`, and src/capture.mjs captures
// only those of the shell the release renders. Two entries may share a file name only when
// they are for different shells: the same published screen, captured in whichever UI the
// release has.

const AREA_FILES = ['admin', 'developers', 'extensions', 'fleet-ops', 'general', 'iam', 'ledger', 'pallet', 'storefront'];
const manifests = await Promise.all(AREA_FILES.map(async (name) => [name, (await import(`../manifests/${name}.mjs`)).default]));

test('a shell is canvas or classic', () => {
    for (const [name, m] of manifests) {
        for (const entry of m.entries) {
            if (entry.shell !== undefined) assert.ok(['canvas', 'classic'].includes(entry.shell), `[${name}/${entry.id}] shell "${entry.shell}"`);
        }
    }
});

test('ids are unique, and a file is captured once per shell', () => {
    for (const [name, m] of manifests) {
        const ids = m.entries.map((entry) => entry.id);
        assert.equal(new Set(ids).size, ids.length, `${name}: duplicate entry id`);
        for (const shell of ['canvas', 'classic']) {
            // Version-gated variants (extensions before and after registry-bridge 0.3.0) share a
            // name the same way, so the engine requirement is part of the key.
            const files = m.entries.filter((entry) => !entry.shell || entry.shell === shell).map((entry) => `${entry.file} ${JSON.stringify(entry.requires ?? {})}`);
            const dupes = files.filter((file, index) => files.indexOf(file) !== index);
            assert.deepEqual(dupes, [], `${name}: captured twice in the ${shell} shell`);
        }
    }
});

test('every file is named for its area', () => {
    const prefix = { general: 'console' };
    for (const [name, m] of manifests) {
        for (const entry of m.entries) assert.ok(entry.file.startsWith(`${prefix[name] ?? name}-`), `[${name}/${entry.id}] ${entry.file}`);
    }
});

test('Pallet captures its screens in the window UI, gated on the engine', () => {
    const pallet = manifests.find(([name]) => name === 'pallet')[1];
    assert.equal(pallet.area, 'pallet');
    for (const entry of pallet.entries) {
        assert.equal(entry.shell, 'canvas', entry.id);
        assert.ok(entry.requires?.['pallet-engine'], entry.id);
    }
    const files = pallet.entries.map((entry) => entry.file);
    for (const file of ['pallet-dashboard', 'pallet-module-menu', 'pallet-products-list', 'pallet-product-details', 'pallet-inventory-list', 'pallet-warehouses-list', 'pallet-purchase-orders-list', 'pallet-sales-orders-list', 'pallet-sales-order-details']) {
        assert.ok(files.includes(file), file);
    }
});
