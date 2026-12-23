import boundary from "./hcmc.json";
import { validPoint, type Point } from "./geo";

// OpenStreetMap relation 1973756 (ODbL). GeoJSON positions are [longitude, latitude].
const ring = boundary.coordinates[0];
const xs = ring.map(([lng]) => lng);
const ys = ring.map(([, lat]) => lat);
export const cityBox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
export const cityRing = ring.map(([lng, lat]): [number, number] => [lat, lng]);

export function inCity(point: Point) {
  const { lat, lng } = point;
  const [west, south, east, north] = cityBox;
  if (!validPoint(point) || lng < west || lng > east || lat < south || lat > north) return false;

  // Count crossings of a ray to the east. The ring includes its closing vertex.
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [x1, y1] = ring[i - 1];
    const [x2, y2] = ring[i];
    if (lat < Math.min(y1, y2) || lat > Math.max(y1, y2)) continue;
    if (y1 === y2) {
      if (lng >= Math.min(x1, x2) && lng <= Math.max(x1, x2)) return true;
      continue;
    }
    const x = x1 + (lat - y1) * (x2 - x1) / (y2 - y1);
    if (Math.abs(x - lng) < 1e-10) return true;
    if ((y1 > lat) !== (y2 > lat) && lng < x) inside = !inside;
  }
  return inside;
}
