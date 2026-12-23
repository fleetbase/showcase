<?php

namespace Database\Seeders\Showcase\FleetOps;

use Fleetbase\FleetOps\Models\Contact;
use Fleetbase\FleetOps\Models\Driver;
use Fleetbase\FleetOps\Models\Manifest;
use Fleetbase\FleetOps\Models\ManifestEvent;
use Fleetbase\FleetOps\Models\ManifestStop;
use Fleetbase\FleetOps\Models\Order;
use Fleetbase\FleetOps\Models\OrderConfig;
use Fleetbase\FleetOps\Models\Payload;
use Fleetbase\FleetOps\Models\Place;
use Fleetbase\FleetOps\Models\TrackingStatus;
use Fleetbase\FleetOps\Models\Waypoint;
use Fleetbase\Models\Company;
use Fleetbase\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The day the captures are taken on, planned: Tuesday 20 January 2026, seen at 08:00.
 *
 * Three screens show one day of work, and the rest of the fixtures are a pipeline with no day in
 * it. The Scheduler draws orders with a time on their driver's row; the Routes board and Scope's
 * Routes list draw each driver's route for the day (a Manifest and its stops); the Orchestrator
 * plans the day's orders that have no vehicle yet.
 *
 *   - PLANNED: orders with a driver and a time. On the Scheduler, and on their driver's route.
 *   - DONE: the early round, delivered before 08:00.
 *   - POOL: dated today with a delivery window and nobody on them, for the Orchestrator.
 *
 * Runs after OrdersSeeder, whose live orders are already on the road: they are the first stops
 * of their drivers' routes. Orders are created a week before, so they do not push the statuses
 * other screens show off the top of the orders list.
 */
class DispatchDaySeeder extends OrdersSeeder
{
    /**
     * seed id => [driver, time, status, customer, pickup, dropoff, items]. The Scheduler draws
     * every order the same length, a little over an hour (Fleet-Ops 0.8.0 keeps none on an
     * order), so a driver's are at least that far apart.
     */
    protected const PLANNED = [
        'day_ava_1'     => ['driver_ava', '08:15', 'dispatched', 'customer_alice', 'central_depot', 'vivocity', 2],
        'day_ava_2'     => ['driver_ava', '09:30', 'created', 'customer_ben', 'central_depot', 'rochor_store', 1],
        'day_ava_3'     => ['driver_ava', '11:00', 'created', 'customer_alice', 'central_depot', 'orchard_store', 2],
        'day_ken_1'     => ['driver_ken', '08:30', 'dispatched', 'customer_ben', 'airport_hub', 'jewel_changi', 1],
        'day_ken_2'     => ['driver_ken', '10:15', 'created', 'customer_ben', 'airport_hub', 'bedok_mall', 3],
        'day_wei_1'     => ['driver_wei', '09:00', 'dispatched', 'customer_alice', 'central_depot', 'holland_v', 2],
        'day_wei_2'     => ['driver_wei', '10:30', 'created', 'customer_alice', 'central_depot', 'vivocity', 1],
        'day_nurul_1'   => ['driver_nurul', '08:45', 'dispatched', 'customer_ben', 'rochor_store', 'orchard_store', 1],
        'day_nurul_2'   => ['driver_nurul', '10:00', 'created', 'customer_alice', 'rochor_store', 'plq', 1],
        'day_nurul_3'   => ['driver_nurul', '11:15', 'created', 'customer_ben', 'rochor_store', 'orchard_store', 1],
        'day_arjun_1'   => ['driver_arjun', '09:15', 'dispatched', 'customer_alice', 'central_depot', 'amk_hub', 4],
        'day_arjun_2'   => ['driver_arjun', '11:00', 'created', 'customer_ben', 'central_depot', 'holland_v', 2],
        'day_daniel_1'  => ['driver_daniel', '09:30', 'dispatched', 'customer_ben', 'airport_hub', 'tampines_store', 3],
        'day_daniel_2'  => ['driver_daniel', '10:45', 'created', 'customer_alice', 'airport_hub', 'waterway_point', 2],
        'day_farah_1'   => ['driver_farah', '08:45', 'dispatched', 'customer_alice', 'tampines_store', 'plq', 2],
        'day_farah_2'   => ['driver_farah', '10:15', 'created', 'customer_ben', 'tampines_store', 'bedok_mall', 1],
        'day_marcus_1'  => ['driver_marcus', '09:45', 'created', 'customer_ben', 'west_depot', 'jurong_point', 5],
        'day_marcus_2'  => ['driver_marcus', '11:15', 'created', 'customer_alice', 'west_depot', 'causeway_point', 3],
        'day_jiahui_1'  => ['driver_jiahui', '09:15', 'dispatched', 'customer_alice', 'amk_hub', 'waterway_point', 2],
        'day_jiahui_2'  => ['driver_jiahui', '10:30', 'created', 'customer_ben', 'amk_hub', 'orchard_store', 1],
        'day_ravi_1'    => ['driver_ravi', '09:30', 'created', 'customer_ben', 'west_depot', 'tuas_link', 5],
        'day_meiling_1' => ['driver_meiling', '08:15', 'dispatched', 'customer_alice', 'rochor_store', 'orchard_store', 1],
        'day_meiling_2' => ['driver_meiling', '09:45', 'created', 'customer_ben', 'rochor_store', 'plq', 1],
    ];

