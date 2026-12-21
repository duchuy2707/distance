import { validPoint, type Place } from "./geo";

const city = "TP. Hồ Chí Minh";
export const places: Place[] = [
  { name: "Chợ Bến Thành", address: "Quận 1, " + city, lat: 10.77255, lng: 106.69806 },
  { name: "Landmark 81", address: "Bình Thạnh, " + city, lat: 10.7951, lng: 106.72185 },
  { name: "Sân bay Tân Sơn Nhất", address: "Tân Bình, " + city, lat: 10.8188, lng: 106.6519 },
  { name: "Nhà thờ Đức Bà", address: "Quận 1, " + city, lat: 10.77978, lng: 106.69902 },
  { name: "Hồ Hoàn Kiếm", address: "Hà Nội", lat: 21.02875, lng: 105.85225 },
  { name: "Cầu Rồng", address: "Đà Nẵng", lat: 16.0611, lng: 108.2274 },
  { name: city, address: "Việt Nam", lat: 10.7769, lng: 106.7009 },
  { name: "Hà Nội", address: "Việt Nam", lat: 21.02851, lng: 105.80482 },
  { name: "Đà Nẵng", address: "Việt Nam", lat: 16.0544, lng: 108.2022 },
  { name: "Đà Lạt", address: "Lâm Đồng", lat: 11.9404, lng: 108.4583 },
  { name: "Vũng Tàu", address: "Việt Nam", lat: 10.346, lng: 107.0843 },
  { name: "Nha Trang", address: "Khánh Hòa", lat: 12.2388, lng: 109.1967 },
  { name: "Huế", address: "Việt Nam", lat: 16.4637, lng: 107.5909 },
  { name: "Hải Phòng", address: "Việt Nam", lat: 20.8449, lng: 106.6881 },
  { name: "Cần Thơ", address: "Việt Nam", lat: 10.034, lng: 105.788 },
];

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
  const query = new URLSearchParams({ q: text, limit: "7", lat: "16", lon: "106", zoom: "5" });
  const endpoint = process.env.NEXT_PUBLIC_PHOTON_URL || "https://photon.komoot.io/api/";
  const response = await fetch(endpoint + "?" + query, { signal });
  if (!response.ok) throw Error("Search unavailable");
  const { features }: { features: Feature[] } = await response.json();
  const results: Place[] = [];
  for (const { geometry, properties: p } of features) {
    const [lng, lat] = geometry.coordinates;
    const street = [p.housenumber, p.street].filter(Boolean).join(" ");
    const name = p.name || street || p.city;
    if (!name || !validPoint({ lat, lng })) continue;
    const address = [...new Set([street, p.district, p.city, p.state, p.country])]
      .filter(part => part && part !== name).join(", ");
    results.push({ name, address, lat, lng });
  }
  if (cache.size > 80) cache.clear();
  cache.set(key, results);
  return results;
}
