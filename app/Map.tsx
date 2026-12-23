import { useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from "react";
import { Crosshair, Maximize, Minimize, Minus, Plus, Ruler } from "lucide-react";
import type { Map as LeafletMap } from "leaflet";
import { fit, route, screen, type View } from "../lib/frame";
import type { Pair, Point } from "../lib/geo";
import { cityBox, cityRing, inCity } from "../lib/city";

const [west, south, east, north] = cityBox;

type Props = {
  pair: Pair;
  legs: { horizontal: string; vertical: string } | null;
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

function RightAngle({ start, end, legs }: {
  start: Pixel;
  end: Pixel;
  legs: NonNullable<Props["legs"]>;
}) {
  // Use the same projected world copy as the blue arc when crossing ±180°.
  const width = Math.abs(end.x - start.x);
  const height = Math.abs(end.y - start.y);
  if (width < 1 || height < 1) return null;
  const dx = Math.sign(start.x - end.x);
  const dy = Math.sign(end.y - start.y);
  const path = `M ${start.x} ${start.y} H ${end.x} V ${end.y}`;
  const size = Math.min(19, width / 4, height / 4);
  const showCorner = size >= 7;
  return <>
    <svg className="right-angle absolute inset-0 size-full" aria-hidden="true">
      <g fill="none" strokeLinejoin="round" strokeLinecap="round">
        <path d={path} stroke="white" strokeWidth="7" />
        <path d={path} stroke="currentColor" strokeWidth="3" />
      </g>
      {showCorner && <g transform={`translate(${end.x} ${start.y})`}>
        <rect x={dx < 0 ? -size : 0} y={dy < 0 ? -size : 0} width={size} height={size}
          fill="#ccfbf1" stroke="currentColor" strokeWidth="2.5" />
        <circle r="5" fill="currentColor" stroke="white" strokeWidth="2" />
        {width >= 150 && height >= 135 && <text x={dx * 37} y={dy * (width < 205 ? 32 : 16)}
          textAnchor="middle" dominantBaseline="central" fill="currentColor"
          stroke="white" strokeWidth="4" paintOrder="stroke">90°</text>}
      </g>}
    </svg>
    {width >= 158 && height >= 100 &&
      <span className="leg-label" style={{ left: (start.x + end.x) / 2, top: start.y }}>{legs.horizontal}</span>}
    {height >= 165 && width >= 180 &&
      <span className="leg-label" style={{ left: end.x, top: (start.y + end.y) / 2 }}>{legs.vertical}</span>}
    {width >= 65 && height >= 85 &&
      <span className="corner-label" style={{ left: end.x - dx * 15, top: start.y - dy * 15 }}>C</span>}
  </>;
}

export default function MapView({ pair, result, legs, panel, onClick, expanded, onExpand }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const [view, setView] = useState<View & { width: number; height: number }>();
  const [failure, setFailure] = useState(false);
  const [retry, setRetry] = useState(0);
  const points = useMemo(() => route(pair), [pair]);
  const click = useEffectEvent(onClick);

  function centerMap() {
    const map = mapRef.current;
    if (!map || !root.current || !panel.current) return;
    const { center, zoom } = fit(points, root.current.clientWidth, root.current.clientHeight,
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
  }, [points, pair, expanded]);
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

  return <>
    <div ref={root} className="basemap" aria-label="Bản đồ đo khoảng cách" role="region" />
    <a className="credit" href="https://www.openstreetmap.org/copyright"
      target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
    <div className="overlay absolute inset-0 pointer-events-none">
      {legs && start && end && <RightAngle start={start} end={end} legs={legs} />}
      {result && separation > 1 && <svg className="absolute inset-0 size-full" aria-hidden="true">
        <polyline points={line} fill="none" stroke="white" strokeWidth={7} strokeLinecap="round" opacity={0.9} />
        <polyline points={line} fill="none" stroke="#215bfa" strokeDasharray="10 9" strokeLinecap="round" strokeWidth={4} />
      </svg>}
      {pair[0] && start && <div className="anchor" style={{ left: start.x, top: start.y }}>
        <Pin label={pair[0].name} above={end && start.y > 105 && start.y < end.y - 20} />
      </div>}
      {pair[1] && end && (!pair[0] || separation > 46) &&
        <div className="anchor" style={{ left: end.x, top: end.y }}>
          <Pin end label={pair[1].name} above={start && end.y > 105 && end.y < start.y - 20} />
        </div>}
      {result && separation > 145 && <div className="bubble flex items-center gap-2"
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
