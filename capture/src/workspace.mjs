// capture/src/workspace.mjs
//
// The window UI's taskbar (Fleetbase v0.10.0): named workspaces, each a row of tabs, kept in a
// server table (int/v1/workspaces) and synced back after every navigation. Left alone, every
// screen would add its page as a tab and the next screen would show it: the taskbar would be a
// record of the capture order, different whenever an entry is added, fails or is retried.
//
// So the capture answers those endpoints itself. Every page load reads the same workspaces from
// WORKSPACES below, and what the console writes back is acknowledged and dropped. The page a
// screen opens is then the active tab beside the fixed ones, which is also what an operator's
// taskbar looks like: a few pages kept open across modules. An entry can bring its own
// (`workspace: (base) => ...`), which is how the split view is captured.
//
// Tabs carry the fields WorkspaceTab reads (ember-core addon/services/workspace.js); a URL is
// enough for the console to put a window on it when the tab is focused, and the title, module
// and colour are what the taskbar draws until then.

/** A tab, as the server returns it. */
export function tab(id, url, title, module, color, extra = {}) {
    return { id: `showcase-${id}`, url, route: null, models: [], query: {}, title, module, color, badge: null, status: null, pinned: false, parked: [], scroll: { top: 0, left: 0 }, split: null, window: { zone: null, minimized: false }, ...extra };
}

// Module colours as the dock draws them, so a tab reads as its module's.
const FLEET_OPS = ['Fleet-Ops', '#2563eb'];
const PALLET = ['Pallet', '#d97706'];
const LEDGER = ['Ledger', '#059669'];
const STOREFRONT = ['Storefront', '#db2777'];

/**
 * The open tabs of the showcase dispatcher's day, across modules. Kept short of the taskbar's
 * width at 1440 px with the page being captured added, so nothing overflows into "N more".
 */
export const OPERATIONS_TABS = [
    tab('drivers', '/fleet-ops/manage/drivers', 'Drivers', ...FLEET_OPS),
    tab('vehicles', '/fleet-ops/manage/vehicles', 'Vehicles', ...FLEET_OPS),
    tab('inventory', '/pallet/inventory', 'Inventory', ...PALLET),
    tab('invoices', '/ledger/billing/invoices', 'Invoices', ...LEDGER),
];

export const WORKSPACES = [
    { uuid: 'showcase-operations', name: 'Operations', is_default: true, is_active: true, active_tab_id: null, tabs: OPERATIONS_TABS },
    { uuid: 'showcase-warehouse', name: 'Warehouse', is_default: false, is_active: false, active_tab_id: null, tabs: [tab('sales-orders', '/pallet/orders/sales-orders', 'Sales Orders', ...PALLET)] },
    { uuid: 'showcase-storefront', name: 'Storefront', is_default: false, is_active: false, active_tab_id: null, tabs: [tab('sf-orders', '/storefront/orders', 'Orders', ...STOREFRONT)] },
];

/** A copy of the workspaces, so an entry's changes cannot leak into the next. */
export function baseWorkspaces() {
    return JSON.parse(JSON.stringify(WORKSPACES));
}

const PATH = /\/int\/v1\/workspaces(?:\/([^/?#]+))?(\/tabs)?\/?(?:[?#]|$)/;

/** Whether a request is one of the workspace endpoints. */
export function isWorkspaceRequest(url) {
    try {
        return PATH.test(new URL(url).pathname);
    } catch {
        return false;
    }
}

/**
 * Answer a workspace request from `workspaces` (the list this page was given).
 *
 * GET of the list or one workspace returns the fixture; a write (create, rename, tabs, delete)
 * answers as the server would, echoing what was sent, and changes nothing.
 */
export function answerWorkspaceRequest(request, workspaces) {
    const { pathname } = new URL(request.url());
    const [, id] = PATH.exec(pathname) ?? [];
    const method = request.method();
    let body = {};
    try {
        body = JSON.parse(request.postData() || '{}');
    } catch {
        body = {};
    }

    const json = (status, value) => ({ status, contentType: 'application/json', body: JSON.stringify(value) });
    const find = (wanted) => workspaces.find((ws) => ws.uuid === wanted) ?? workspaces[0];

    if (method === 'GET') return id ? json(200, { workspace: find(id) }) : json(200, { workspaces });
    if (method === 'DELETE') return json(200, { deleted: true });
    if (method === 'POST' && !id) {
        return json(201, { workspace: { uuid: `showcase-new-${workspaces.length}`, name: body.name ?? 'Workspace', is_default: false, is_active: false, active_tab_id: null, tabs: [] } });
    }
    return json(200, { workspace: { ...find(id), ...body } });
}

/**
 * Go to `url` inside the running console, as a link does, once the page before it has loaded.
 *
 * A record opened this way is drawn in the window its list is in: a sheet over the table, or the
 * record's page at the window's full width. Loading the record's URL cold gives it a window of
 * its own instead, on the left half of the screen (#adoptCurrentRoute in ember-core's workspace
 * service). Ember's router follows the history entry and its popstate event as it does Back.
 */
export async function openInApp(page, url, { timeout = 20_000, settleMs = 750 } = {}) {
    await page.waitForLoadState('networkidle', { timeout }).catch(() => {});
    await page.waitForTimeout(settleMs);
    await page.evaluate((to) => {
        window.history.pushState({}, '', to);
        window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
    }, url);
}

/** The zones of the windows on screen that do not fill the area, e.g. ['left-half']. */
export async function snappedWindows(page) {
    return page.evaluate(() =>
        [...document.querySelectorAll('.fb-window.is-framed[data-zone]:not(.is-minimized)')].map((el) => el.dataset.zone).filter((zone) => zone && zone !== 'max')
    );
}
