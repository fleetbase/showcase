<?php

namespace Database\Seeders\Showcase\Navigator\Concerns;

/**
 * Tags every Navigator row `showcase-navigator`, so the Fleet-Ops and Passenger areas' purges
 * never touch it and this area's purge never touches theirs.
 */
trait BelongsToNavigator
{
    protected function seedArea(): ?string
    {
        return 'navigator';
    }
}
