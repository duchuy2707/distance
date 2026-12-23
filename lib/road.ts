import { inCity } from "./city";
import { distance, project, unproject, validPoint, type Point } from "./geo";

export type Road = {
  path: Point[];
  meters: number;
  via?: { point: Point; first: number; second: number };
};

type Coordinate = [number, number];
type Reply = {
  code: string;
  waypoints: { location: Coordinate }[];
  routes: {
    geometry: { coordinates: Coordinate[] };
    distance: number;
    legs: { distance: number; annotation?: { distance: number[] } }[];
  }[];
};

const endpoint = process.env.NEXT_PUBLIC_OSRM_URL ||
  "https://routing.openstreetmap.de/routed-car/route/v1/driving";

// Keep both choices on the circle with AB as diameter. For nearly aligned
// endpoints, rotate the triangle so one leg doesn't collapse into a pin.
export function corners(a: Point, b: Point) {
  const p = project(a), q = project(b);
  const dx = (q.x - p.x) / 2, dy = (q.y - p.y) / 2;
  const aligned = Math.min(Math.abs(dx), Math.abs(dy)) < Math.hypot(dx, dy) * 0.15;
  const [x, y] = aligned ? [-dy, dx] : [dx, -dy];
  return [1, -1].map(sign => unproject(p.x + dx + sign * x, p.y + dy + sign * y));
}

function point([lng, lat]: Coordinate) {
  if (!validPoint({ lat, lng })) throw Error("Invalid road geometry");
  return { lat, lng };
}

// A direct route can already have the desired corner. Split only at a real
// bend, using OSRM's per-edge lengths rather than the two straight chords.
function roadTurn(path: Point[], meters: number, edges?: number[]): Road["via"] {
  if (!edges || edges.length !== path.length - 1) return;
  const a = path[0], b = path.at(-1)!;
  const ab = distance(a, b);
  const total = edges.reduce((sum, d) => sum + d, 0);
  if (!(total > 0) || meters > 2.6 * ab) return;
  let best: Road["via"];
  let score = Infinity, covered = 0;
  for (let i = 1; i < path.length - 1; i++) {
    covered += edges[i - 1];
    const c = path[i];
    const ac = distance(a, c), cb = distance(c, b);
    if (Math.min(ac, cb) < Math.max(15, ab * 0.1)) continue;
    const angleError = Math.abs(ac * ac + cb * cb - ab * ab) / (2 * ac * cb);
    if (angleError > Math.sin(Math.PI / 8)) continue;
    const before = distance(path[i - 1], c), after = distance(c, path[i + 1]);
    if (!before || !after) continue;
    const across = distance(path[i - 1], path[i + 1]);
    const turnError = Math.abs(before * before + after * after - across * across) / (2 * before * after);
    if (turnError > Math.SQRT1_2 || turnError + angleError >= score || !inCity(c)) continue;
    const first = meters * covered / total;
    if (first <= 0 || first >= meters) continue;
    score = turnError + angleError;
    best = { point: c, first, second: meters - first };
  }
  return best;
}

function parseRoad(data: Reply, through: boolean): Road | null {
  if (data.code === "NoSegment" || data.code === "NoRoute") return null;
  if (data.code !== "Ok") throw Error("Routing unavailable");
  const route = data.routes[0];
  const path = route.geometry.coordinates.map(point);
  if (path.length < 2 || !(route.distance > 0)) return null;
  const road: Road = { path, meters: route.distance };
  if (!through) {
    road.via = roadTurn(path, road.meters, route.legs?.[0]?.annotation?.distance);
    return road;
  }

  const [a, c, b] = data.waypoints.map(w => point(w.location));
  const first = route.legs[0].distance, second = route.legs[1].distance;
  const ac = distance(a, c), cb = distance(c, b), ab = distance(a, b);
  // Reject collapsed, very oblique or excessively circuitous detours after snapping.
  if (!inCity(c) || !(first > 0 && second > 0) || Math.min(ac, cb) < 15 ||
    Math.abs(ac * ac + cb * cb - ab * ab) > 2 * ac * cb * Math.sin(Math.PI / 8) ||
    route.distance > 2.6 * ab) return null;
  return { ...road, via: { point: c, first, second } };
}

// The public routing service allows at most one request per second.
let nextRequest = 0;
async function request(points: Point[], radius: number, signal: AbortSignal) {
  while (Date.now() < nextRequest) {
    await new Promise(resolve => setTimeout(resolve, nextRequest - Date.now()));
  }
  signal.throwIfAborted();
  nextRequest = Date.now() + 1050;
  const coords = points.map(p => p.lng.toFixed(6) + "," + p.lat.toFixed(6)).join(";");
  const radiuses = points.map((_, i) => i === 1 && points.length === 3 ? radius : 300).join(";");
  const url = endpoint.replace(/\/$/, "") + "/" + coords +
    "?overview=full&geometries=geojson&continue_straight=true&radiuses=" + radiuses +
    (points.length === 2 ? "&annotations=distance" : "");
  const response = await fetch(url, { signal });
  if (!response.ok && response.status !== 400) throw Error("Routing unavailable");
  return parseRoad(await response.json(), points.length === 3);
}

const cache = new Map<string, Road>();

export async function findRoad(a: Point, b: Point, signal: AbortSignal): Promise<Road | null> {
  const direct = distance(a, b);
  if (!direct || !inCity(a) || !inCity(b)) return null;
  const key = [a.lng, a.lat, b.lng, b.lat].join(",");
  const cached = cache.get(key);
  if (cached) return cached;
  const radius = Math.min(400, Math.round(direct * 0.12));
  const choices = direct >= 100 ? corners(a, b).filter(inCity).map(c => [a, c, b]) : [];
  // Short city trips often have a single right turn already. Avoid extra
  // requests and detours when the regular route gives us both legs.
  const attempts = direct < 1000 ? [[a, b], ...choices] : [...choices, [a, b]];
  let result: Road | null = null;
  for (const points of attempts) {
    try {
      const road = await request(points, radius, signal);
      if (!road) continue;
      result = road;
      if (road.via) break;
    } catch (error) {
      if (!result || signal.aborted) throw error;
      break;
    }
  }
  if (result) {
    if (cache.size >= 16) cache.delete(cache.keys().next().value!);
    cache.set(key, result);
  }
  return result;
}
