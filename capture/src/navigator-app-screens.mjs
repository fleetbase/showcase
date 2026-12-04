// capture/src/navigator-app-screens.mjs
//
// Every screenshot the Navigator app's Maestro flows (navigator-app/.maestro/screenshots) are
// expected to produce, in the order a driver walks through the app: grouped into the gallery's
// sections. The gallery lays them out from this list, so a screen the flows didn't reach shows as
// a gap instead of silently disappearing. Each name is captured dark (unsuffixed) and light
// (-light) on iOS and Android.
//
// Names the v2 screenshots on fleetbase.io already use are kept for the same screen (the
// "-screen" ones), so the pages that show them can move to the new images by path alone; screens
// new in v3 follow NAMING.md.

export const NAVIGATOR_APP_SECTIONS = [
    {
        key: 'sign-in',
        title: 'Sign in',
        note: 'Welcome, the phone screen, then email and password, to the driver’s day.',
        screens: [
            ['navigator-app-welcome-details', 'Welcome'],
            ['navigator-app-login-create', 'Sign in by phone'],
            ['navigator-app-login-create-password', 'Sign in by email'],
            ['navigator-app-home-screen', 'Today'],
        ],
    },
    {
        key: 'jobs',
        title: 'Jobs',
        note: 'Hafiz Rahman’s day in Singapore: two drops done, one on the way, two this afternoon, and a job on offer nearby, then one arriving for Mei Ling Tan in Jurong East.',
        screens: [
            ['navigator-app-orders-screen', 'Orders'],
            ['navigator-app-route-list', 'Today’s route'],
            ['navigator-app-order-screen', 'Order'],
            ['navigator-app-order-screen-route-details', 'Order: trip'],
            ['navigator-app-order-screen-customer-items-details', 'Order: items'],
            ['navigator-app-order-activity', 'Order activity'],
            ['navigator-app-order-change-destination', 'Change destination'],
            ['navigator-app-order-activity-update', 'Next step'],
            ['navigator-app-proof-create-signature', 'Signature'],
            ['navigator-app-offers-list', 'Offers'],
            ['navigator-app-offer-dialog', 'Incoming offer'],
        ],
    },
    {
        key: 'chat',
        title: 'Chat',
        note: 'The conversation with dispatch, with the photo the driver sent.',
        screens: [
            ['navigator-app-chats-screen', 'Chats'],
            ['navigator-app-chat-conversation-screen', 'Conversation'],
        ],
    },
    {
        key: 'vehicle',
        title: 'Me and the vehicle',
        note: 'The account, the profile, the driver’s van and its pre-trip checks.',
        screens: [
            ['navigator-app-account-screen', 'Me'],
            ['navigator-app-profile-screen', 'Profile'],
            ['navigator-app-vehicle-details', 'My vehicle'],
            ['navigator-app-inspections-list', 'Inspections'],
            ['navigator-app-inspection-create', 'Checklist'],
            ['navigator-app-inspection-details', 'Inspection result'],
        ],
    },
    {
        key: 'reports',
        title: 'Reports',
        note: 'Fuel reports and issues: the lists, one of each, and a new one of each, not sent.',
        screens: [
            ['navigator-app-fuel-reports-screen', 'Fuel reports'],
            ['navigator-app-fuel-report-details', 'Fuel report'],
            ['navigator-app-create-fuel-report-screen', 'New fuel report'],
            ['navigator-app-issues-list', 'Issues'],
            ['navigator-app-issue-details', 'Issue'],
            ['navigator-app-create-issue-screen', 'New issue'],
        ],
    },
    {
        key: 'account',
        title: 'Account',
        note: 'Earnings from the driver’s pay plan, and settings.',
        screens: [
            ['navigator-app-earnings-details', 'Earnings'],
            ['navigator-app-account-settings', 'Settings'],
        ],
    },
];

export const NAVIGATOR_APP_PLATFORMS = ['ios', 'android'];
export const NAVIGATOR_APP_THEMES = [
    ['dark', ''],
    ['light', '-light'],
];
