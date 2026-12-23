// docker/routing/server.mjs
//
// A stand-in for an OSRM server, for the routes the API computes itself: the public tracking
// page, order ETAs, and the day's routes on the Routes screens.
//
// WHY THIS EXISTS
//
// Fleet-Ops draws two kinds of route line. The console asks a routing engine from the browser,
// which the capture answers from its disk cache (capture/src/tiles.mjs). The API asks one from
// the server, and it will not send that traffic to the public OSRM demo server: with no engine
// of its own it falls back to its own calculation, which has distances and no road, so the
// tracking page joins the stops with dashed straight lines and the Routes map shows none.
// An installation that shows road routes there runs its own OSRM (or has a Valhalla or Google
// key). Running a real OSRM would mean downloading and preprocessing an OpenStreetMap extract
// on every run; what the screenshots need is only its answers for the seeded coordinates.
//
// WHERE THE ANSWERS COME FROM
//
// Real OSRM answers, fetched once from the public demo server and committed:
// seeders/FleetOps/data/routes.json holds one leg per pair of points (distance, duration and
// road geometry; © OpenStreetMap contributors, ODbL). A route through several points is its legs
// joined. A driver part-way along a recorded leg gets the rest of that leg.
//
// Nothing here goes to the network, so a capture needs none. When a seeder's coordinates
// change, record the missing legs: scripts/record-routes.sh, the one thing here that does.
//
//   GET /route/v1/driving/{lng,lat;lng,lat;…}   geometries=polyline (default) | geojson, overview=false
//   GET /table/v1/driving/{lng,lat;lng,lat;…}   annotations=duration,distance; sources, destinations
//   GET /health
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const UPSTREAM = 'https://router.project-osrm.org';
/** How close to a recorded road a point has to be to count as driving along it, in metres. */
const ON_ROAD_M = 30;

export function decodePolyline(text) {
    const points = [];
    let [index, lat, lng] = [0, 0, 0];
    const next = () => {
        let [shift, result, byte] = [0, 0, 0];
        do {
            byte = text.charCodeAt(index++) - 63;
            result |= (byte & 0x1f) << shift;
            shift += 5;
        } while (byte >= 0x20);
        return result & 1 ? ~(result >> 1) : result >> 1;
    };
    while (index < text.length) {
        lat += next();
        lng += next();
        points.push([lat / 1e5, lng / 1e5]);
    }
    return points;
}

export function encodePolyline(points) {
    let [out, lat, lng] = ['', 0, 0];
    const put = (delta) => {
        let value = delta < 0 ? ~(delta << 1) : delta << 1;
        while (value >= 0x20) {
            out += String.fromCharCode((0x20 | (value & 0x1f)) + 63);
            value >>= 5;
        }
        out += String.fromCharCode(value + 63);
    };
    for (const [a, b] of points) {
        const [x, y] = [Math.round(a * 1e5), Math.round(b * 1e5)];
        put(x - lat);
        put(y - lng);
        [lat, lng] = [x, y];
    }
    return out;
}

/** Metres between two nearby points; flat-earth, which is plenty across one island. */
export function metres([lat1, lng1], [lat2, lng2]) {
    const k = 111320;
    return Math.hypot((lat2 - lat1) * k, (lng2 - lng1) * k * Math.cos((lat1 * Math.PI) / 180));
}

const pointKey = ([lng, lat]) => `${Number(lng).toFixed(5)},${Number(lat).toFixed(5)}`;
export const legKey = (from, to) => `${pointKey(from)};${pointKey(to)}`;