    /** The early round, in the same shape. */
    protected const DONE = [
        'day_yusof_1' => ['driver_yusof', '05:45', 'delivered', 'customer_ben', 'west_depot', 'jurong_point', 3],
        'day_yusof_2' => ['driver_yusof', '06:45', 'delivered', 'customer_alice', 'west_depot', 'holland_v', 2],
    ];

    /** seed id => [window from, window to, customer, pickup, dropoff, items, priority] */
    protected const POOL = [
        'pool_1'  => ['09:00', '11:00', 'customer_alice', 'central_depot', 'vivocity', 2, 80],
        'pool_2'  => ['09:00', '12:00', 'customer_ben', 'central_depot', 'holland_v', 3, 60],
        'pool_3'  => ['10:00', '12:00', 'customer_alice', 'central_depot', 'orchard_store', 1, 60],
        'pool_4'  => ['10:00', '13:00', 'customer_ben', 'airport_hub', 'tampines_store', 4, 70],
        'pool_5'  => ['11:00', '13:00', 'customer_alice', 'airport_hub', 'bedok_mall', 2, 50],
        'pool_6'  => ['11:00', '14:00', 'customer_ben', 'airport_hub', 'waterway_point', 3, 50],
        'pool_7'  => ['09:30', '12:00', 'customer_alice', 'west_depot', 'jurong_point', 5, 70],
        'pool_8'  => ['12:00', '15:00', 'customer_ben', 'west_depot', 'causeway_point', 4, 40],
        'pool_9'  => ['13:00', '16:00', 'customer_alice', 'west_depot', 'tuas_link', 5, 40],
        'pool_10' => ['13:00', '15:00', 'customer_ben', 'central_depot', 'amk_hub', 2, 50],
    ];

    /**
     * How many minutes behind its plan a live driver runs. Everyone else is on time: their next
     * stop is planned for when the road says they will reach it.
     */
    protected const BEHIND = ['driver_farah' => 16];

    /** City traffic, over the free-flowing times OSRM gives. */
    protected const TRAFFIC = 1.35;

    /** Minutes at a stop. */
    protected const SERVICE = 6;

    public function run(): void
    {
        $company = $this->prepareCompany();
        if (!$company) {
            return;
        }

        DB::transaction(function () use ($company) {
            $this->purgeSeedData();
            $this->seedDayOrders($company);
            if (class_exists(Manifest::class)) {
                $this->seedRoutes($company);
            }

            $this->command?->info('Seeded ' . $this->seedName() . ' dispatch day for company: ' . $company->public_id);
        });
    }

    /** The orders and what hangs off them are OrdersSeeder's to purge: same models, same tag. */
    public function purgeSeedData(): void
    {
        if (!class_exists(Manifest::class)) {
            return;
        }

        // Every route of a seeded driver, not only the ones made here: assigning an order on a
        // running stack has Fleet-Ops build that driver one, which would outlive its orders.
        $drivers   = $this->seededQuery(Driver::class)->pluck('uuid');
        $manifests = DB::table('manifests')->whereIn('driver_uuid', $drivers)->pluck('uuid');
        ManifestEvent::query()->whereIn('manifest_uuid', $manifests)->delete();
        DB::table('manifest_stops')->whereIn('manifest_uuid', $manifests)->delete();
        DB::table('orders')->whereIn('manifest_uuid', $manifests)->update(['manifest_uuid' => null]);
        DB::table('manifests')->whereIn('uuid', $manifests)->delete();
        $this->purgeModel(ManifestStop::class);
        $this->purgeModel(Manifest::class);
    }

    protected function orderInternalId(string $seedId): string
    {
        $ids = array_flip([...array_keys(static::PLANNED), ...array_keys(static::DONE), ...array_keys(static::POOL)]);

        return 'FLT-' . (4001 + $ids[$seedId]);
    }

    protected function seedDayOrders(Company $company): void
    {
        foreach ([...static::PLANNED, ...static::DONE] as $seedId => [$driver, $time, $status, $customer, $pickup, $dropoff, $items]) {
            $this->seedDayOrder($company, $seedId, $status, $customer, $pickup, $dropoff, $items, $time, driver: $this->seededModel(Driver::class, $driver));
        }
        foreach (static::POOL as $seedId => [$from, $to, $customer, $pickup, $dropoff, $items, $priority]) {
            $this->seedDayOrder($company, $seedId, 'created', $customer, $pickup, $dropoff, $items, $from, window: [$from, $to], priority: $priority);
        }
    }

