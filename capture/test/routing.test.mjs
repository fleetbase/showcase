// The API's routes are answered by a stand-in for OSRM (docker/routing/server.mjs) from the
// recorded legs in seeders/FleetOps/data/routes.json. One leg it lacks turns every route line
// in the console straight, so these hold the file and the server together.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { decodePolyline, encodePolyline, findLeg, legKey, metres, restOfLeg } from '../../docker/routing/server.mjs';
import { TileCache } from '../src/tiles.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { legs } = JSON.parse(readFileSync(path.join(root, 'seeders/FleetOps/data/routes.json'), 'utf8'));

const ends = (key) => key.split(';').map((point) => point.split(',').map(Number).reverse());

test('every recorded leg is a road between its two points', () => {
    for (const [key, leg] of Object.entries(legs)) {
        const [from, to] = ends(key);
        const road = decodePolyline(leg.geometry);
        assert.ok(road.length > 1, `${key} has no road`);
        assert.ok(leg.distance > 0 && leg.duration > 0, `${key} has no distance or duration`);
        // OSRM starts and ends on the nearest road, not on the building.
        assert.ok(metres(from, road[0]) < 500, `${key} starts elsewhere`);
        assert.ok(metres(to, road.at(-1)) < 500, `${key} ends elsewhere`);
    }
});

test('polylines survive being decoded and encoded', () => {
    const { geometry } = Object.values(legs)[0];
    assert.equal(encodePolyline(decodePolyline(geometry)), geometry);
});

test('a driver part-way along a recorded leg gets the rest of it', () => {
    const [key, leg] = Object.entries(legs)[0];
    // As a request has them: longitude first.
    const [from, to] = key.split(';').map((point) => point.split(','));
    const [lat, lng] = decodePolyline(leg.geometry)[Math.floor(decodePolyline(leg.geometry).length / 2)];
    const rest = restOfLeg(legs, [lng, lat], to);
    assert.ok(rest, 'no leg from the middle of the road');
    assert.ok(rest.distance > 0 && rest.distance < leg.distance);
    assert.equal(legs[legKey(from, to)], leg);
});

test('a leg nobody recorded is not made up', () => {
    assert.ok(!findLeg(legs, [100.0, 1.0], [100.1, 1.1]));
});

test('a route the public OSRM server refuses comes from the stand-in, and is not cached', async (t) => {
    const asked = [];
    t.mock.method(globalThis, 'fetch', async (url) => {
        asked.push(String(url));
        return String(url).startsWith('http://stand-in') ? new Response('{"code":"Ok"}') : new Response('', { status: 429 });
    });
    const dir = mkdtempSync(path.join(tmpdir(), 'tiles-'));
    const cache = new TileCache({ dir, routingFallback: 'http://stand-in' });
    const answer = await cache.get('https://router.project-osrm.org/route/v1/driving/1,2;3,4?overview=full');
    assert.equal(answer.body.toString(), '{"code":"Ok"}');
    assert.deepEqual(asked, ['https://router.project-osrm.org/route/v1/driving/1,2;3,4?overview=full', 'http://stand-in/route/v1/driving/1,2;3,4?overview=full']);
    assert.deepEqual(readdirSync(dir), []);
    // Map tiles have no stand-in.
    assert.equal(await cache.get('https://tile.openstreetmap.org/1/1/1.png'), null);
});
