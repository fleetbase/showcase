<?php

namespace Database\Seeders\Showcase\Navigator;

use Database\Seeders\Showcase\Concerns\AnnouncesFixtures;
use Database\Seeders\Showcase\Concerns\SeedsShowcaseData;
use Database\Seeders\Showcase\Navigator\Concerns\BelongsToNavigator;
use Fleetbase\FleetOps\Models\Contact;
use Fleetbase\FleetOps\Models\Driver;
use Fleetbase\FleetOps\Models\DriverDutyPeriod;
use Fleetbase\FleetOps\Models\DriverPayPlan;
use Fleetbase\FleetOps\Models\Entity;
use Fleetbase\FleetOps\Models\FuelReport;
use Fleetbase\FleetOps\Models\InspectionForm;
use Fleetbase\FleetOps\Models\InspectionSubmission;
use Fleetbase\FleetOps\Models\Issue;
use Fleetbase\FleetOps\Models\Manifest;
use Fleetbase\FleetOps\Models\ManifestStop;
use Fleetbase\FleetOps\Models\Order;
use Fleetbase\FleetOps\Models\OrderOffer;
use Fleetbase\FleetOps\Models\Payload;
use Fleetbase\FleetOps\Models\Place;
use Fleetbase\FleetOps\Models\Proof;
use Fleetbase\FleetOps\Models\TrackingNumber;
use Fleetbase\FleetOps\Models\TrackingStatus;
use Fleetbase\FleetOps\Models\Vehicle;
use Fleetbase\FleetOps\Models\Waypoint;
use Fleetbase\FleetOps\Support\FleetOps;
use Fleetbase\Models\ChatAttachment;
use Fleetbase\Models\ChatChannel;
use Fleetbase\Models\ChatMessage;
use Fleetbase\Models\ChatParticipant;
use Fleetbase\Models\ChatReceipt;
use Fleetbase\Models\Company;
use Fleetbase\Models\File;
use Fleetbase\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * The Navigator app's world: one driver's working day, as the v3 driver app shows it.
 *
 *   - Hafiz Rahman, online since the morning in a Toyota HiAce, signing in with his email and the
 *     password the capture sets (scripts/navigator-fixtures.php);
 *   - today's route: a produce run from the Ubi hub with four drops, two of them done and the
 *     driver on the way to the third (NAV-3001), two orders already finished this morning and
 *     two more later today, so the route the server builds from them (a Manifest, made on the
 *     app's first read) has waypoints behind, one active and some ahead;
 *   - an order for tomorrow, finished orders on the days before (the week's earnings), and an
 *     open offer near him;
 *   - a chat with dispatch (text and a photo) and the order's own thread, fuel reports, issues in
 *     three states, a published pre-trip inspection with his checks, and a pay plan that shows
 *     him what he earns.
 *
 * Its own area, kept out of `ShowcaseSeeder` like Passenger: an online driver, an open offer and
 * a route in progress would change the console's Fleet-Ops screens. `./scripts/seed.sh navigator`
 * after the organization and its API key (Developers).
 *
 * TIMES. The app works from the real clock, not the fixture clock: "today" is the day the server
 * builds a route for and the day the earnings count. So, unlike the other areas, everything here
 * is placed on the run's Singapore date at a fixed time of day (today 09:05, yesterday 15:40),
 * which keeps the times on screen the same from run to run. Only the offer is placed relative
 * to now, because the offer dispatcher only looks at orders dispatched within the last few days.
 */
class NavigatorSeeder extends Seeder
{
    use SeedsShowcaseData;
    use BelongsToNavigator;
    use AnnouncesFixtures;

    /** The driver's sign-in, with the password scripts/navigator-fixtures.php sets per run. */
    public const DRIVER_EMAIL = 'hafiz.rahman@demo.fleetbase.io';

    public const DRIVER_PHONE = '+6581000401';

    /** Where the driver is: Nicoll Highway, between the second and third drops. The capture puts the device here. */
    public const DRIVER_LOCATION = [1.29902, 103.86512];

    /**
     * The second driver, only for the incoming offer: the capture signs in as her last and asks
     * the API for a new ad-hoc job near her, which the app raises over Home. She is in Jurong
     * East, 14 km from Hafiz, outside the 6 km an ad-hoc job is offered within, so nothing
     * offered to her ever reaches his screens (and his offer never reaches hers).
     */
    public const OFFER_DRIVER_EMAIL = 'mei.ling.tan@demo.fleetbase.io';

    public const OFFER_DRIVER_PHONE = '+6581000402';

    public const OFFER_DRIVER_LOCATION = [1.33315, 103.74220];

    public const TIMEZONE = 'Asia/Singapore';

    public function run(): void
    {
        $company = $this->prepareCompany();
        if (!$company) {
            return;
        }

        try {
            $this->purgeSeedData();

            $places     = $this->seedPlaces($company);
            $customers  = $this->seedCustomers($company);
            $dispatcher = $this->seedDispatcher($company);
            $plan       = $this->seedPayPlan($company);
            [$driver, $user, $vehicle] = $this->seedDriver($company, $plan);
            $offerDriver = $this->seedOfferDriver($company);
            $config = FleetOps::createTransportConfig($company);

            $orders = [];
            foreach ($this->orderFixtures() as $seedId => $spec) {
                $orders[$seedId] = $this->seedOrder($company, $config, $seedId, $spec, $places, $customers, $driver, $vehicle, $dispatcher);
            }
            $this->finishOrders($orders, $driver);
            $this->rewriteTrackingNumbers($company, $orders);
            $this->seedOffer($company, $orders['offer'], $driver);

            $channels = $this->seedChats($company, $dispatcher, $user, $orders['route']);
            $reports  = $this->seedFuelReports($company, $driver, $vehicle, $user);
            $issues   = $this->seedIssues($company, $driver, $vehicle, $user, $orders);
            $form     = $this->seedInspections($company, $driver, $vehicle, $user);

            $this->command?->info('Seeded ' . $this->seedName() . ' fixtures for company: ' . $company->public_id);
            $this->announceFixtures([
                'navigator-driver'          => $driver->public_id,
                'navigator-route-order'     => $orders['route']->public_id,
                'navigator-offer-order'     => $orders['offer']->public_id,
                'navigator-dispatch-chat'   => $channels['dispatch']->public_id,
                'navigator-fuel-report'     => $reports['today']->public_id,
                'navigator-issue'           => $issues['tyre']->public_id,
                'navigator-inspection-form' => $form->public_id,
                'navigator-offer-driver'    => $offerDriver->public_id,
            ]);
        } catch (\Throwable $e) {
            echo PHP_EOL . 'SHOWCASE_ERROR=' . $e->getMessage() . PHP_EOL;
            echo $e->getTraceAsString() . PHP_EOL;
        }
    }

    // ── Time ────────────────────────────────────────────────────────────────────────────

    /** A time of day on the run's Singapore date (or a day either side), in UTC as the API stores it. */
    protected function at(int $days, string $time): Carbon
    {
        return Carbon::now(static::TIMEZONE)->startOfDay()->addDays($days)->setTimeFromTimeString($time)->utc();
    }

    // ── Purge ───────────────────────────────────────────────────────────────────────────

    public function purgeSeedData(): void
    {
        // As ShowcaseSeeder does: the rows point at each other, so no delete order satisfies
        // every foreign key.
        Schema::disableForeignKeyConstraints();
        try {
            $this->purgeRows();
        } finally {
            Schema::enableForeignKeyConstraints();
        }
    }

    protected function purgeRows(): void
    {
        $driverUuid = $this->derivedUuid(Driver::class, ['_key' => $this->fixtureKey('driver')]);
        $orderUuids = $this->seededQuery(Order::class)->withoutGlobalScopes()->pluck('uuid');

        // What the server and the app made from the seeded rows: the driver's routes and duty
        // periods, offers and proofs on the seeded orders, the orders' own chat threads.
        $manifestUuids = Manifest::withoutGlobalScopes()->where('driver_uuid', $driverUuid)->pluck('uuid');
        $this->wipe(ManifestStop::class, fn ($query) => $query->whereIn('manifest_uuid', $manifestUuids));
        $this->wipe(Manifest::class, fn ($query) => $query->whereIn('uuid', $manifestUuids));
        $this->wipe(DriverDutyPeriod::class, fn ($query) => $query->where('driver_uuid', $driverUuid));
        $this->wipe(OrderOffer::class, fn ($query) => $query->whereIn('order_uuid', $orderUuids));
        $this->wipe(Proof::class, fn ($query) => $query->whereIn('order_uuid', $orderUuids));

        $channelUuids = $this->seededQuery(ChatChannel::class)->pluck('uuid');
        foreach ($orderUuids as $orderUuid) {
            $channelUuids = $channelUuids->merge(ChatChannel::where('meta->order_uuid', $orderUuid)->pluck('uuid'));
        }
        $messageUuids = ChatMessage::whereIn('chat_channel_uuid', $channelUuids)->pluck('uuid');
        $this->wipe(ChatReceipt::class, fn ($query) => $query->whereIn('chat_message_uuid', $messageUuids));
        $this->wipe(ChatAttachment::class, fn ($query) => $query->whereIn('chat_channel_uuid', $channelUuids));
        $this->wipe(ChatMessage::class, fn ($query) => $query->whereIn('chat_channel_uuid', $channelUuids));
        $this->wipe(ChatParticipant::class, fn ($query) => $query->whereIn('chat_channel_uuid', $channelUuids));
        $this->wipe(ChatChannel::class, fn ($query) => $query->whereIn('uuid', $channelUuids));

        $trackingUuids = $this->seededQuery(TrackingNumber::class)->pluck('uuid');
        $this->wipe(TrackingStatus::class, fn ($query) => $query->whereIn('tracking_number_uuid', $trackingUuids));
        $this->purgeModel(TrackingNumber::class);
        $this->purgeModel(Entity::class);
        $this->purgeModel(Waypoint::class);
        Order::withoutGlobalScopes()->whereIn('uuid', $orderUuids)->forceDelete();
        $this->purgeModel(Payload::class);

        foreach ($this->seededQuery(InspectionForm::class)->get() as $form) {
            if (method_exists($form, 'fields')) {
                $form->fields()->forceDelete();
            }
            if (method_exists($form, 'fieldGroups')) {
                $form->fieldGroups()->forceDelete();
            }
        }
        $this->purgeModel(InspectionSubmission::class);
        $this->purgeModel(InspectionForm::class);
        $this->purgeModel(Issue::class);
        $this->purgeModel(FuelReport::class);
        $this->purgeModel(File::class);
        $this->wipe(DriverPayPlan::class, fn ($query) => $query->where('uuid', $this->derivedUuid(DriverPayPlan::class, ['_key' => $this->fixtureKey('pay_plan')])));

        $this->purgeModel(Driver::class);
        $this->purgeModel(Vehicle::class);
        $this->purgeModel(Place::class);
        $this->purgeModel(Contact::class);
        $this->purgeModel(User::class);
    }

    /** Hard-deletes the rows a query selects, on a table that may not exist on an older release. */
    protected function wipe(string $modelClass, \Closure $scope): void
    {
        /** @var Model $model */
        $model = new $modelClass();
        if (!Schema::hasTable($model->getTable())) {
            return;
        }

        $query = $scope($modelClass::query()->withoutGlobalScopes());
        if (in_array(SoftDeletes::class, class_uses_recursive($modelClass), true)) {
            $query->forceDelete();

            return;
        }
        $query->delete();
    }

    // ── Places and people ───────────────────────────────────────────────────────────────

    /** seed id => [name, street, lat, lng]. Real Singapore addresses; the businesses are fictional tenants. */
    protected function placeFixtures(): array
    {
        return [
            'hub'        => ['Fleetbase Ubi Hub', '10 Ubi Crescent', 1.32966, 103.89874],
            'plq'        => ['Paya Lebar Quarter', '10 Paya Lebar Road', 1.31720, 103.89251],
            'kallang'    => ['Kallang Wave Mall', '1 Stadium Place', 1.30273, 103.87518],
            'suntec'     => ['Suntec City Tower 3', '8 Temasek Boulevard', 1.29530, 103.85900],
            'raffles'    => ['Raffles City Shopping Centre', '252 North Bridge Road', 1.29393, 103.85312],
            'bugis'      => ['Bugis Junction', '200 Victoria Street', 1.29932, 103.85532],
            'citysquare' => ['City Square Mall', '180 Kitchener Road', 1.31143, 103.85649],
            'mbfc'       => ['Marina Bay Financial Centre', '10 Marina Boulevard', 1.27968, 103.85404],
            'chinatown'  => ['Chinatown Point', '133 New Bridge Road', 1.28492, 103.84434],
            'tiongbahru' => ['Tiong Bahru Plaza', '302 Tiong Bahru Road', 1.28651, 103.82699],
            'changi'     => ['Changi Business Park', '2 Changi Business Park Avenue 1', 1.33431, 103.96253],
            'millenia'   => ['Millenia Walk', '9 Raffles Boulevard', 1.29178, 103.86031],
            // The incoming offer's job (made by the capture through the API), near Mei Ling.
            'jem'         => ['JEM', '50 Jurong Gateway Road', 1.33337, 103.74336],
            'jurongpoint' => ['Jurong Point', '1 Jurong West Central 2', 1.33970, 103.70660],
            'gardens'    => ['Gardens by the Bay', '18 Marina Gardens Drive', 1.28160, 103.86363],
        ];
    }

    protected function seedPlaces(Company $company): array
    {
        $places = [];
        foreach ($this->placeFixtures() as $seedId => [$name, $street, $lat, $lng]) {
            $places[$seedId] = $this->createRecord(Place::class, [
                '_key'         => $this->fixtureKey('place_' . $seedId),
                'company_uuid' => $company->uuid,
                'name'         => $name,
                'street1'      => $street,
                'city'         => 'Singapore',
                'country'      => 'SG',
                'location'     => $this->point($lat, $lng),
                'meta'         => $this->meta('place_' . $seedId),
            ]);
        }

        return $places;
    }

    /** seed id => [name, phone, email]. The businesses the orders are for. */
    protected function customerFixtures(): array
    {
        return [
            'harvest' => ['Harvest Lane Produce', '+6561000401', 'orders@harvestlane.example.test'],
            'florist' => ['Marina Bay Florist', '+6561000402', 'hello@marinaflorist.example.test'],
            'bakery'  => ['Tiong Bahru Bakehouse', '+6561000403', 'kitchen@tbbakehouse.example.test'],
        ];
    }

    protected function seedCustomers(Company $company): array
    {
        $customers = [];
        foreach ($this->customerFixtures() as $seedId => [$name, $phone, $email]) {
            // Without events: Contact's observer would make each customer a user account.
            $customers[$seedId] = $this->createRecord(Contact::class, [
                '_key'         => $this->fixtureKey('customer_' . $seedId),
                'company_uuid' => $company->uuid,
                'name'         => $name,
                'phone'        => $phone,
                'email'        => $email,
                'type'         => 'customer',
                'meta'         => $this->meta('customer_' . $seedId),
            ], true);
        }

        return $customers;
    }

    /** The dispatcher the driver chats with. */
    protected function seedDispatcher(Company $company): User
    {
        return $this->createRecord(User::class, [
            '_key'              => $this->fixtureKey('dispatcher'),
            'company_uuid'      => $company->uuid,
            'name'              => 'Priya Nair',
            'email'             => 'priya.nair@demo.fleetbase.io',
            'phone'             => '+6581000400',
            'password'          => Str::random(40),
            'type'              => 'user',
            'status'            => 'active',
            'timezone'          => static::TIMEZONE,
            'country'           => 'SG',
            'email_verified_at' => $this->timestamp(-24 * 30),
            'meta'              => $this->meta('dispatcher'),
        ]);
    }

    /**
     * The driver's own pay plan, not the company's default, so nothing else in the organization
     * changes: S$6.50 a job plus S$1.20 for each waypoint after the first, shown to him.
     */
    protected function seedPayPlan(Company $company): ?DriverPayPlan
    {
        if (!Schema::hasTable('driver_pay_plans')) {
            return null;
        }

        return $this->createRecord(DriverPayPlan::class, [
            '_key'         => $this->fixtureKey('pay_plan'),
            'company_uuid' => $company->uuid,
            'name'         => 'Produce runs',
            'description'  => 'Per job, with an extra for each waypoint.',
            'is_default'   => false,
            'pays_per_job' => true,
            'shows_pay'    => true,
            'rule'         => [
                'base'   => ['type' => 'fixed', 'amount' => 650, 'percent' => 0, 'fee_basis' => 'delivery_fee', 'hourly_basis' => 'on_job'],
                'extras' => [
                    'per_km'       => ['on' => false, 'amount' => 0],
                    'per_waypoint' => ['on' => true, 'amount' => 120],
                    'per_item'     => ['on' => false, 'amount' => 0],
                    'attempt'      => ['on' => false, 'amount' => 0],
                    'waiting'      => ['on' => false, 'amount_per_min' => 0, 'free_minutes' => 10],
                    'tips'         => ['on' => true],
                ],
                'limits'  => ['min' => null, 'max' => null],
                'bonuses' => [],
            ],
        ]);
    }

    /** @return array{0: Driver, 1: User, 2: Vehicle} */
    protected function seedDriver(Company $company, ?DriverPayPlan $plan): array
    {
        [$lat, $lng] = static::DRIVER_LOCATION;

        // A password nobody knows: the capture sets its own for each run, so a seeded stack left
        // running cannot be signed in to with a value from this repository.
        $user = $this->createRecord(User::class, [
            '_key'              => $this->fixtureKey('driver_user'),
            'company_uuid'      => $company->uuid,
            'name'              => 'Hafiz Rahman',
            'email'             => static::DRIVER_EMAIL,
            'phone'             => static::DRIVER_PHONE,
            'password'          => Str::random(40),
            'type'              => 'driver',
            'status'            => 'active',
            'timezone'          => static::TIMEZONE,
            'country'           => 'SG',
            'email_verified_at' => $this->timestamp(-24 * 120),
            'phone_verified_at' => $this->timestamp(-24 * 120),
            'meta'              => $this->meta('driver_user'),
        ]);

        $vehicle = $this->createRecord(Vehicle::class, [
            '_key'          => $this->fixtureKey('vehicle'),
            'company_uuid'  => $company->uuid,
            'make'          => 'Toyota',
            'model'         => 'HiAce',
            'year'          => '2024',
            'trim'          => 'Panel Van',
            'color'         => 'White',
            'type'          => 'van',
            'status'        => 'active',
            'online'        => true,
            'plate_number'  => 'GBC 2468 M',
            'vin'           => 'JTFSX23P406123468',
            'fuel_type'     => 'diesel',
            'odometer'      => '84215',
            'odometer_unit' => 'km',
            'location'      => $this->point($lat, $lng),
            'currency'      => 'SGD',
            'meta'          => $this->meta('vehicle'),
        ]);

        // With events: DriverObserver opens the duty period from `online_since`, which the home
        // screen counts the time online from.
        $driver = $this->createRecord(Driver::class, [
            '_key'                   => $this->fixtureKey('driver'),
            'company_uuid'           => $company->uuid,
            'user_uuid'              => $user->uuid,
            'vehicle_uuid'           => $vehicle->uuid,
            'driver_pay_plan_uuid'   => $plan?->uuid,
            'drivers_license_number' => 'S8100401H',
            'location'               => $this->point($lat, $lng),
            'country'                => 'SG',
            'currency'               => 'SGD',
            'city'                   => 'Singapore',
            'online'                 => true,
            'online_since'           => $this->at(0, '07:45'),
            'status'                 => 'active',
            'current_status'         => 'available',
            'meta'                   => $this->meta('driver'),
        ]);

        return [$driver, $user, $vehicle];
    }

    /** Mei Ling: online in Jurong East with nothing assigned, waiting for the incoming offer. */
    protected function seedOfferDriver(Company $company): Driver
    {
        [$lat, $lng] = static::OFFER_DRIVER_LOCATION;

        $user = $this->createRecord(User::class, [
            '_key'              => $this->fixtureKey('offer_driver_user'),
            'company_uuid'      => $company->uuid,
            'name'              => 'Mei Ling Tan',
            'email'             => static::OFFER_DRIVER_EMAIL,
            'phone'             => static::OFFER_DRIVER_PHONE,
            'password'          => Str::random(40),
            'type'              => 'driver',
            'status'            => 'active',
            'timezone'          => static::TIMEZONE,
            'country'           => 'SG',
            'email_verified_at' => $this->timestamp(-24 * 90),
            'phone_verified_at' => $this->timestamp(-24 * 90),
            'meta'              => $this->meta('offer_driver_user'),
        ]);

        return $this->createRecord(Driver::class, [
            '_key'                   => $this->fixtureKey('offer_driver'),
            'company_uuid'           => $company->uuid,
            'user_uuid'              => $user->uuid,
            'drivers_license_number' => 'S8100402J',
            'location'               => $this->point($lat, $lng),
            'country'                => 'SG',
            'currency'               => 'SGD',
            'city'                   => 'Singapore',
            'online'                 => true,
            'online_since'           => $this->at(0, '08:30'),
            // Ad-hoc jobs are offered to drivers who are online and `available` (DriverMatching).
            'status'                 => 'available',
            'current_status'         => 'available',
            'meta'                   => $this->meta('offer_driver'),
        ]);
    }

    // ── Orders ──────────────────────────────────────────────────────────────────────────

    /**
     * seed id => the order. `history` is the order's tracking statuses, [code, time]; `stops`
     * are the waypoints between pickup and dropoff, [place, history]; `items` are
     * [name, kg, the place it goes to]. `driver: false` leaves it unassigned (the offer).
     */
    protected function orderFixtures(): array
    {
        return [
            // Finished before the route: they come off the route as waypoints already done.
            'early_bugis' => [
                'internal_id' => 'NAV-2998', 'customer' => 'harvest', 'pickup' => 'hub', 'dropoff' => 'bugis', 'status' => 'completed',
                'history'     => [['CREATED', 0, '07:10'], ['DISPATCHED', 0, '07:15'], ['STARTED', 0, '07:58'], ['ENROUTE', 0, '07:59'], ['COMPLETED', 0, '08:24']],
                'items'       => [['Leafy greens, 6 trays', 9, 'bugis'], ['Herb box', 2, 'bugis']],
                'distance'    => 9800, 'time' => 1560,
            ],
            'early_citysquare' => [
                'internal_id' => 'NAV-2999', 'customer' => 'harvest', 'pickup' => 'hub', 'dropoff' => 'citysquare', 'status' => 'completed',
                'history'     => [['CREATED', 0, '07:12'], ['DISPATCHED', 0, '07:15'], ['STARTED', 0, '08:30'], ['ENROUTE', 0, '08:31'], ['COMPLETED', 0, '08:52']],
                'items'       => [['Citrus crate', 14, 'citysquare']],
                'distance'    => 6400, 'time' => 1260,
            ],
            // The route: four drops of one produce run, two done, on the way to Suntec.
            'route' => [
                'internal_id' => 'NAV-3001', 'customer' => 'harvest', 'pickup' => 'hub', 'dropoff' => 'raffles', 'status' => 'enroute',
                'history'     => [['CREATED', 0, '07:20'], ['DISPATCHED', 0, '07:25'], ['STARTED', 0, '09:05'], ['ENROUTE', 0, '09:06']],
                'stops'       => [
                    ['plq', [['CREATED', 0, '07:20'], ['COMPLETED', 0, '09:31']]],
                    ['kallang', [['CREATED', 0, '07:20'], ['COMPLETED', 0, '09:52']]],
                    ['suntec', [['CREATED', 0, '07:20'], ['ENROUTE', 0, '09:58']]],
                ],
                'current'     => 'suntec',
                'items'       => [
                    ['Apple crate', 18, 'plq'], ['Salad greens, 4 trays', 7, 'plq'],
                    ['Citrus crate', 14, 'kallang'],
                    ['Apple crate', 18, 'suntec'], ['Herb box', 2, 'suntec'], ['Berry punnets, 24', 6, 'suntec'],
                    ['Mixed vegetables, 3 boxes', 21, 'raffles'],
                ],
                'pod'         => 'signature',
                'notes'       => 'Suntec: loading bay on the Temasek Boulevard side. Raffles City: kitchen entrance B1.',
                'distance'    => 14200, 'time' => 2880,
            ],
            'afternoon_mbfc' => [
                'internal_id' => 'NAV-3002', 'customer' => 'florist', 'pickup' => 'hub', 'dropoff' => 'mbfc', 'status' => 'dispatched', 'scheduled' => [0, '14:00'],
                'history'     => [['CREATED', 0, '07:30'], ['DISPATCHED', 0, '07:32']],
                'items'       => [['Flower buckets, 8', 16, 'mbfc'], ['Vase carton', 5, 'mbfc']],
                'distance'    => 13100, 'time' => 1740,
            ],
            'afternoon_tiongbahru' => [
                'internal_id' => 'NAV-3003', 'customer' => 'bakery', 'pickup' => 'chinatown', 'dropoff' => 'tiongbahru', 'status' => 'dispatched', 'scheduled' => [0, '16:30'],
                'history'     => [['CREATED', 0, '07:35'], ['DISPATCHED', 0, '07:36']],
                'items'       => [['Flour sacks, 4', 40, 'tiongbahru']],
                'distance'    => 2600, 'time' => 720,
            ],
            'tomorrow_changi' => [
                'internal_id' => 'NAV-3004', 'customer' => 'harvest', 'pickup' => 'hub', 'dropoff' => 'changi', 'status' => 'dispatched', 'scheduled' => [1, '09:30'],
                'history'     => [['CREATED', 0, '07:40'], ['DISPATCHED', 0, '07:41']],
                'items'       => [['Fruit boxes, 12', 30, 'changi']],
                'distance'    => 8100, 'time' => 960,
            ],
            // Earlier this week: the week's earnings.
            'past_1' => [
                'internal_id' => 'NAV-2991', 'customer' => 'florist', 'pickup' => 'hub', 'dropoff' => 'mbfc', 'status' => 'completed',
                'history'     => [['CREATED', -1, '13:00'], ['DISPATCHED', -1, '13:05'], ['STARTED', -1, '15:10'], ['ENROUTE', -1, '15:11'], ['COMPLETED', -1, '15:40']],
                'items'       => [['Flower buckets, 6', 12, 'mbfc']],
                'distance'    => 13100, 'time' => 1740,
            ],
            'past_2' => [
                'internal_id' => 'NAV-2987', 'customer' => 'bakery', 'pickup' => 'chinatown', 'dropoff' => 'tiongbahru', 'status' => 'completed',
                'history'     => [['CREATED', -2, '08:00'], ['DISPATCHED', -2, '08:05'], ['STARTED', -2, '10:15'], ['ENROUTE', -2, '10:16'], ['COMPLETED', -2, '10:31']],
                'items'       => [['Flour sacks, 4', 40, 'tiongbahru']],
                'distance'    => 2600, 'time' => 720,
            ],
            'past_3' => [
                'internal_id' => 'NAV-2984', 'customer' => 'harvest', 'pickup' => 'hub', 'dropoff' => 'changi', 'status' => 'completed',
                'history'     => [['CREATED', -2, '07:00'], ['DISPATCHED', -2, '07:05'], ['STARTED', -2, '08:20'], ['ENROUTE', -2, '08:21'], ['COMPLETED', -2, '08:47']],
                'items'       => [['Fruit boxes, 10', 25, 'changi']],
                'distance'    => 8100, 'time' => 960,
            ],
            // Offered to him, not assigned: Millenia Walk is a few hundred metres away.
            'offer' => [
                'internal_id' => 'NAV-3010', 'customer' => 'florist', 'pickup' => 'millenia', 'dropoff' => 'gardens', 'status' => 'dispatched', 'driver' => false,
                'history'     => [['CREATED', null, '-6'], ['DISPATCHED', null, '-2']],
                'items'       => [['Event flowers, 10 buckets', 20, 'gardens']],
                'distance'    => 2300, 'time' => 540,
            ],
        ];
    }

    /** A history entry's time: [days, HH:MM] on the run's date, or [null, minutes from now]. */
    protected function historyAt(array $entry): Carbon
    {
        [, $days, $time] = $entry;

        return $days === null ? Carbon::now()->utc()->addMinutes((int) $time) : $this->at($days, $time);
    }

    protected function seedOrder(Company $company, $config, string $seedId, array $spec, array $places, array $customers, Driver $driver, Vehicle $vehicle, User $dispatcher): Order
    {
        $assigned  = $spec['driver'] ?? true;
        $history   = $spec['history'];
        $times     = array_combine(array_column($history, 0), array_map(fn ($entry) => $this->historyAt($entry), $history));
        $createdAt = reset($times);
        $last      = end($times);
        $pod       = $spec['pod'] ?? null;

        /** @var Payload $payload */
        $payload = $this->createRecord(Payload::class, [
            '_key'         => $this->fixtureKey($seedId . '_payload'),
            'company_uuid' => $company->uuid,
            'pickup_uuid'  => $places[$spec['pickup']]->uuid,
            'dropoff_uuid' => $places[$spec['dropoff']]->uuid,
            'type'         => 'transport',
            'meta'         => $this->meta($seedId . '_payload'),
            'created_at'   => $createdAt,
            'updated_at'   => $createdAt,
        ], true);

        $waypoints = [];
        foreach ($spec['stops'] ?? [] as $index => [$placeId]) {
            $waypoints[$placeId] = $this->createRecord(Waypoint::class, [
                '_key'          => $this->fixtureKey($seedId . '_waypoint_' . ($index + 1)),
                'company_uuid'  => $company->uuid,
                'payload_uuid'  => $payload->uuid,
                'place_uuid'    => $places[$placeId]->uuid,
                'customer_uuid' => $customers[$spec['customer']]->uuid,
                'customer_type' => Contact::class,
                'type'          => 'dropoff',
                'order'         => $index + 1,
                'service_time'  => 300,
                'pod_required'  => (bool) $pod,
                'pod_method'    => $pod,
                'created_at'    => $createdAt,
                'updated_at'    => $createdAt,
            ], true);
        }

        // Created as dispatched, and finished afterwards (finishOrders): an order that is
        // already completed when it is assigned never joins the driver's route, while one
        // completed later stays on it as waypoints done.
        $status = $spec['status'] === 'completed' ? 'dispatched' : $spec['status'];

        /** @var Order $order */
        $order = $this->createRecord(Order::class, [
            '_key'                  => $this->fixtureKey($seedId),
            'internal_id'           => $spec['internal_id'],
            'company_uuid'          => $company->uuid,
            'payload_uuid'          => $payload->uuid,
            'order_config_uuid'     => $config->uuid,
            'customer_uuid'         => $customers[$spec['customer']]->uuid,
            'customer_type'         => Contact::class,
            'driver_assigned_uuid'  => $assigned ? $driver->uuid : null,
            'vehicle_assigned_uuid' => $assigned ? $vehicle->uuid : null,
            'created_by_uuid'       => $dispatcher->uuid,
            'updated_by_uuid'       => $dispatcher->uuid,
            'scheduled_at'          => isset($spec['scheduled']) ? $this->at($spec['scheduled'][0], $spec['scheduled'][1]) : null,
            'dispatched'            => isset($times['DISPATCHED']),
            'dispatched_at'         => $times['DISPATCHED'] ?? null,
            'started'               => isset($times['STARTED']),
            'started_at'            => $times['STARTED'] ?? null,
            'adhoc'                 => !$assigned,
            'type'                  => 'transport',
            'status'                => $status,
            'notes'                 => $spec['notes'] ?? null,
            'pod_required'          => (bool) $pod,
            'pod_method'            => $pod ?? 'scan',
            'distance'              => $spec['distance'],
            'time'                  => $spec['time'],
            'meta'                  => $this->meta($seedId),
            'created_at'            => $createdAt,
            'updated_at'            => $spec['status'] === 'completed' ? $times['ENROUTE'] : $last,
        ]);

        $orderHistory = $spec['status'] === 'completed' ? array_values(array_filter($history, fn ($entry) => $entry[0] !== 'COMPLETED')) : $history;
        $tracking     = $this->trackingNumber($company, $order, $seedId, $orderHistory, $places[$spec['pickup']], $places[$spec['dropoff']]);
        Order::withoutGlobalScopes()->whereKey($order->getKey())->update(['tracking_number_uuid' => $tracking->uuid, 'status' => $status]);

        foreach ($spec['stops'] ?? [] as $index => [$placeId, $stopHistory]) {
            $stopTracking = $this->trackingNumber($company, $waypoints[$placeId], $seedId . '_waypoint_' . ($index + 1), $stopHistory, $places[$placeId], $places[$placeId]);
            Waypoint::withoutGlobalScopes()->whereKey($waypoints[$placeId]->getKey())->update(['tracking_number_uuid' => $stopTracking->uuid]);
        }
        if (!empty($spec['current'])) {
            Payload::withoutGlobalScopes()->whereKey($payload->getKey())->update(['current_waypoint_uuid' => $places[$spec['current']]->uuid]);
        }

        foreach ($spec['items'] as $index => [$name, $kg, $placeId]) {
            $this->createRecord(Entity::class, [
                '_key'                 => $this->fixtureKey($seedId . '_item_' . ($index + 1)),
                'company_uuid'         => $company->uuid,
                'payload_uuid'         => $payload->uuid,
                'tracking_number_uuid' => $tracking->uuid,
                'destination_uuid'     => $places[$placeId]->uuid,
                'internal_id'          => $spec['internal_id'] . '-' . ($index + 1),
                'name'                 => $name,
                'type'                 => 'parcel',
                'description'          => 'Keep chilled.',
                'weight'               => $kg,
                'weight_unit'          => 'kg',
                'length'               => 60,
                'width'                => 40,
                'height'               => 30,
                'dimensions_unit'      => 'cm',
                'currency'             => 'SGD',
                'meta'                 => $this->meta($seedId . '_item_' . ($index + 1)),
                'created_at'           => $createdAt,
                'updated_at'           => $createdAt,
            ], true);
        }

        return Order::withoutGlobalScopes()->whereKey($order->getKey())->first();
    }

    /**
     * A tracking number for an order or a waypoint, with its statuses.
     *
     * TrackingNumberObserver::created adds a "created" status at the current time and resets the
     * owner's status; the status is put back by the caller, and the observer's row is replaced
     * by the seeded history, each with its own time. `status_uuid` points at the last one: that
     * is what the server reads as where the order or waypoint is.
     */
    protected function trackingNumber(Company $company, Model $owner, string $seedId, array $history, Place $from, Place $to): TrackingNumber
    {
        /** @var TrackingNumber $tracking */
        $tracking = $this->createRecord(TrackingNumber::class, [
            '_key'         => $this->fixtureKey($seedId . '_tracking'),
            'company_uuid' => $company->uuid,
            'owner_uuid'   => $owner->uuid,
            'owner_type'   => get_class($owner),
            'region'       => 'SG',
        ]);
        TrackingStatus::where('tracking_number_uuid', $tracking->uuid)->delete();

        $words = [
            'CREATED'    => ['Created', 'Order created.'],
            'DISPATCHED' => ['Dispatched', 'Dispatched to the driver.'],
            'STARTED'    => ['Started', 'The driver has started the job.'],
            'ENROUTE'    => ['En route', 'The driver is on the way.'],
            'COMPLETED'  => ['Completed', 'Delivered.'],
        ];

        $last = null;
        foreach ($history as $index => $entry) {
            $code = $entry[0];
            $at   = $this->historyAt($entry);
            $last = $this->createRecord(TrackingStatus::class, [
                '_key'                 => $this->fixtureKey($seedId . '_status_' . $index),
                'company_uuid'         => $company->uuid,
                'tracking_number_uuid' => $tracking->uuid,
                'status'               => $words[$code][0],
                'details'              => $words[$code][1],
                'code'                 => $code,
                'complete'             => $code === 'COMPLETED',
                'city'                 => 'Singapore',
                'country'              => 'SG',
                'location'             => in_array($code, ['CREATED', 'DISPATCHED', 'STARTED'], true) ? $from->location : $to->location,
                'created_at'           => $at,
                'updated_at'           => $at,
            ], true);
        }
        TrackingNumber::where('uuid', $tracking->uuid)->update(['status_uuid' => $last?->uuid]);

        return $tracking;
    }

    /**
     * Completes the finished orders through the model, as the app's last step would: the route
     * marks their waypoints done, and the driver's pay plan records what each paid. Then the
     * times are put back to the seeded ones.
     */
    protected function finishOrders(array $orders, Driver $driver): void
    {
        foreach ($this->orderFixtures() as $seedId => $spec) {
            if ($spec['status'] !== 'completed') {
                continue;
            }
            $order       = $orders[$seedId];
            $completedAt = $this->historyAt(collect($spec['history'])->firstWhere(0, 'COMPLETED'));

            $last = $this->createRecord(TrackingStatus::class, [
                '_key'                 => $this->fixtureKey($seedId . '_status_completed'),
                'company_uuid'         => $order->company_uuid,
                'tracking_number_uuid' => $order->tracking_number_uuid,
                'status'               => 'Completed',
                'details'              => 'Delivered.',
                'code'                 => 'COMPLETED',
                'complete'             => true,
                'city'                 => 'Singapore',
                'country'              => 'SG',
                'location'             => Place::where('uuid', $order->payload?->dropoff_uuid)->first()?->location,
                'created_at'           => $completedAt,
                'updated_at'           => $completedAt,
            ], true);
            TrackingNumber::where('uuid', $order->tracking_number_uuid)->update(['status_uuid' => $last->uuid]);

            $order->status = 'completed';
            $order->save();

            if (class_exists(\Fleetbase\FleetOps\Support\DriverPayCalculator::class)) {
                try {
                    \Fleetbase\FleetOps\Support\DriverPayCalculator::record($order->fresh(), true, $completedAt);
                } catch (\Throwable $e) {
                    $this->command?->warn('Driver pay not recorded for ' . $seedId . ': ' . $e->getMessage());
                }
            }

            Order::withoutGlobalScopes()->whereKey($order->getKey())->update(['status' => 'completed', 'updated_at' => $completedAt]);
        }
    }

    /**
     * Tracking numbers from each order's public id (itself derived from the seed key) instead of
     * the observer's random ones, in the generator's format, as scripts/freeze-timestamps.php
     * does for the console's orders: the order screen prints it.
     */
    protected function rewriteTrackingNumbers(Company $company, array $orders): void
    {
        $prefix = strtoupper(substr($company->name, 0, 3));
        foreach ($orders as $order) {
            $digits = str_pad((string) (hexdec(substr(hash('sha256', 'tracking:' . $order->public_id), 0, 12)) % 10000000000), 10, '0', STR_PAD_LEFT);
            TrackingNumber::where('uuid', $order->tracking_number_uuid)->update(['tracking_number' => $prefix . $digits . 'SG']);
        }
    }

    /**
     * The open offer: a pending offer to this driver with no expiry, so the offer dispatcher
     * leaves it with him and the app lists it on the Offers screen without raising it over every
     * screen (it raises offers that count down, or that arrive while it is open).
     */
    protected function seedOffer(Company $company, Order $order, Driver $driver): void
    {
        if (!Schema::hasTable('order_offers')) {
            return;
        }

        $this->createRecord(OrderOffer::class, [
            '_key'         => $this->fixtureKey('offer_pending'),
            'company_uuid' => $company->uuid,
            'order_uuid'   => $order->uuid,
            'driver_uuid'  => $driver->uuid,
            'status'       => 'pending',
            'distance'     => 920,
            'expires_at'   => null,
            'created_at'   => $order->dispatched_at,
            'updated_at'   => $order->dispatched_at,
        ], true);
    }

    // ── Chat ────────────────────────────────────────────────────────────────────────────

    /**
     * The driver's chat with dispatch, a photo among the messages, and the route order's own
     * thread. Every message is already read on both sides: opening a conversation in the capture
     * would otherwise mark it read and the second appearance would lose its unread badge.
     */
    protected function seedChats(Company $company, User $dispatcher, User $driverUser, Order $routeOrder): array
    {
        $photo = $this->photo($company, $driverUser);

        $channels = [
            'dispatch' => [
                'name'     => 'Dispatch',
                'meta'     => [],
                'messages' => [
                    ['dispatcher', '07:42', 'Morning Hafiz! Your route is ready: four waypoints after the hub. Suntec\'s loading bay is on the Temasek Boulevard side.'],
                    ['driver', '07:44', 'Morning Priya, thanks. Loading now.'],
                    ['driver', '09:33', 'Paya Lebar Quarter done, left the crates with the kitchen.', 'photo'],
                    ['dispatcher', '09:35', 'Perfect, they\'ve confirmed. Kallang next.'],
                    ['driver', '09:57', 'Kallang done. Heading to Suntec now, about 10 minutes.'],
                    ['dispatcher', '09:58', 'Great. Raffles City asked for the kitchen entrance at B1.'],
                ],
            ],
            'route' => [
                'name'     => $routeOrder->internal_id,
                'meta'     => ['order_public_id' => $routeOrder->public_id, 'order_uuid' => $routeOrder->uuid, 'kind' => 'driver'],
                'messages' => [
                    ['dispatcher', '07:26', 'Harvest Lane added a berry punnet tray for Suntec. It\'s on the manifest.'],
                    ['driver', '07:50', 'Got it, loaded.'],
                ],
            ],
        ];

        $made = [];
        foreach ($channels as $seedId => $definition) {
            $first = $this->at(0, $definition['messages'][0][1]);
            // Without events: ChatChannel's boot adds its creator as a participant, and both
            // participants are made here with their own keys.
            $channel = $this->createRecord(ChatChannel::class, [
                '_key'            => $this->fixtureKey('chat_' . $seedId),
                'company_uuid'    => $company->uuid,
                'created_by_uuid' => $dispatcher->uuid,
                'name'            => $definition['name'],
                'slug'            => Str::slug('navigator ' . $seedId . ' ' . $definition['name']),
                'meta'            => $this->meta('chat_' . $seedId, $definition['meta']),
                'created_at'      => $first,
                'updated_at'      => $first,
            ], true);

            $participants = [];
            foreach (['dispatcher' => $dispatcher, 'driver' => $driverUser] as $who => $user) {
                $participants[$who] = $this->createRecord(ChatParticipant::class, [
                    '_key'              => $this->fixtureKey('chat_' . $seedId . '_' . $who),
                    'company_uuid'      => $company->uuid,
                    'chat_channel_uuid' => $channel->uuid,
                    'user_uuid'         => $user->uuid,
                    'meta'              => $this->meta('chat_' . $seedId . '_' . $who, ['role' => $who === 'dispatcher' ? 'dispatcher' : 'driver']),
                    'created_at'        => $first,
                    'updated_at'        => $first,
                ], true);
            }

            foreach ($definition['messages'] as $index => $message) {
                [$who, $time, $content] = $message;
                $at  = $this->at(0, $time);
                $key = 'chat_' . $seedId . '_message_' . $index;

                $sent = $this->createRecord(ChatMessage::class, [
                    '_key'              => $this->fixtureKey($key),
                    'company_uuid'      => $company->uuid,
                    'chat_channel_uuid' => $channel->uuid,
                    'sender_uuid'       => $participants[$who]->uuid,
                    'content'           => $content,
                    'meta'              => $this->meta($key),
                    'created_at'        => $at,
                    'updated_at'        => $at,
                ], true);

                if (($message[3] ?? null) === 'photo' && $photo) {
                    $this->createRecord(ChatAttachment::class, [
                        '_key'              => $this->fixtureKey($key . '_attachment'),
                        'company_uuid'      => $company->uuid,
                        'chat_channel_uuid' => $channel->uuid,
                        'chat_message_uuid' => $sent->uuid,
                        'sender_uuid'       => $participants[$who]->uuid,
                        'file_uuid'         => $photo->uuid,
                        'created_at'        => $at,
                        'updated_at'        => $at,
                    ], true);
                }

                foreach ($participants as $reader => $participant) {
                    $this->createRecord(ChatReceipt::class, [
                        '_key'              => $this->fixtureKey($key . '_read_' . $reader),
                        'company_uuid'      => $company->uuid,
                        'chat_message_uuid' => $sent->uuid,
                        'participant_uuid'  => $participant->uuid,
                        'read_at'           => $at->copy()->addMinute(),
                        'created_at'        => $at,
                        'updated_at'        => $at,
                    ], true);
                }
            }

            $made[$seedId] = $channel;
        }

        return $made;
    }

    /**
     * The photo the driver sent: the Storefront area's crate of apples, copied onto the public
     * disk, which the proxy serves at /storage (through the tunnel during a capture).
     */
    protected function photo(Company $company, User $driverUser): ?File
    {
        $source = dirname(__DIR__) . '/Storefront/images/products/orchard-box.jpg';
        if (!is_file($source)) {
            return null;
        }

        $path = 'showcase/navigator/delivered-crates.jpg';
        Storage::disk('public')->put($path, file_get_contents($source));

        return $this->createRecord(File::class, [
            '_key'              => $this->fixtureKey('chat_photo'),
            'company_uuid'      => $company->uuid,
            'uploader_uuid'     => $driverUser->uuid,
            'disk'              => 'public',
            'path'              => $path,
            'original_filename' => 'delivered-crates.jpg',
            'content_type'      => 'image/jpeg',
            'file_size'         => filesize($source),
            'type'              => 'chat_attachment',
            'meta'              => $this->meta('chat_photo'),
        ], true);
    }

    // ── Fuel, issues and inspections ────────────────────────────────────────────────────

    /** seed id => [days, time, station, lat, lng, litres, amount in cents, odometer]. */
    protected function fuelFixtures(): array
    {
        return [
            'today' => [0, '07:52', 'Shell Ubi Avenue 4', 1.32541, 103.89822, 58.4, 16294, 84172],
            'week'  => [-3, '18:10', 'Esso Paya Lebar', 1.31882, 103.89301, 61.2, 17075, 83706],
            'older' => [-8, '07:35', 'Caltex Geylang Bahru', 1.32133, 103.87195, 55.9, 15596, 83154],
        ];
    }

    protected function seedFuelReports(Company $company, Driver $driver, Vehicle $vehicle, User $user): array
    {
        $reports = [];
        foreach ($this->fuelFixtures() as $seedId => [$days, $time, $station, $lat, $lng, $litres, $amount, $odometer]) {
            $at = $this->at($days, $time);
            $reports[$seedId] = $this->createRecord(FuelReport::class, [
                '_key'             => $this->fixtureKey('fuel_' . $seedId),
                'company_uuid'     => $company->uuid,
                'driver_uuid'      => $driver->uuid,
                'vehicle_uuid'     => $vehicle->uuid,
                'reported_by_uuid' => $user->uuid,
                'report'           => 'Full tank, diesel.',
                'odometer'         => $odometer,
                'amount'           => (string) $amount,
                'currency'         => 'SGD',
                'volume'           => $litres,
                'metric_unit'      => 'l',
                'location'         => $this->point($lat, $lng),
                'status'           => 'recorded',
                'meta'             => $this->meta('fuel_' . $seedId, ['station' => $station, 'fuel_type' => 'diesel', 'filled_at' => $at->toIso8601String()]),
                'created_at'       => $at,
                'updated_at'       => $at,
            ], true);
        }

        return $reports;
    }

    protected function seedIssues(Company $company, Driver $driver, Vehicle $vehicle, User $user, array $orders): array
    {
        // seed id => [type, category, priority, status, title, report, days, time, order]
        $fixtures = [
            'tyre'    => ['vehicle', 'tire_issues', 'medium', 'pending', 'Rear left tyre losing pressure', 'Tyre warning came on at the hub. Pressure is 28 psi on the rear left, the others are 36.', 0, '07:48', null],
            'bay'     => ['route', 'blocked_routes', 'low', 'in-progress', 'Loading bay closed at Kallang Wave', 'The Stadium Place loading bay is closed for works. Used the taxi stand, which is a long walk with the trolley.', 0, '09:50', 'route'],
            'crushed' => ['payload-cargo', 'damaged_goods', 'high', 'resolved', 'Carton crushed in transit', 'One citrus carton was crushed under the flour sacks. Customer took the rest and asked for a credit.', -2, '10:40', 'past_2'],
        ];

        $issues = [];
        foreach ($fixtures as $seedId => [$type, $category, $priority, $status, $title, $report, $days, $time, $order]) {
            $at = $this->at($days, $time);
            // Without events: IssueObserver notifies dispatch, which a seed should not.
            $issues[$seedId] = $this->createRecord(Issue::class, [
                '_key'             => $this->fixtureKey('issue_' . $seedId),
                'company_uuid'     => $company->uuid,
                'driver_uuid'      => $driver->uuid,
                'vehicle_uuid'     => $vehicle->uuid,
                'reported_by_uuid' => $user->uuid,
                'order_uuid'       => $order ? $orders[$order]->uuid : null,
                'type'             => $type,
                'category'         => $category,
                'priority'         => $priority,
                'title'            => $title,
                'report'           => $report,
                'status'           => $status,
                'location'         => $this->point(...static::DRIVER_LOCATION),
                'tags'             => [],
                'meta'             => $this->meta('issue_' . $seedId),
                'resolved_at'      => $status === 'resolved' ? $at->copy()->addHours(3) : null,
                'created_at'       => $at,
                'updated_at'       => $status === 'resolved' ? $at->copy()->addHours(3) : $at,
            ], true);
        }

        return $issues;
    }

    /**
     * A published pre-trip check for every vehicle, as groups of pass/fail fields, and the
     * driver's checks: this morning's passed (the home screen reads "checked today") and one
     * with a defect earlier in the week.
     */
    protected function seedInspections(Company $company, Driver $driver, Vehicle $vehicle, User $user): InspectionForm
    {
        $groups = [
            'Outside' => [
                ['tyres', 'Tyres and wheel nuts', 'high'],
                ['lights', 'Lights and indicators', 'high'],
                ['mirrors', 'Mirrors and windscreen', 'medium'],
                ['body', 'Bodywork and doors', 'low'],
            ],
            'Cab' => [
                ['brakes', 'Brakes and handbrake', 'critical'],
                ['horn', 'Horn and wipers', 'medium'],
                ['dashboard', 'Dashboard warning lights', 'high'],
            ],
            'Load area' => [
                ['chiller', 'Chiller holding 4°C', 'high'],
                ['straps', 'Straps and load bars', 'medium'],
                ['kit', 'First aid kit and extinguisher', 'medium'],
            ],
        ];

        $items = [];
        foreach ($groups as $category => $fields) {
            foreach ($fields as [$key, $label, $severity]) {
                $items[] = ['key' => $key, 'label' => $label, 'category' => $category, 'severity' => $severity, 'required' => true];
            }
        }

        /** @var InspectionForm $form */
        $form = $this->createRecord(InspectionForm::class, [
            '_key'            => $this->fixtureKey('inspection_form'),
            'company_uuid'    => $company->uuid,
            'name'            => 'Daily pre-trip check',
            'description'     => 'Before the first job of the day.',
            'type'            => 'pre_trip',
            'status'          => 'published',
            'subject_type'    => null,
            'subject_uuid'    => null,
            'items'           => $items,
            'settings'        => [],
            'meta'            => $this->meta('inspection_form'),
            'published_at'    => $this->timestamp(-24 * 60),
            'created_by_uuid' => null,
            'created_at'      => $this->timestamp(-24 * 60),
            'updated_at'      => $this->timestamp(-24 * 60),
        ], true);

        // The fields the app fills in, grouped, where the release has them; `items` above is the
        // first cut's shape, which older apps and servers still read.
        if (class_exists(\Fleetbase\FleetOps\Support\InspectionFormSync::class)) {
            $draft = [];
            $order = 0;
            foreach ($groups as $category => $fields) {
                $draft[] = [
                    'name'   => $category,
                    'order'  => count($draft) + 1,
                    'meta'   => ['grid_size' => 1],
                    'fields' => array_map(function ($field) use (&$order) {
                        [$key, $label, $severity] = $field;

                        return [
                            'label'    => $label,
                            'name'     => $key,
                            'type'     => 'pass-fail',
                            'required' => true,
                            'order'    => ++$order,
                            'meta'     => ['severity' => $severity, 'require_photo_on_fail' => false, 'require_comment_on_fail' => true, 'unsafe_on_fail' => $severity === 'critical'],
                        ];
                    }, $fields),
                ];
            }
            \Fleetbase\FleetOps\Support\InspectionFormSync::sync($form, $draft);
        }

        $total = count($items);
        foreach ([
            'today'   => [0, '07:50', 'passed', 0, 84172],
            'earlier' => [-2, '06:55', 'failed', 1, 83611],
        ] as $seedId => [$days, $time, $result, $failed, $odometer]) {
            $at = $this->at($days, $time);
            $this->createRecord(InspectionSubmission::class, [
                '_key'                 => $this->fixtureKey('inspection_' . $seedId),
                'company_uuid'         => $company->uuid,
                'inspection_form_uuid' => $form->uuid,
                'vehicle_uuid'         => $vehicle->uuid,
                'driver_uuid'          => $driver->uuid,
                'submitted_by_uuid'    => $user->uuid,
                'type'                 => 'pre_trip',
                'status'               => 'submitted',
                'result'               => $result,
                'source'               => 'navigator',
                'odometer'             => $odometer,
                'total_items'          => $total,
                'failed_items'         => $failed,
                'started_at'           => $at->copy()->subMinutes(6),
                'submitted_at'         => $at,
                'meta'                 => $this->meta('inspection_' . $seedId, $failed ? ['notes' => 'Rear left tyre low, topped up at the hub.'] : []),
                'created_at'           => $at,
                'updated_at'           => $at,
            ], true);
        }

        return $form;
    }
}
