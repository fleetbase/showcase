<?php

namespace Database\Seeders\Showcase\FleetOps\Concerns;

use Fleetbase\FleetOps\Models\Place;
use Illuminate\Support\Carbon;

/**
 * The day the captures are taken on, and the roads between seeded places.
 *
 * The roads are the ones the routing stand-in answers with (docker/routing/server.mjs): real
 * OSRM answers for the seeded coordinates, in seeders/FleetOps/data/routes.json. Seeding from
 * the same file puts a driver on the road the map draws, and an arrival estimate at the time
 * that road takes.
 */
trait DrivesRecordedRoads
{
    /** @var array<string, array{distance: float, duration: float, geometry: string}>|null */
    private static ?array $recordedLegs = null;

    /**
     * A time on the capture's day, 20 January 2026: the date and hour (08:00 in Singapore) the
     * browser's and the API's clocks are frozen at (scripts/capture.sh). What a dispatcher sees
     * as "today" has to be dated here; everything else hangs off timestamp()'s 15 January.
     * In UTC, because a plain save stores the wall-clock digits it is given.
     */
    protected function today(string $time): Carbon
    {
        return Carbon::parse('2026-01-20 ' . $time, 'Asia/Singapore')->utc();
    }

    /** The recorded road from one place to another. */
    protected function road(Place $from, Place $to): ?array
    {
        self::$recordedLegs ??= json_decode((string) file_get_contents(__DIR__ . '/../data/routes.json'), true)['legs'] ?? [];

        $at  = fn (Place $place) => sprintf('%.5f,%.5f', $place->location->getLng(), $place->location->getLat());
        $key = $at($from) . ';' . $at($to);
        if (!isset(self::$recordedLegs[$key])) {
            $this->command?->warn("No recorded road {$from->name} → {$to->name}. Record it: ./scripts/record-routes.sh '{$key}'");

            return null;
        }

        return self::$recordedLegs[$key];
    }

    /**
     * A point part-way along the road between two places, and the way the road runs there.
     *
     * @return array{lat: float, lng: float, heading: int}
     */
    protected function alongRoad(Place $from, Place $to, float $fraction): array
    {
        $road   = $this->road($from, $to);
        $points = $road ? $this->decodeRoad($road['geometry']) : [];
        if (count($points) < 2) {
            // A road not recorded yet: the straight line, so a seed never fails on one.
            $points = [[$from->location->getLat(), $from->location->getLng()], [$to->location->getLat(), $to->location->getLng()]];
        }

        $length = fn (array $a, array $b) => hypot($b[0] - $a[0], $b[1] - $a[1]);
        $total  = 0;
        for ($i = 1; $i < count($points); $i++) {
            $total += $length($points[$i - 1], $points[$i]);
        }

        $left = $total * $fraction;
        for ($i = 1; $i < count($points); $i++) {
            [$a, $b] = [$points[$i - 1], $points[$i]];
            $step    = $length($a, $b);
            if ($step > 0 && ($left <= $step || $i === count($points) - 1)) {
                $t = min(1, $left / $step);

                return [
                    'lat'     => round($a[0] + ($b[0] - $a[0]) * $t, 6),
                    'lng'     => round($a[1] + ($b[1] - $a[1]) * $t, 6),
                    'heading' => $this->bearing($a[0], $a[1], $b[0], $b[1]),
                ];
            }
            $left -= $step;
        }

        return ['lat' => $points[0][0], 'lng' => $points[0][1], 'heading' => 0];
    }

    /** Initial bearing from one point to another, in whole degrees clockwise from north. */
    protected function bearing(float $lat1, float $lng1, float $lat2, float $lng2): int
    {
        [$p1, $p2, $dl] = [deg2rad($lat1), deg2rad($lat2), deg2rad($lng2 - $lng1)];
        $y = sin($dl) * cos($p2);
        $x = cos($p1) * sin($p2) - sin($p1) * cos($p2) * cos($dl);

        return (int) round(fmod(rad2deg(atan2($y, $x)) + 360, 360));
    }

    /** An encoded polyline's [lat, lng] points. */
    private function decodeRoad(string $geometry): array
    {
        $points = [];
        $index  = 0;
        $at     = [0, 0];
        while ($index < strlen($geometry)) {
            foreach ([0, 1] as $axis) {
                $shift = $result = 0;
                do {
                    $byte = ord($geometry[$index++]) - 63;
                    $result |= ($byte & 0x1f) << $shift;
                    $shift += 5;
                } while ($byte >= 0x20);
                $at[$axis] += ($result & 1) ? ~($result >> 1) : ($result >> 1);
            }
            $points[] = [$at[0] / 1e5, $at[1] / 1e5];
        }

        return $points;
    }
}
