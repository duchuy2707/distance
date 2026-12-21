import assert from "node:assert/strict";
import test from "node:test";
import { arc, decodePair, distance, encodePair, format, project, unproject } from "../lib/geo";
import { coordinates, normalize, places } from "../lib/places";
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

test("coordinates and unaccented place names", () => {
  assert.equal(normalize("Đà Nẵng"), "danang");
  assert.equal(coordinates("1, 181"), null);
  assert.equal(coordinates("10.75, -42.2")?.lng, -42.2);
  const p = project(places[1]);
  assert.ok(distance(unproject(p.x, p.y), places[1]) < 0.00001);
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
