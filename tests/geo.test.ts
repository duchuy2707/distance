import assert from "node:assert/strict";
import test from "node:test";
import { arc, decodePair, distance, encodePair, format, project, unproject } from "../lib/geo";
import { corners, findRoad } from "../lib/road";
import { coordinates, defaultPair, normalize, places, search } from "../lib/places";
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

test("both potential corners give a right angle, including for aligned pins", () => {
  const [a, b] = places;
  for (const end of [b, { ...b, lat: a.lat }, { ...b, lng: a.lng }]) {
    for (const c of corners(a, end)) {
      assert.ok(Math.min(distance(a, c), distance(c, end)) > 100);
      assert.ok(Math.abs(Math.hypot(distance(a, c), distance(c, end)) - distance(a, end)) < 1);
    }
  }
});

test("default trip splits the existing 775 m route at the real turn on Lê Duẩn", async t => {
  const [a, b] = defaultPair;
  assert.deepEqual([a.name, b.name], ["Bệnh viện Nhi đồng 2", "Dinh Độc Lập"]);
  assert.equal(Math.round(distance(a, b)), 572);
  const fetch = t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(new URL(url).searchParams.get("annotations"), "distance");
    return Response.json({ code: "Ok", routes: [{
      distance: 775.3,
      legs: [{ distance: 775.3, annotation: { distance: [141.33, 141.75, 492.22] } }],
      geometry: { coordinates: [[106.701492, 10.779817], [106.700532, 10.780672],
        [106.699573, 10.781534], [106.696578, 10.778263]] },
    }] });
  });
  const road = await findRoad(a, b, new AbortController().signal);
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(road?.via);
  assert.deepEqual(road.via.point, { lng: 106.699573, lat: 10.781534 });
  assert.equal(Math.round(road.via.first), 283);
  assert.equal(Math.round(road.via.second), 492);
  assert.equal(road.via.first + road.via.second, road.meters);
});

test("OSRM route keeps street bends, snapped C and both driving distances", async t => {
  const [a, b] = places;
  const coords = [[106.698495, 10.772808], [106.721819, 10.772623], [106.721722, 10.795239]];
  const bend = [106.71, 10.77];
  const fetch = t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.ok(url.includes("106.698060,10.772550;106.721850,10.772550;106.721850,10.795100"));
    assert.ok(url.includes("geometries=geojson"));
    return Response.json({ code: "Ok", waypoints: coords.map(location => ({ location })),
      routes: [{ geometry: { coordinates: [coords[0], bend, ...coords.slice(1)] },
        distance: 7121.9, legs: [{ distance: 3715.1 }, { distance: 3406.8 }] }] });
  });
  const signal = new AbortController().signal;
  const road = await findRoad(a, b, signal);
  assert.deepEqual(road?.path[1], { lat: bend[1], lng: bend[0] });
  assert.deepEqual(road?.via, { point: { lat: coords[1][1], lng: coords[1][0] }, first: 3715.1, second: 3406.8 });
  assert.equal(road?.meters, 7121.9);
  assert.equal(await findRoad(a, b, signal), road);
  assert.equal(fetch.mock.callCount(), 1);
});

test("unreachable corners fall back to actual A–B geometry without a fake corner", async t => {
  const [b, a] = places;
  const fetch = t.mock.method(globalThis, "fetch", async (url: string) => {
    if (new URL(url).pathname.split(";").length === 3) return Response.json({ code: "NoSegment" }, { status: 400 });
    return Response.json({ code: "Ok", routes: [{ distance: 4800,
      legs: [{ annotation: { distance: [2000, 2800] } }], geometry: {
      coordinates: [[a.lng, a.lat], [106.71, 10.78], [b.lng, b.lat]] } }] });
  });
  const road = await findRoad(a, b, new AbortController().signal);
  assert.equal(fetch.mock.callCount(), 3);
  assert.equal(road?.meters, 4800);
  assert.equal(road?.via, undefined);
});

test("no route does not substitute straight lines and identical pins skip routing", async t => {
  const a = places[0], b = { ...a, lat: a.lat + 0.0005 };
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ code: "NoRoute" }, { status: 400 }));
  const signal = new AbortController().signal;
  assert.equal(await findRoad(a, a, signal), null);
  assert.equal(await findRoad(a, b, signal), null);
  assert.equal(fetch.mock.callCount(), 1);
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
