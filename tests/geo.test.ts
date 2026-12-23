import assert from "node:assert/strict";
import test from "node:test";
import { arc, decodePair, distance, encodePair, format, perpendicularLegs, project, unproject } from "../lib/geo";
import { coordinates, normalize, places, search } from "../lib/places";
import { cityBox, cityRing, inCity } from "../lib/city";
import { fit, screen } from "../lib/frame";

test("distance is symmetric, zero for identical points, and in meters", () => {
  const a = { lat: 0, lng: 0 }, b = { lat: 0, lng: 1 };
  assert.equal(distance(a, a), 0);
  assert.equal(distance(a, b), distance(b, a));
  assert.ok(Math.abs(distance(a, b) - 111195) < 1);
  assert.equal(format(300).unit, "m");
  assert.deepEqual(format(1200), { number: "1,20", unit: "km" });
});

test("a route crossing the antimeridian uses the short arc", () => {
  const a = { lat: 30, lng: 179 }, b = { lat: 30, lng: -179 };
  const line = arc(a, b);
  assert.ok(distance(a, b) < 200000);
  assert.ok(Math.abs(line[0].x - line.at(-1)!.x) < 0.01);
  assert.ok(line[Math.floor(line.length / 2)].y < line[0].y);
});

test("the horizontal leg follows the starting latitude and the vertical leg follows a meridian", () => {
  const a = { lat: 60, lng: 179 }, b = { lat: 61, lng: -179 };
  const { horizontal, vertical } = perpendicularLegs(a, b);
  // Two degrees of longitude at 60 degrees span one degree at the equator.
  assert.ok(Math.abs(horizontal - 111195) < 1);
  assert.ok(Math.abs(vertical - 111195) < 1);
  assert.ok(perpendicularLegs(b, a).horizontal < horizontal);
  assert.equal(perpendicularLegs(b, a).vertical, vertical);
});

test("aligned or identical places have zero-length legs", () => {
  const a = { lat: 10, lng: 106 };
  assert.deepEqual(perpendicularLegs(a, a), { horizontal: 0, vertical: 0 });
  assert.equal(perpendicularLegs(a, { lat: 10, lng: 105 }).vertical, 0);
  assert.equal(perpendicularLegs(a, { lat: 11, lng: 106 }).horizontal, 0);
});

test("the local right triangle approximates the direct distance", () => {
  const [a, b] = places;
  const { horizontal, vertical } = perpendicularLegs(a, b);
  assert.ok(Math.abs(Math.hypot(horizontal, vertical) - distance(a, b)) < 1);
});

test("coordinates and unaccented place names", () => {
  assert.equal(normalize("Đà Nẵng"), "danang");
  assert.equal(coordinates("1, 181"), null);
  assert.equal(coordinates("10.75, -42.2")?.lng, -42.2);
  const p = project(places[1]);
  assert.ok(distance(unproject(p.x, p.y), places[1]) < 0.00001);
});

test("city limits include the merged areas, islands and all local suggestions", () => {
  assert.deepEqual(cityRing[0], cityRing.at(-1));
  assert.ok(places.length >= 5 && places.every(inCity));
  for (const [lat, lng] of [
    [10.77255, 106.69806], // Bến Thành
    [11.28, 106.358], // Dầu Tiếng
    [10.9804, 106.6519], // Thủ Dầu Một
    [10.346, 107.0843], // Vũng Tàu
    [8.687, 106.608], // Côn Đảo
    cityRing[12],
  ]) assert.ok(inCity({ lat, lng }), [lat, lng].join(","));
});

test("the city polygon excludes neighbouring provinces even inside the bounding box", () => {
  const [west, south, east, north] = cityBox;
  for (const [lat, lng] of [[10.9574, 106.8426], [10.532, 106.405], [10.72, 106.95]]) {
    assert.ok(lng > west && lng < east && lat > south && lat < north);
    assert.equal(inCity({ lat, lng }), false);
  }
  assert.equal(inCity({ lat: 21.02851, lng: 105.80482 }), false);
  assert.equal(inCity({ lat: NaN, lng: 106.7 }), false);
});

test("Photon search scopes the request and checks coordinates instead of old province names", async t => {
  const features = [
    { geometry: { coordinates: [106.6519, 10.9804] }, properties: { name: "Thủ Dầu Một", state: "Bình Dương" } },
    { geometry: { coordinates: [106.8426, 10.9574] }, properties: { name: "Biên Hòa", state: "TP.HCM" } },
  ];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(new URL(url).searchParams.get("bbox"), cityBox.join(","));
    return Response.json({ features });
  });
  const result = await search("test city boundary", new AbortController().signal);
  assert.deepEqual(result.map(p => p.name), ["Thủ Dầu Một"]);
});

test("shared link round trips names and ignores malformed input", () => {
  const a = { lat: 45, lng: -5, name: "Đường A & B" };
  const b = { lat: 5, lng: 9, name: "Đến" };
  assert.deepEqual(decodePair("#" + encodePair(a, b)), [a, b]);
  assert.equal(decodePair("#a=oops"), null);
  assert.equal(decodePair(encodePair(a, { ...b, lat: 102 })), null);
});

test("both markers remain outside the input panel", () => {
  for (const [w, h] of [[390, 844], [1366, 768]]) {
    const panel = { right: 408, bottom: 300 } as DOMRect;
    const line = arc(places[0], places[1]);
    const view = fit(line, w, h, panel);
    for (const { x, y } of screen(line, view, w, h)) {
      assert.ok(x > (w > 740 ? panel.right : 0) && x < w);
      assert.ok(y > (w > 740 ? 0 : panel.bottom) && y < h);
    }
  }
});

test("mobile labels leave the right-hand controls clear in both directions", () => {
  for (const [width, height] of [[320, 640], [375, 667], [390, 844]]) {
    for (const line of [arc(places[0], places[1]), arc(places[1], places[0])]) {
      const panel = { bottom: 355 } as DOMRect;
      const view = fit(line, width, height, panel);
      const pixels = screen(line, view, width, height);
      for (const { x, y } of [pixels[0], pixels.at(-1)!]) {
        const halfLabel = width * 0.31 / 2;
        assert.ok(x - halfLabel > 0 && x + halfLabel < width - 51);
        assert.ok(y > panel.bottom + 85 && y < height - 50);
      }
    }
  }
});
