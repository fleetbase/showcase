// capture/manifests/general.mjs
//
// The console itself rather than any engine: home dashboard, the header trays (notifications,
// chat, locale), navigation, and the user's account and organization settings. The area is
// `general` because that is the fleetbase.io folder these land in; the files are named
// console-* (NAMING.md).
//
// Fixtures: GeneralSeeder adds notifications and a chat channel. Everything else renders from
// what the other areas seed. The onboarding screens are not here — they need an organization
// that does not exist yet, which is a separate pass before seeding.
//
// Classic header controls are ember-ui components with stable classes (layout/header.hbs):
// .notification-tray, .chat-tray, .locale-selector-tray, .snm-more-btn, .snm-customise-btn,
// .sidebar-toggle-button. The window UI's are fb-* classes from layout/top-bar.hbs, dock.hbs
// and taskbar.hbs. Entries for one shell only say so (`shell`); src/capture.mjs captures
// those for the shell the release renders, so a file is never captured twice.

const TABLE = '.next-table-wrapper';
const MAIN = 'main';
const OPEN_DROPDOWN = '.ember-basic-dropdown-content';

export default {
    area: 'general',
    defaultTheme: 'dark',
    themes: ['dark', 'light'],
    viewport: { width: 1440, height: 900 },
    entries: [
        // ── Dashboard ──────────────────────────────────────────────────────────────────
        { id: 'dashboard', file: 'console-dashboard', url: '/', waitFor: MAIN, extraSettleMs: 2500 },
        {
            id: 'dashboard-switch',
            shell: 'classic',
            file: 'console-dashboard-switch',
            url: '/',
            waitFor: MAIN,
            interact: async (page) => {
                // The first DropdownButton in the dashboard header carries the dashboard's name.
                await page.locator('main .ember-basic-dropdown-trigger').first().click();
            },
            waitForAfterInteract: OPEN_DROPDOWN,
            extraSettleMs: 1200,
        },
        {
            id: 'dashboard-add-widgets',
            shell: 'classic',
            file: 'console-dashboard-add-widgets',
            url: '/',
            waitFor: MAIN,
            interact: async (page) => {
                // "Add widgets" exists only on a custom dashboard; the system dashboard's menu
                // offers just "Create new Dashboard". Switch to the one GeneralSeeder created.
                await page.locator('main .ember-basic-dropdown-trigger').nth(0).click();
                await page.locator('.next-dd-item', { hasText: 'Operations Overview' }).first().click();
                await page.getByText('Operations Overview', { exact: true }).first().waitFor({ state: 'visible' });
                // The ellipsis menu beside the switcher: create, edit, add widgets, delete.
                await page.locator('main .ember-basic-dropdown-trigger').nth(1).click();
                await page
                    .getByText(/add widget/i)
                    .first()
                    .click();
            },
            waitForAfterInteract: '.next-content-overlay.is-open .next-content-overlay-panel, .fb-sheet',
            extraSettleMs: 1500,
            // The switch is saved server-side (is_default). Reset it, or console-dashboard in
            // the next theme pass shows the custom dashboard instead of the system one.
            cleanup: async (page) => {
                await page.evaluate(async () => {
                    const session = JSON.parse(localStorage.getItem('ember_simple_auth-session') || '{}');
                    await fetch('/int/v1/dashboards/reset-default', {
                        method: 'POST',
                        headers: { Accept: 'application/json', Authorization: `Bearer ${session?.authenticated?.token}` },
                    });
                });
            },
        },

        // The window UI's dashboard bar: Today / Week / Month, the dashboard picker, Customize
        // and + Widget, over the dashboard's grid.
        {
            id: 'canvas-dashboard-switch',
            file: 'console-dashboard-switch',
            shell: 'canvas',
            url: '/',
            waitFor: '.fb-dashboard-picker',
            interact: async (page) => {
                await page.locator('.fb-dashboard-picker .fb-chrome-menu-trigger').first().click();
            },
            waitForAfterInteract: '.fb-dashboard-picker .fb-chrome-menu-panel',
            extraSettleMs: 1200,
        },
        {
            id: 'canvas-dashboard-add-widgets',
            file: 'console-dashboard-add-widgets',
            shell: 'canvas',
            url: '/',
            waitFor: '.fb-dashboard-picker',
            interact: async (page) => {
                // + Widget on the system dashboard offers to make a dashboard of your own first;
                // on GeneralSeeder's custom one it opens the widget picker.
                await page.locator('.fb-dashboard-picker .fb-chrome-menu-trigger').first().click();
                await page.locator('.fb-dashboard-picker .fb-chrome-menu-panel').getByText('Operations Overview', { exact: true }).first().click();
                await page.locator('.fb-dashboard-picker .fb-chrome-menu-trigger', { hasText: 'Operations Overview' }).first().waitFor({ state: 'visible' });
                await page.locator('.fb-dashboard-bar .fb-view-switch-primary').first().click();
            },
            waitForAfterInteract: '.next-content-overlay.is-open .next-content-overlay-panel, .fb-sheet',
            extraSettleMs: 1500,
            // The switch is saved server-side (is_default); see dashboard-add-widgets.
            cleanup: async (page) => {
                await page.evaluate(async () => {
                    const session = JSON.parse(localStorage.getItem('ember_simple_auth-session') || '{}');
                    await fetch('/int/v1/dashboards/reset-default', {
                        method: 'POST',
                        headers: { Accept: 'application/json', Authorization: `Bearer ${session?.authenticated?.token}` },
                    });
                });
            },
        },

        // ── Header trays ───────────────────────────────────────────────────────────────
        {
            id: 'notification-tray',
            shell: 'classic',
            file: 'console-notification-tray',
            url: '/',
            waitFor: '.notification-tray',
            interact: async (page) => {
                await page.locator('.notification-tray .local-selector-tray-trigger').first().click();
            },
            waitForAfterInteract: '.notification-tray-panel',
            extraSettleMs: 1000,
        },
        { id: 'notifications', file: 'console-notifications-list', url: '/notifications', waitFor: MAIN, extraSettleMs: 1200 },
        {
            id: 'chat-tray',
            shell: 'classic',
            file: 'console-chat-tray',
            url: '/',
            waitFor: '.chat-tray',
            interact: async (page) => {
                await page.locator('.chat-tray .chat-tray-panel-trigger').first().click();
            },
            waitForAfterInteract: '.chat-inbox-panel',
            extraSettleMs: 1200,
        },
        {
            id: 'chat-window',
            shell: 'classic',
            file: 'console-chat-window',
            url: '/',
            waitFor: '.chat-tray',
            interact: async (page) => {
                await page.locator('.chat-tray .chat-tray-panel-trigger').first().click();
                await page.locator('.chat-inbox-panel').getByText('Dispatch Team').first().click();
            },
            extraSettleMs: 1500,
        },
        {
            id: 'locale-select',
            shell: 'classic',
            file: 'console-locale-select',
            url: '/',
            waitFor: '.locale-selector-tray',
            interact: async (page) => {
                await page.locator('.locale-selector-tray .local-selector-tray-trigger').first().click();
            },
            waitForAfterInteract: '.locale-selector-tray-content',
            extraSettleMs: 800,
        },

        // ── Navigation ─────────────────────────────────────────────────────────────────
        {
            id: 'navigation-extensions-menu',
            shell: 'classic',
            file: 'console-navigation-extensions-menu',
            url: '/',
            waitFor: '.snm-more-btn',
            interact: async (page) => {
                await page.locator('.snm-more-btn').first().click();
            },
            waitForAfterInteract: '.snm-dropdown',
            extraSettleMs: 800,
        },
        {
            id: 'navigation-customize',
            shell: 'classic',
            file: 'console-navigation-customize',
            url: '/',
            waitFor: '.snm-customise-btn',
            interact: async (page) => {
                await page.locator('.snm-customise-btn').first().click();
            },
            waitForAfterInteract: '.snm-customizer-panel',
            extraSettleMs: 800,
        },
        {
            id: 'navigation-sidebar',
            shell: 'classic',
            file: 'console-navigation-sidebar',
            url: '/fleet-ops',
            waitFor: '.sidebar-toggle-button',
            interact: async (page) => {
                await page.locator('.sidebar-toggle-button').first().click();
            },
            extraSettleMs: 1200,
        },

        // ── The window UI (canvas shell, v0.10.0 onwards) ────────────────────────────────
        // The same screens as the classic header and sidebar above, under the same names where
        // the screen is the same thing in the new UI (the notifications card is still the
        // notification tray, All apps is still the extensions menu), plus what is new: the
        // taskbar's workspaces, the search palette, the account menu and the sign-in page.
        {
            id: 'canvas-notification-tray',
            file: 'console-notification-tray',
            shell: 'canvas',
            url: '/',
            waitFor: '.fb-notification-panel-trigger',
            interact: async (page) => {
                await page.locator('.fb-notification-panel-trigger').first().click();
            },
            waitForAfterInteract: '.fb-notif',
            extraSettleMs: 1000,
        },
        {
            id: 'canvas-chat-tray',
            file: 'console-chat-tray',
            shell: 'canvas',
            url: '/',
            waitFor: '.fb-top-bar .chat-tray',
            interact: async (page) => {
                await page.locator('.fb-top-bar .chat-tray-panel-trigger').first().click();
            },
            waitForAfterInteract: '.fb-chat-card',
            extraSettleMs: 1200,
        },
        {
            id: 'canvas-chat-window',
            file: 'console-chat-window',
            shell: 'canvas',
            url: '/',
            waitFor: '.fb-top-bar .chat-tray',
            interact: async (page) => {
                await page.locator('.fb-top-bar .chat-tray-panel-trigger').first().click();
                await page.locator('.fb-chat-list').getByText('Dispatch Team').first().click();
            },
            waitForAfterInteract: '.fb-chat-main',
            extraSettleMs: 1500,
        },
        {
            // The account menu took over the locale tray: language, theme, account, sign out.
            id: 'canvas-locale-select',
            file: 'console-locale-select',
            shell: 'canvas',
            url: '/',
            waitFor: '.fb-top-bar-account-trigger',
            interact: async (page) => {
                await page.locator('.fb-top-bar-account-trigger').first().click();
                await page.locator('[data-account-row="language"]').first().click();
            },
            waitForAfterInteract: '.fb-account-menu',
            extraSettleMs: 1000,
        },
        {
            id: 'account-menu',
            file: 'console-account-menu',
            shell: 'canvas',
            url: '/',
            waitFor: '.fb-top-bar-account-trigger',
            interact: async (page) => {
                await page.locator('.fb-top-bar-account-trigger').first().click();
            },
            waitForAfterInteract: '.fb-account-menu',
            extraSettleMs: 1000,
        },
        {
            // All apps: every module, the dock's and the rest. The classic shell's "more" menu.
            id: 'canvas-navigation-extensions-menu',
            file: 'console-navigation-extensions-menu',
            shell: 'canvas',
            url: '/',
            waitFor: '.fb-dock-all-apps',
            interact: async (page) => {
                await page.locator('.fb-dock-all-apps').first().click();
            },
            waitForAfterInteract: '.fb-dock-apps-list',
            extraSettleMs: 1000,
        },
        {
            id: 'canvas-navigation-customize',
            file: 'console-navigation-customize',
            shell: 'canvas',
            url: '/',
            waitFor: '.fb-dock-all-apps',
            interact: async (page) => {
                await page.locator('.fb-dock-all-apps').first().click();
                await page.locator('.fb-dock-apps-customize').first().click();
            },
            waitForAfterInteract: '.fb-dock-customizer',
            extraSettleMs: 1000,
        },
        {
            // A module's pages pinned beside the page: the classic sidebar's successor. Opened
            // from the current module's dock button, which pins the menu on a wide window.
            id: 'canvas-navigation-sidebar',
            file: 'console-navigation-sidebar',
            shell: 'canvas',
            url: '/fleet-ops/manage/drivers',
            waitFor: '.fb-dock [data-dock-item="fleet-ops"]',
            interact: async (page) => {
                await page.locator('.fb-dock [data-dock-item="fleet-ops"]').first().click();
            },
            waitForAfterInteract: '.fb-dock-flyout.is-pinned:not([hidden]) .fb-dock-flyout-page',
            // The window UI's live map backdrop: captured again over Google Maps in the Google pass.
            map: { google: { waitFor: '.google-live-map-container .gm-style' } },
            extraSettleMs: 1500,
        },
        {
            id: 'workspaces-menu',
            file: 'console-workspaces-menu',
            shell: 'canvas',
            url: '/fleet-ops/manage/vehicles',
            waitFor: '.fb-taskbar-tabs [role="tab"]',
            interact: async (page) => {
                await page.locator('.fb-taskbar-workspace-trigger').first().click();
            },
            waitForAfterInteract: '.fb-taskbar-workspaces .fb-chrome-menu-panel',
            extraSettleMs: 1000,
        },
        {
            // The search palette (⌘K): pages, records and actions across every module.
            id: 'search-dialog',
            file: 'console-search-dialog',
            shell: 'canvas',
            url: '/',
            waitFor: '.fb-top-bar-search',
            interact: async (page) => {
                await page.locator('.fb-top-bar-search').first().click();
                await page.locator('.fb-command-palette-input').fill('Orders');
            },
            waitForAfterInteract: '.fb-command-palette [role="option"]',
            extraSettleMs: 1500,
        },
        {
            // Signed out: a context of its own with no session (src/capture.mjs).
            id: 'sign-in',
            file: 'console-sign-in-dialog',
            shell: 'canvas',
            anonymous: true,
            url: '/auth/login',
            waitFor: '.fb-auth-card',
            extraSettleMs: 1500,
        },

        // ── Account (the signed-in user) ───────────────────────────────────────────────
        { id: 'account', file: 'console-account', url: '/account', waitFor: MAIN, extraSettleMs: 1200 },
        { id: 'account-security', file: 'console-user-two-factor', url: '/account/auth', waitFor: MAIN, extraSettleMs: 1200 },
        { id: 'account-organizations', file: 'console-organizations-list', url: '/account/organizations', waitFor: MAIN, extraSettleMs: 1200 },

        // ── Organization settings ──────────────────────────────────────────────────────
        { id: 'organization-settings', file: 'console-organization-edit', url: '/settings', waitFor: MAIN, extraSettleMs: 1200 },
        { id: 'organization-two-factor', file: 'console-organization-two-factor', url: '/settings/two-fa', waitFor: MAIN, extraSettleMs: 1200 },
        { id: 'organization-notifications', file: 'console-organization-notifications', url: '/settings/notifications', waitFor: MAIN, extraSettleMs: 1200 },
    ],
};