/** The rest of a recorded leg into `to` from a point on its road, or null. */
export function restOfLeg(legs, from, to) {
    const end = `;${pointKey(to)}`;
    const at = [Number(from[1]), Number(from[0])];
    let best = null;
    for (const [key, leg] of Object.entries(legs)) {
        if (!key.endsWith(end)) continue;
        const points = decodePolyline(leg.geometry);
        for (let i = 0; i < points.length - 1; i++) {
            const [a, b] = [points[i], points[i + 1]];
            const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
            const t = dx || dy ? Math.min(1, Math.max(0, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0;
            const near = [a[0] + dx * t, a[1] + dy * t];
            const off = metres(at, near);
            if (off <= ON_ROAD_M && (!best || off < best.off)) {
                best = { off, leg, points: [near, ...points.slice(i + 1)], all: points };
            }
        }
    }
    if (!best) return null;
    const length = (list) => list.slice(1).reduce((sum, point, i) => sum + metres(list[i], point), 0);
    const share = length(best.points) / (length(best.all) || 1);
    return { distance: Math.round(best.leg.distance * share * 10) / 10, duration: Math.round(best.leg.duration * share * 10) / 10, geometry: encodePolyline(best.points) };
}

export function findLeg(legs, from, to) {
    if (pointKey(from) === pointKey(to)) {
        const here = [Number(from[1]), Number(from[0])];
        return { distance: 0, duration: 0, geometry: encodePolyline([here, here]) };
    }
    return legs[legKey(from, to)] ?? restOfLeg(legs, from, to);
}

/** An OSRM route answer through the points, or null with the pair that is not recorded. */
export function routeThrough(legs, points, { geometries = 'polyline', overview = 'simplified' } = {}) {
    const parts = [];
    for (let i = 0; i < points.length - 1; i++) {
        const leg = findLeg(legs, points[i], points[i + 1]);
        if (!leg) return { missing: legKey(points[i], points[i + 1]) };
        parts.push(leg);
    }
    const sum = (field) => Math.round(parts.reduce((total, leg) => total + leg[field], 0) * 10) / 10;
    const line = parts.flatMap((leg, i) => decodePolyline(leg.geometry).slice(i ? 1 : 0));
    const route = {
        distance: sum('distance'),
        duration: sum('duration'),
        weight: sum('duration'),
        weight_name: 'routability',
        legs: parts.map(({ distance, duration }) => ({ distance, duration, weight: duration, summary: '', steps: [] })),
    };
    if (overview !== 'false') {
        route.geometry = geometries === 'geojson' ? { type: 'LineString', coordinates: line.map(([lat, lng]) => [lng, lat]) } : encodePolyline(line);
    }
    return { answer: { code: 'Ok', routes: [route], waypoints: points.map((point) => ({ location: point.map(Number), name: '', distance: 0 })) } };
}

export function tableOf(legs, points, { annotations = 'duration', sources = 'all', destinations = 'all' } = {}) {
    const pick = (list) => (list === 'all' ? points.map((_, i) => i) : list.split(';').map(Number));
    const [from, to] = [pick(sources), pick(destinations)];
    const cell = (field) => from.map((a) => to.map((b) => findLeg(legs, points[a], points[b])?.[field] ?? null));
    const answer = { code: 'Ok', sources: from.map((i) => ({ location: points[i].map(Number), name: '' })), destinations: to.map((i) => ({ location: points[i].map(Number), name: '' })) };
    if (annotations.includes('duration')) answer.durations = cell('duration');
    if (annotations.includes('distance')) answer.distances = cell('distance');
    return answer;
}

const FILE = process.env.ROUTES ?? '/srv/data/routes.json';
const load = () => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { legs: {} });

/** `server.mjs --record "lng,lat;lng,lat" …`: fetch the legs that are not in the file yet. */
async function record(keys) {
    const data = load();
    for (const pair of keys) {
        const key = legKey(...pair.split(';').map((point) => point.split(',')));
        if (data.legs[key]) continue;
        const response = await fetch(`${UPSTREAM}/route/v1/driving/${key}?overview=full&geometries=polyline`);
        const route = (await response.json()).routes?.[0];
        if (!route) throw new Error(`no route for ${key}`);
        data.legs[key] = { distance: route.distance, duration: route.duration, geometry: route.geometry };
        console.log(`recorded ${key}`);
        // The demo server asks for at most one request a second.
        await new Promise((resolve) => setTimeout(resolve, 1100));
    }
    const legs = Object.fromEntries(Object.entries(data.legs).sort(([a], [b]) => (a < b ? -1 : 1)));
    writeFileSync(FILE, `${JSON.stringify({ ...data, legs }, null, 1)}\n`);
}

function serve() {
    const { legs } = load();
    createServer((request, response) => {
        const url = new URL(request.url, 'http://routing');
        const send = (status, body) => {
            response.writeHead(status, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify(body));
        };
        if (url.pathname === '/health') return send(200, { ok: true });
        const match = url.pathname.match(/^\/(route|table)\/v1\/driving\/([-\d.,;]+)$/);
        if (!match) return send(400, { code: 'InvalidUrl' });
        const points = match[2].split(';').map((pair) => pair.split(','));
        const options = Object.fromEntries(url.searchParams);
        if (match[1] === 'table') return send(200, tableOf(legs, points, options));
        const { answer, missing } = routeThrough(legs, points, options);
        if (answer) return send(200, answer);
        // scripts/record-routes.sh reads these lines.
        console.error(`not recorded: ${missing}`);
        return send(400, { code: 'NoRoute', message: `${missing} is not in routes.json; see scripts/record-routes.sh` });
    }).listen(Number(process.env.PORT ?? 5000));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    if (process.argv[2] === '--record') await record(process.argv.slice(3));
    else serve();
}
