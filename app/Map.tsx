import { useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from "react";
import { Crosshair, Maximize, Minimize, Minus, Plus, Ruler } from "lucide-react";
import type { Map as LeafletMap } from "leaflet";
import { fit, route, screen, type View } from "../lib/frame";
import { distanceLabel, project, type Pair, type Point } from "../lib/geo";
import type { Road } from "../lib/road";
import { cityBox, cityRing, inCity } from "../lib/city";

const [west, south, east, north] = cityBox;

type Props = {
  pair: Pair;
  road?: Road | null;
  panel: RefObject<HTMLElement | null>;
  result: string;
  expanded: boolean;
  onExpand: () => void;
  onClick: (point: Point) => void;
};

function Pin({ end = false, label, above }: { end?: boolean; label: string; above?: boolean }) {
  return <div className={"pin " + (end ? "end" : "")}>
    <svg width="48" height="60" viewBox="0 0 48 60" aria-hidden="true">
      <path d="M24 57C20 51 3 37 3 24a21 21 0 1 1 42 0c0 13-17 27-21 33Z"
        stroke="white" strokeWidth="3.5" strokeLinejoin="round" fill="currentColor" />
      <text x="24" y="31" fill="white" textAnchor="middle" fontSize="21" fontWeight="800">
        {end ? "B" : "A"}
      </text>
    </svg>
    <span className={above ? "above" : undefined}>{label}</span>
  </div>;
}

type Pixel = { x: number; y: number };

// Locate labels by length along the road, since a straight midpoint can fall
// in the middle of a block or a river. Pixel lengths share the same zoom scale.
function legLabels(path: Pixel[], via: NonNullable<Road["via"]>, start: Pixel, end: Pixel,
  corner: Pixel, middle: Pixel | null, width: number, aboveA: boolean, aboveB: boolean) {
  const compact = width <= 740, narrow = width <= 365;
  const lengths = [0];
  for (let i = 1; i < path.length; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  }
  const total = lengths.at(-1)!;
  const split = total * via.first / (via.first + via.second);
  const labels: (Pixel & { text: string })[] = [];
  for (const [from, to, meters] of [[0, split, via.first], [split, total, via.second]]) {
    const text = distanceLabel(meters);
    const halfWidth = narrow ? 5 + text.length * 2.9 : compact ? 7 + text.length * 3.3 : 11 + text.length * 4;
    for (const fraction of [0.5, 0.4, 0.6, 0.3, 0.7, 0.45, 0.55, 0.65, 0.35, 0.25, 0.75]) {
      const target = from + fraction * (to - from);
      const i = lengths.findIndex(n => n >= target);
      if (i < 1) continue;
      const t = (target - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
      const x = path[i - 1].x + t * (path[i].x - path[i - 1].x);
      const y = path[i - 1].y + t * (path[i].y - path[i - 1].y);
      const clear = (other: Pixel, w: number, h: number) =>
        Math.abs(x - other.x) > w || Math.abs(y - other.y) > h;
      const clearPin = (p: Pixel, above: boolean) => {
        const height = narrow ? 38 : compact ? 48 : 60;
        const nameY = p.y + (above ? -height - 21 : 24);
        return clear({ x: p.x, y: p.y - height / 2 }, halfWidth + height * 0.4, height / 2 + 12) &&
          clear({ x: p.x, y: nameY }, halfWidth + (compact ? 62 : 98), compact ? 25 : 33);
      };
      if (clearPin(start, aboveA) && clearPin(end, aboveB) && clear(corner, halfWidth + 15, narrow ? 21 : compact ? 25 : 32) &&
        (!middle || clear(middle, halfWidth + (compact ? 46 : 68), compact ? 30 : 43)) &&
        labels.every(other => clear(other, halfWidth + 45, 37))) {
        labels.push({ x, y, text });
        break;
      }
    }
  }
  return labels;
}

export default function MapView({ pair, result, road, panel, onClick, expanded, onExpand }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const [view, setView] = useState<View & { width: number; height: number }>();
  const [failure, setFailure] = useState(false);
  const [retry, setRetry] = useState(0);
  const points = useMemo(() => route(pair), [pair]);
  const street = useMemo(() => road?.path.map(project) ?? [], [road]);
  const extent = useMemo(() => points.concat(street), [points, street]);
  const click = useEffectEvent(onClick);

  function centerMap() {
    const map = mapRef.current;
    if (!map || !root.current || !panel.current) return;
    const { center, zoom } = fit(extent, root.current.clientWidth, root.current.clientHeight,
      panel.current.getBoundingClientRect());
    // Allow enough room for long measurements to Côn Đảo, including the panel offset.
    map.setMinZoom(Math.min(8, zoom));
    const half = map.getSize().divideBy(2);
    const target = map.project(center, zoom);
    const nw = map.unproject(target.subtract(half), zoom);
    const se = map.unproject(target.add(half), zoom);
    map.setMaxBounds([
      [Math.min(south, se.lat), Math.min(west, nw.lng)],
      [Math.max(north, nw.lat), Math.max(east, se.lng)],
    ]);
    map.setView(center, zoom, { animate: false });
  }
  const recenter = useEffectEvent(centerMap);
  useEffect(() => {
    const only = pair[0] || pair[1];
    if (points.length === 1 && only?.picked) return;
    if (points.length) recenter();
  }, [points, pair, expanded, extent]);
  useEffect(() => {
    const container = root.current!;
    let disposed = false;
    const observer = new ResizeObserver(() => {
      mapRef.current?.invalidateSize();
      recenter();
    });
    void import("leaflet").then(L => {
      if (disposed) return;
      const map = L.map(container, {
        zoomControl: false, zoomSnap: 0, zoomAnimation: false, minZoom: 1, maxZoom: 19,
        attributionControl: false, maxBoundsViscosity: 1,
      });
      mapRef.current = map;
      const url = process.env.NEXT_PUBLIC_OSM_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
      const bounds = L.latLngBounds([south, west], [north, east]);
      const layer = L.tileLayer(url, { maxZoom: 19, bounds, noWrap: true }).addTo(map);
      L.polygon([[[85, -180], [85, 180], [-85, 180], [-85, -180]], cityRing], {
        interactive: false, stroke: false, fillColor: "#e9edf2", fillOpacity: 0.88, fillRule: "evenodd",
      }).addTo(map);
      L.polyline(cityRing, {
        interactive: false, color: "#265dff", weight: 2, dashArray: "6 5", opacity: 0.8,
      }).addTo(map);
      let failed = 0;
      layer.on("tileerror", () => { if (++failed === 4) setFailure(true); });
      layer.on("tileload", () => { failed = 0; });
      map.on("move", () => setView({
        center: map.getCenter(), zoom: map.getZoom(),
        width: container.clientWidth, height: container.clientHeight,
      }));
      // The rectangular pan limits also contain neighbouring provinces. Keep
      // the last usable view if a drag or zoom takes the whole city off screen.
      let lastView: View | undefined;
      map.on("moveend", () => {
        const center = map.getCenter();
        const area = map.getBounds();
        if (inCity(center) || [area.getNorthWest(), area.getNorthEast(),
          area.getSouthWest(), area.getSouthEast()].some(inCity) ||
          cityRing.some(point => area.contains(point))) {
          lastView = { center, zoom: map.getZoom() };
        } else if (lastView) {
          const previous = lastView;
          lastView = undefined;
          map.setView(previous.center, previous.zoom, { animate: false });
        }
      });
      map.on("click", event => click(event.latlng.wrap()));
      recenter();
      observer.observe(container);
      if (panel.current) observer.observe(panel.current);
    }).catch(() => {
      if (!disposed) setFailure(true);
    });
    return () => {
      disposed = true;
      observer.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [panel, retry]);

  const pixels = view && points.length ? screen(points, view, view.width, view.height) : [];
  const start = pixels[0], end = pixels.at(-1), middle = pixels[Math.floor(pixels.length / 2)];
  const separation = start && end ? Math.hypot(start.x - end.x, start.y - end.y) : 0;
  const line = pixels.map(p => p.x + "," + p.y).join(" ");
  const roadPixels = view && street.length ? screen(street, view, view.width, view.height) : [];
  const roadLine = roadPixels.map(p => p.x + "," + p.y).join(" ");
  const corner = view && road?.via && screen([project(road.via.point)], view, view.width, view.height)[0];
  const showCorner = corner && start && end && [start, end].every(p => Math.hypot(p.x - corner.x, p.y - corner.y) > 36);
  const showDistance = result && separation > 145 &&
    (!showCorner || Math.abs(corner.x - middle.x) > 82 || Math.abs(corner.y - middle.y) > 38);
  const compact = !!view && view.width <= 740;
  const above = (p?: Pixel, other?: Pixel) => !!p && !!other && p.y > 105 && p.y < other.y - 20 &&
    !(showCorner && compact && Math.abs(p.x - corner.x) < 78 && Math.abs(p.y - 69 - corner.y) < 30);
  const aboveA = above(start, end), aboveB = above(end, start);
  const labels = view && showCorner && road?.via
    ? legLabels(roadPixels, road.via, start, end, corner, showDistance ? middle : null, view.width, aboveA, aboveB) : [];

  return <>
    <div ref={root} className="basemap" aria-label="Bản đồ đo khoảng cách" role="region" />
    <div className="credit">
      <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">OSRM</a> ·{" "}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> ·{" "}
      <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Sửa bản đồ</a>
    </div>
    <div className="overlay absolute inset-0 pointer-events-none">
      {road && roadLine && <svg className="absolute inset-0 size-full" aria-label={"Tuyến ô tô " + distanceLabel(road.meters)}>
        <g fill="none" strokeLinejoin="round" strokeLinecap="round">
          <polyline points={roadLine} stroke="white" strokeWidth={9} />
          <polyline points={roadLine} stroke="var(--teal)" strokeWidth={5} />
        </g>
        {[roadPixels[0], roadPixels.at(-1)!].map((p, i) =>
          <circle key={i} cx={p.x} cy={p.y} r={5} fill="var(--teal)" stroke="white" strokeWidth={2} />)}
      </svg>}
      {result && separation > 1 && <svg className="absolute inset-0 size-full" aria-hidden="true">
        <polyline points={line} fill="none" stroke="white" strokeWidth={7} strokeLinecap="round" opacity={0.9} />
        <polyline points={line} fill="none" stroke="#215bfa" strokeDasharray="10 9" strokeLinecap="round" strokeWidth={4} />
      </svg>}
      {pair[0] && start && <div className="anchor" style={{ left: start.x, top: start.y }}>
        <Pin label={pair[0].name} above={aboveA} />
      </div>}
      {pair[1] && end && (!pair[0] || separation > 46) &&
        <div className="anchor" style={{ left: end.x, top: end.y }}>
          <Pin end label={pair[1].name} above={aboveB} />
        </div>}
      {showCorner && <span className="corner-label" style={{ left: corner.x, top: corner.y }}>C</span>}
      {labels.map((p, i) => <span key={i} className="leg-label" style={{ left: p.x, top: p.y }}>{p.text}</span>)}
      {showDistance && <div className="bubble flex items-center gap-2"
        style={{ left: middle.x, top: middle.y }}><Ruler size={17} />{result}</div>}
    </div>
    <button className="expand control" onClick={onExpand} aria-label={expanded ? "Hiện bảng đo" : "Mở rộng bản đồ"}
      title={expanded ? "Hiện bảng đo" : "Mở rộng bản đồ"}>{expanded ? <Minimize /> : <Maximize />}</button>
    <div className="tools flex flex-col gap-3">
      <button className="control" onClick={centerMap} title="Căn giữa bản đồ" aria-label="Căn giữa bản đồ"><Crosshair /></button>
      <div className="zoom">
        <button className="control" onClick={() => mapRef.current?.zoomIn()} aria-label="Phóng to"><Plus /></button>
        <button className="control" onClick={() => mapRef.current?.zoomOut()} aria-label="Thu nhỏ"><Minus /></button>
      </div>
    </div>
    {failure && <button className="retry" onClick={() => { setFailure(false); setRetry(x => x + 1); }}>
      Không tải được bản đồ. Thử lại
    </button>}
  </>;
}
