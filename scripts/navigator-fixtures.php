// scripts/navigator-fixtures.php
//
// What the Navigator app build and its Maestro flows need from the seeded stack: the API key the
// app is built with, the driver who signs in, where he is, and the public ids of the records the
// flows open (their testIDs carry them: `order-<id>`, `channel-<id>`, `fuel-<id>`, …).
//
// It also gives the driver this run's password, NAVIGATOR_DRIVER_PASSWORD: the seeder leaves him
// one nobody knows, so a stack left running cannot be signed in to with a value from this
// repository. Through the model, so the hashing mutator runs.
//
// Like passenger-fixtures.php this is NOT a standalone script: scripts/mobile/navigator-fixtures.sh
// base64-encodes it and eval()s it inside `php artisan tinker --execute=...`, so it omits the
// opening <?php tag and uses fully-qualified class names.
//
// Prints one NAVIGATOR_FIXTURES={json} line, or NAVIGATOR_FIXTURES_ERROR=<reason>.

try {
    $company = \Fleetbase\Models\Company::where('name', getenv('SHOWCASE_ORG_NAME') ?: 'Fleetbase Pte Ltd')->first();
    if (!$company) {
        throw new \RuntimeException('showcase organization not found; seed first');
    }

    // The app's key: the unrestricted production credential the Developers area seeds. Before a
    // driver signs in, the app talks to the sign-in routes with it.
    $credential = \Fleetbase\Models\ApiCredential::where('company_uuid', $company->uuid)
        ->where('name', 'Production Backend')
        ->first();
    if (!$credential) {
        throw new \RuntimeException('API credential "Production Backend" not found; run seed.sh developers');
    }

    $seeded = function (string $modelClass, string $seedId) {
        return $modelClass::withoutGlobalScopes()->where('meta->seed', 'showcase-navigator')->where('meta->seed_id', $seedId)->first();
    };

    $driver = $seeded(\Fleetbase\FleetOps\Models\Driver::class, 'driver');
    $user   = $driver ? \Fleetbase\Models\User::where('uuid', $driver->user_uuid)->first() : null;
    if (!$driver || !$user?->email) {
        throw new \RuntimeException('seeded driver not found; run seed.sh navigator');
    }

    // The second driver, for the incoming offer only (see NavigatorSeeder::seedOfferDriver).
    $offerDriver = $seeded(\Fleetbase\FleetOps\Models\Driver::class, 'offer_driver');
    $offerUser   = $offerDriver ? \Fleetbase\Models\User::where('uuid', $offerDriver->user_uuid)->first() : null;
    if (!$offerDriver || !$offerUser?->email) {
        throw new \RuntimeException('seeded offer driver not found; run seed.sh navigator');
    }

    $password = getenv('NAVIGATOR_DRIVER_PASSWORD');
    if ($password) {
        foreach ([$user, $offerUser] as $account) {
            $account->password = $password;
            $account->save();
        }
    }

    $ids = [];
    foreach ([
        'route_order'     => [\Fleetbase\FleetOps\Models\Order::class, 'route'],
        'offer_order'     => [\Fleetbase\FleetOps\Models\Order::class, 'offer'],
        'dispatch_chat'   => [\Fleetbase\Models\ChatChannel::class, 'chat_dispatch'],
        'fuel_report'     => [\Fleetbase\FleetOps\Models\FuelReport::class, 'fuel_today'],
        'issue'           => [\Fleetbase\FleetOps\Models\Issue::class, 'issue_tyre'],
        'inspection_form' => [\Fleetbase\FleetOps\Models\InspectionForm::class, 'inspection_form'],
        // The failed check from earlier in the week, whose result the vehicle flow opens.
        'inspection_failed' => [\Fleetbase\FleetOps\Models\InspectionSubmission::class, 'inspection_earlier'],
        // Where the incoming offer's job is picked up and dropped off.
        'incoming_pickup'  => [\Fleetbase\FleetOps\Models\Place::class, 'place_jem'],
        'incoming_dropoff' => [\Fleetbase\FleetOps\Models\Place::class, 'place_jurongpoint'],
    ] as $key => [$modelClass, $seedId]) {
        $record = $seeded($modelClass, $seedId);
        if (!$record) {
            throw new \RuntimeException("seeded {$seedId} not found; run seed.sh navigator");
        }
        $ids[$key] = $record->public_id;
    }

    echo PHP_EOL . 'NAVIGATOR_FIXTURES=' . json_encode(array_merge([
        'api_key'         => $credential->key,
        'driver_email'    => $user->email,
        'driver_password' => (bool) $password,
        'driver'          => [
            'latitude'  => round((float) $driver->location?->getLat(), 6),
            'longitude' => round((float) $driver->location?->getLng(), 6),
        ],
        'offer_driver_email' => $offerUser->email,
        'offer_driver'       => [
            'id'        => $offerDriver->public_id,
            'latitude'  => round((float) $offerDriver->location?->getLat(), 6),
            'longitude' => round((float) $offerDriver->location?->getLng(), 6),
        ],
    ], $ids)) . PHP_EOL;
} catch (\Throwable $e) {
    echo PHP_EOL . 'NAVIGATOR_FIXTURES_ERROR=' . str_replace(["\n", "\r"], ' ', $e->getMessage()) . PHP_EOL;
}
