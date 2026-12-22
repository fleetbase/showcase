// capture/manifests/pallet.mjs
//
// Pallet (mounted at /pallet): warehouses, inventory and order fulfilment. New in Fleetbase
// v0.10.0 and bundled with it. Requires the canvas shell (`shell: 'canvas'` on the area,
// below): Pallet has no classic-shell screens worth publishing.
//
// Fixtures: seeders/Pallet/PalletSeeder.php — two Singapore warehouses (Jurong Distribution
// Centre and Changi Fulfilment Hub) with zones, bins and docks; four suppliers; 19 products
// across coffee, milk, syrups, packaging, equipment and cleaning; purchase orders at every
// stage; sales orders from draft to delivered; a few items under their reorder point. The
// detail screens take their ids from the seeder's announcements (`fromSeed`) under pallet-*
// keys: every area's announcements share one namespace, and Storefront has product-details.
//
// Pallet draws its own pages (pk-* classes from its PkList and PkDoc components); its record
// sheets are the console's Layout::Resource::Panel, a `.fb-sheet` in the canvas shell.

const PAGE = '.pk-page';
const ROW = '.pk-page tbody tr:not(:has(.pk-sk))';
const SHEET = '.fb-sheet';

const list = (id, file, url, min) => ({
    id,
    file,
    url,
    waitFor: PAGE,
    expectRows: { selector: ROW, min },
    extraSettleMs: 1500,
});

const sheet = (id, file, url) => ({
    id,
    file,
    fromSeed: true,
    url,
    waitFor: SHEET,
    extraSettleMs: 2000,
});

/** Open a module's menu over the page from its dock button (ArrowRight, as the keyboard does). */
export const openDockMenu = (moduleId) => async (page) => {
    const button = page.locator(`.fb-dock [data-dock-item="${moduleId}"]`).first();
    await button.focus();
    await page.keyboard.press('ArrowRight');
};

export default {
    area: 'pallet',
    defaultTheme: 'dark',
    themes: ['dark', 'light'],
    viewport: { width: 1440, height: 900 },
    entries: [
        // ── Overview ───────────────────────────────────────────────────────────────────
        { id: 'dashboard', file: 'pallet-dashboard', url: '/pallet', waitFor: 'main', shell: 'canvas', extraSettleMs: 3000 },
        {
            id: 'module-menu',
            file: 'pallet-module-menu',
            url: '/pallet',
            waitFor: '.fb-dock',
            shell: 'canvas',
            interact: openDockMenu('pallet'),
            waitForAfterInteract: '.fb-dock-flyout:not([hidden]) .fb-dock-flyout-page',
            extraSettleMs: 1200,
        },

        // ── Catalog ────────────────────────────────────────────────────────────────────
        list('products', 'pallet-products-list', '/pallet/catalog/products', 12),
        sheet('pallet-product-details', 'pallet-product-details', ({ publicId }) => `/pallet/catalog/products/${publicId}`),

        // ── Inventory ──────────────────────────────────────────────────────────────────
        list('inventory', 'pallet-inventory-list', '/pallet/inventory', 10),
        list('low-stock', 'pallet-inventory-low-stock-list', '/pallet/inventory/low-stock', 2),

        // ── Facilities ─────────────────────────────────────────────────────────────────
        list('warehouses', 'pallet-warehouses-list', '/pallet/facilities/warehouses', 2),
        sheet('pallet-warehouse-details', 'pallet-warehouse-details', ({ publicId }) => `/pallet/facilities/warehouses/${publicId}`),

        // ── Orders ─────────────────────────────────────────────────────────────────────
        list('purchase-orders', 'pallet-purchase-orders-list', '/pallet/orders/purchase-orders', 4),
        sheet('pallet-purchase-order-details', 'pallet-purchase-order-details', ({ publicId }) => `/pallet/orders/purchase-orders/${publicId}`),
        list('sales-orders', 'pallet-sales-orders-list', '/pallet/orders/sales-orders', 6),
        sheet('pallet-sales-order-details', 'pallet-sales-order-details', ({ publicId }) => `/pallet/orders/sales-orders/${publicId}`),
    ].map((entry) => ({ shell: 'canvas', requires: { 'pallet-engine': '>=0.1.0' }, ...entry })),
};