    protected function seedDayOrder(Company $company, string $seedId, string $status, string $customerSeedId, string $pickupSeedId, string $dropoffSeedId, int $items, string $time, ?Driver $driver = null, ?array $window = null, int $priority = 50): void
    {
        $config     = $this->seededModel(OrderConfig::class, OrderConfigSeeder::CONFIG_SEED_ID);
        $dispatcher = $this->seededModel(User::class, 'dispatcher_user');
        $pickup     = $this->seededModel(Place::class, $pickupSeedId);
        $dropoff    = $this->seededModel(Place::class, $dropoffSeedId);
        $flow       = OrderConfigSeeder::flow();
        $history    = OrderConfigSeeder::path($status);
        $at         = $this->today($time);
        // Booked the week before; dispatched and worked on the day.
        $created    = $at->copy()->subDays(7);
        $dispatched = count($history) > 1;
        $done       = $status === 'delivered';
        $stepAt     = fn (int $index) => $index === 0 ? $created : ($done ? $at->copy()->addMinutes(8 * ($index - 3)) : $this->today('07:00')->addMinutes($index));

        $payload = $this->createPayload($company, $seedId, $pickup, $dropoff, []);
        $order   = $this->createRecord(Order::class, [
            '_key'                  => $this->fixtureKey($seedId),
            'internal_id'           => $this->orderInternalId($seedId),
            'company_uuid'          => $company->uuid,
            'payload_uuid'          => $payload->uuid,
            'order_config_uuid'     => $config?->uuid,
            'customer_uuid'         => $this->seededModel(Contact::class, $customerSeedId)?->uuid,
            'customer_type'         => Contact::class,
            'driver_assigned_uuid'  => $driver?->uuid,
            'vehicle_assigned_uuid' => $driver?->vehicle_uuid,
            'created_by_uuid'       => $dispatcher?->uuid,
            'updated_by_uuid'       => $dispatcher?->uuid,
            'scheduled_at'          => $at,
            'time_window_start'     => $window ? $this->today($window[0]) : null,
            'time_window_end'       => $window ? $this->today($window[1]) : null,
            'dispatched'            => $dispatched,
            'dispatched_at'         => $dispatched ? $stepAt(1) : null,
            'started'               => $done,
            'started_at'            => $done ? $stepAt(2) : null,
            'type'                  => 'last-mile-delivery',
            'status'                => $status,
            'notes'                 => $this->fixtureNote('order'),
            'pod_method'            => 'scan',
            'pod_required'          => true,
            'orchestrator_priority' => $priority,
            'meta'                  => $this->meta($seedId),
            'created_at'            => $created,
            'updated_at'            => $created,
        ]);

        $trackingNumber = $this->createTrackingNumber($company, $order, $seedId);
        $order->forceFill(['tracking_number_uuid' => $trackingNumber->uuid])->save();
        $this->seedEntities($company, $payload, $trackingNumber, $seedId, $items, $dropoff);

        foreach ($history as $index => $step) {
            $this->createRecord(TrackingStatus::class, [
                '_key'                 => $this->fixtureKey($seedId . '_status_' . $index),
                'company_uuid'         => $company->uuid,
                'tracking_number_uuid' => $trackingNumber->uuid,
                'status'               => $flow[$step]['status'],
                'details'              => $flow[$step]['details'],
                'code'                 => $step,
                'complete'             => $flow[$step]['complete'],
                'city'                 => 'Singapore',
                'country'              => 'SG',
                'location'             => ($index >= 5 ? $dropoff : $pickup)?->location,
                'created_at'           => $stepAt($index),
                'updated_at'           => $stepAt($index),
            ], true);
        }
    }

    /**
     * Each driver's route for the day, as Fleet-Ops builds one from the orders a driver holds:
     * a stop for every point of every order, in the order they are worked.
     */
    protected function seedRoutes(Company $company): void
    {
        $orders = $this->seededQuery(Order::class)
            ->whereNotNull('driver_assigned_uuid')
            ->whereBetween('scheduled_at', [$this->today('00:00'), $this->today('23:59')])
            ->orderBy('scheduled_at')
            ->get();

        foreach ($orders->groupBy('driver_assigned_uuid')->values() as $index => $held) {
            $this->seedRoute($company, Driver::where('uuid', $held->first()->driver_assigned_uuid)->first(), $held, $index);
        }
    }

