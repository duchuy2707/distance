import { arc, project, unproject, type Pair, type Point } from "./geo";

export type View = { center: Point; zoom: number };

export function route([a, b]: Pair) {
  return a && b ? arc(a, b) : a || b ? [project((a || b)!)] : [];
}

export function fit(points: ReturnType<typeof route>, width: number, height: number, panel: DOMRect): View {
  const mobile = width <= 740 && (width < 570 || height > 480);
  const left = mobile ? 0 : panel.right;
  const top = mobile ? panel.bottom : 0;
  // On phones the map controls occupy a 51 px strip on the right.
  const right = mobile ? 52 : 0;
  const roomX = width - left - right;
  const roomY = height - top;
  const spanX = mobile ? roomX - width * 0.31 - 12 : roomX * 0.66;
  const spanY = mobile ? Math.min(roomY * 0.58, roomY - 155) : Math.min(roomY * 0.56, roomY - 190);
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const west = Math.min(...xs), east = Math.max(...xs);
  const north = Math.min(...ys), south = Math.max(...ys);
  const scale = Math.min(
    Math.max(100, spanX) / (east - west || 1e-12),
    Math.max(48, spanY) / (south - north || 1e-12)
  );
  const zoom = points.length === 0 ? 12 : scale > 1e12 ? 15 :
    Math.min(19, Math.max(1, Math.log2(scale / 256)));
  const pixels = 256 * 2 ** zoom;
  const middle = points.length ? { x: (west + east) / 2, y: (north + south) / 2 } :
    project({ lat: 10.782, lng: 106.7 });
  return {
    center: unproject(middle.x - ((left - right) / 2 - (mobile ? 0 : 16)) / pixels,
      middle.y - (top / 2 + (mobile && roomY < 460 ? 16 : 0)) / pixels),
    zoom,
  };
}

export function screen(points: ReturnType<typeof route>, view: View, width: number, height: number) {
  const center = project(view.center);
  const pixels = 256 * 2 ** view.zoom;
  const shift = Math.round(center.x - points[Math.floor(points.length / 2)].x);
  return points.map(p => ({
    x: width / 2 + (p.x + shift - center.x) * pixels,
    y: height / 2 + (p.y - center.y) * pixels,
  }));
}
