export type Point = { lat: number; lng: number };
export type Place = Point & { name: string; address?: string; picked?: boolean };
export type Pair = [Place | null, Place | null];
const rad = Math.PI / 180;
const radius = 6371008.8;

export function validPoint({ lat, lng }: Point) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

export function distance(a: Point, b: Point) {
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 2 * radius * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function format(meters: number) {
  const km = Math.round(meters) >= 1000;
  const number = (km ? meters / 1000 : meters).toLocaleString("vi-VN", {
    minimumFractionDigits: km ? 2 : 0,
    maximumFractionDigits: km ? 2 : 0,
  });
  return { number, unit: km ? "km" : "m" };
}

export function wrap(lng: number) {
  return lng - 360 * Math.floor((lng + 180) / 360);
}

// Follow A's parallel to B's longitude, then B's meridian to B.
// A parallel is generally not a great circle, so measure its own arc.
export function perpendicularLegs(a: Point, b: Point) {
  const horizontal = radius * Math.cos(a.lat * rad) * Math.abs(wrap(b.lng - a.lng)) * rad;
  const vertical = radius * Math.abs(b.lat - a.lat) * rad;
  return { horizontal, vertical };
}

export function distanceLabel(meters: number) {
  const { number, unit } = format(meters);
  return number + " " + unit;
}

// Leaflet uses a 256 px Web Mercator world at zoom zero.
export function project({ lat, lng }: Point) {
  const phi = Math.max(-85.051129, Math.min(85.051129, lat)) * rad;
  return { x: lng / 360, y: -Math.asinh(Math.tan(phi)) / (2 * Math.PI) };
}

export function unproject(x: number, y: number) {
  return { lat: -Math.atan(Math.sinh(y * 2 * Math.PI)) / rad, lng: wrap(x * 360) };
}

// Sample the shortest great-circle arc, keeping adjacent points on the same world copy.
export function arc(a: Point, b: Point) {
  const angle = distance(a, b) / radius;
  const steps = 2 * Math.max(1, Math.ceil(angle * 60));
  const d = (b.lng - a.lng) * rad;
  const p = a.lat * rad, q = b.lat * rad;
  const bearing = Math.atan2(Math.sin(d) * Math.cos(q),
    Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(d));
  let previous = a.lng;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i * angle / steps;
    const sinLat = Math.sin(p) * Math.cos(t) + Math.cos(p) * Math.sin(t) * Math.cos(bearing);
    const lat = i === steps ? b.lat : Math.asin(Math.max(-1, Math.min(1, sinLat))) / rad;
    const lng = i === steps ? b.lng : a.lng + Math.atan2(Math.sin(bearing) * Math.sin(t) * Math.cos(p),
      Math.cos(t) - Math.sin(p) * sinLat) / rad;
    previous += wrap(lng - previous);
    return project({ lat, lng: previous });
  });
}

export function encodePair(a: Place, b: Place) {
  return new URLSearchParams({ a: JSON.stringify([a.lat, a.lng, a.name]), b: JSON.stringify([b.lat, b.lng, b.name]) }).toString();
}

export function decodePair(hash: string): Pair | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  try {
    const points = ["a", "b"].map(key => {
      const [lat, lng, name] = JSON.parse(params.get(key) ?? "");
      if (!validPoint({ lat, lng }) || typeof name !== "string" || !name.trim()) throw Error();
      return { lat, lng, name: name.slice(0, 160) };
    });
    return [points[0], points[1]];
  } catch {
    return null;
  }
}