    protected function seedRoute(Company $company, Driver $driver, Collection $orders, int $index): void
    {
        $seedId = data_get($driver->meta, 'seed_id');
        $stops  = $this->planStops($driver, $orders, static::BEHIND[$seedId] ?? 0);
        $done   = $stops->every(fn (array $stop) => $stop['status'] === 'completed');
        $begun  = $stops->contains(fn (array $stop) => $stop['status'] === 'completed');

        $manifest = $this->createRecord(Manifest::class, [
            'meta'             => $this->meta('route_' . $seedId, ['origin' => 'auto']),
            'company_uuid'     => $company->uuid,
            'driver_uuid'      => $driver->uuid,
            'vehicle_uuid'     => $driver->vehicle_uuid,
            'status'           => $done ? Manifest::STATUS_COMPLETED : ($begun ? Manifest::STATUS_IN_PROGRESS : Manifest::STATUS_PUBLISHED),
            'revision'         => 1,
            'scheduled_date'   => '2026-01-20',
            'published_at'     => $this->today('05:30'),
            'started_at'       => $begun ? $stops->first()['actual_arrival'] : null,
            'completed_at'     => $done ? $stops->last()['actual_arrival'] : null,
            'total_distance_m' => (int) $stops->sum('distance_from_prev_m'),
            'total_duration_s' => (int) $stops->sum('duration_from_prev_s') + $stops->count() * static::SERVICE * 60,
            'stop_count'       => $stops->count(),
            // The day's routes are listed as they were made: a minute apart, first out first.
            'created_at'       => $this->today('05:00')->addMinutes($index),
        ], true);

        foreach ($stops->values() as $index => $stop) {
            $this->createRecord(ManifestStop::class, [
                ...$stop,
                'meta'          => $this->meta('route_' . $seedId . '_stop_' . ($index + 1)),
                'manifest_uuid' => $manifest->uuid,
                'kind'          => ManifestStop::KIND_ORDER_POINT,
                'sequence'      => $index + 1,
                'added_by'      => 'system',
            ], true);
        }
        DB::table('orders')->whereIn('uuid', $orders->pluck('uuid'))->update(['manifest_uuid' => $manifest->uuid]);
    }

    /** A driver's stops in working order, each with its plan, and when it was reached if it was. */
    protected function planStops(Driver $driver, Collection $orders, int $behind): Collection
    {
        $stops    = collect();
        $previous = null;
        $clock    = null;
        $now      = $this->today('08:00');

        foreach ($orders as $order) {
            $live   = in_array($order->status, ['enroute_pickup', 'enroute_dropoff'], true);
            $points = $this->pointsOf($order);
            foreach ($points as $index => [$role, $place, $waypointUuid]) {
                $road     = $previous && $previous->uuid !== $place->uuid ? $this->road($previous, $place) : null;
                $drive    = (int) round(($road['duration'] ?? 0) * static::TRAFFIC);
                $complete = $order->status === 'delivered' || ($order->status === 'enroute_dropoff' && $index === 0);

                if ($index === 0) {
                    // A pickup is planned for the order's time.
                    $plan = $order->scheduled_at->copy();
                } elseif ($live && $index === 1 && $order->status === 'enroute_dropoff') {
                    // Being driven to now: the share of the road still ahead, as OrdersSeeder placed them.
                    $plan = $now->copy()->addSeconds((int) round($drive * 0.55))->subMinutes($behind);
                } else {
                    $plan = $clock->copy()->addSeconds($drive);
                }
                if ($order->status === 'enroute_pickup' && $index === 0) {
                    $plan = $now->copy()->addMinutes(9);
                }

                $stops->push([
                    'order_uuid'           => $order->uuid,
                    'place_uuid'           => $place->uuid,
                    'waypoint_uuid'        => $waypointUuid,
                    'role'                 => $role,
                    'status'               => $complete ? 'completed' : 'pending',
                    'estimated_arrival'    => $plan->copy(),
                    'actual_arrival'       => $complete ? $plan->copy()->addMinutes(2) : null,
                    'distance_from_prev_m' => (int) round($road['distance'] ?? 0),
                    'duration_from_prev_s' => $drive,
                    'planned_duration_s'   => static::SERVICE * 60,
                ]);
                $clock    = $plan->copy()->addMinutes(static::SERVICE);
                $previous = $place;
            }
        }

        return $stops;
    }

    /** @return array<int, array{0: string, 1: Place, 2: ?string}> role, place, waypoint uuid */
    protected function pointsOf(Order $order): array
    {
        $payload = Payload::where('uuid', $order->payload_uuid)->first();
        $place   = fn (?string $uuid) => Place::where('uuid', $uuid)->first();
        $points  = [['pickup', $place($payload->pickup_uuid), null]];
        foreach (Waypoint::where('payload_uuid', $payload->uuid)->orderBy('order')->get() as $waypoint) {
            $points[] = ['waypoint', $place($waypoint->place_uuid), $waypoint->uuid];
        }
        $points[] = ['dropoff', $place($payload->dropoff_uuid), null];

        return $points;
    }
}
