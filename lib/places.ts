import { validPoint, type Place } from "./geo";
import { cityBox, inCity } from "./city";

const city = "TP. Hồ Chí Minh";
// Street-side locations on Hai Bà Trưng and Lê Duẩn, not the building centroids.
export const defaultPair: [Place, Place] = [
  { name: "Bệnh viện Nhi đồng 2", address: "Hai Bà Trưng, " + city, lat: 10.7798555, lng: 106.701527 },
  { name: "Dinh Độc Lập", address: "Lê Duẩn, " + city, lat: 10.778308, lng: 106.6965283 },
];

export const places: Place[] = [
  { name: "Chợ Bến Thành", address: "Quận 1, " + city, lat: 10.77255, lng: 106.69806 },
  { name: "Landmark 81", address: "Bình Thạnh, " + city, lat: 10.7951, lng: 106.72185 },
  { name: "Sân bay Tân Sơn Nhất", address: "Tân Bình, " + city, lat: 10.8188, lng: 106.6519 },
  { name: "Nhà thờ Đức Bà", address: "Quận 1, " + city, lat: 10.77978, lng: 106.69902 },
  { name: "Thủ Dầu Một", address: city, lat: 10.9804, lng: 106.6519 },
  { name: "Vũng Tàu", address: city, lat: 10.346, lng: 107.0843 },
  { name: "Côn Đảo", address: city, lat: 8.687, lng: 106.608 },
  { name: city, address: "Việt Nam", lat: 10.7769, lng: 106.7009 },
  ...defaultPair,
].filter(inCity);

export function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^\p{L}\d]/gu, "");
}

export function coordinates(text: string) {
  const match = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const point = { lat: Number(match[1]), lng: Number(match[2]), name: text.trim() };
  return validPoint(point) ? point : null;
}

type Feature = { geometry: { coordinates: number[] }; properties: Record<string, string> };
const cache = new Map<string, Place[]>();

export async function search(text: string, signal: AbortSignal) {
  const key = text.toLowerCase();
  const cached = cache.get(key);
  if (cached) return cached;
  const query = new URLSearchParams({
    q: text, limit: "15", lat: "10.7769", lon: "106.7009", zoom: "10", bbox: cityBox.join(","),
  });
  const endpoint = process.env.NEXT_PUBLIC_PHOTON_URL || "https://photon.komoot.io/api/";
  const response = await fetch(endpoint + "?" + query, { signal });
  if (!response.ok) throw Error("Search unavailable");
  const { features }: { features: Feature[] } = await response.json();
  const results: Place[] = [];
  for (const { geometry, properties: p } of features) {
    const [lng, lat] = geometry.coordinates;
    const street = [p.housenumber, p.street].filter(Boolean).join(" ");
    const name = p.name || street || p.city;
    if (!name || !inCity({ lat, lng })) continue;
    const address = [...new Set([street, p.district, p.city, p.state, p.country])]
      .filter(part => part && part !== name).join(", ");
    results.push({ name, address, lat, lng });
  }
  if (cache.size > 80) cache.clear();
  cache.set(key, results);
  return results;
}
