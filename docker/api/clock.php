<?php

// docker/api/clock.php — prepended to every PHP script in the API container (showcase-clock.ini).
//
// The browser's clock is frozen at the fixture date (capture/src/determinism.mjs FROZEN_TIME), but
// the API's is not, and the API works out a good deal of what the console shows from its own
// "now": a purchase order's "Chase · N days late", which lots have expired, an order's "Done by",
// a dashboard's last-7-days chart. Captured months after the fixture date, those read
// "332 days late", "Expired" and an empty chart — and differ on every run.
//
// So while scripts/capture.sh runs, the API's clock is frozen too: it writes the instant to
// storage/app/.showcase-clock and reloads Octane's workers, each of which runs this file once
// as it starts. With no such file this does nothing, which is how provisioning and seeding run.

(static function (): void {
    $flag = '/fleetbase/api/storage/app/.showcase-clock';
    $autoload = '/fleetbase/api/vendor/autoload.php';
    if (!is_file($flag) || !is_file($autoload)) {
        return;
    }

    $at = trim((string) @file_get_contents($flag));
    if ($at === '') {
        return;
    }

    require_once $autoload;
    if (!class_exists(\Carbon\Carbon::class)) {
        return;
    }

    try {
        $now = \Carbon\Carbon::parse($at);
    } catch (\Throwable $e) {
        return;
    }
    \Carbon\Carbon::setTestNow($now);
    \Carbon\CarbonImmutable::setTestNow($now->toImmutable());
})();
