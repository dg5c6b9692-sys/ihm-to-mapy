/**
 * Converts Israel Hiking Map routes for Mapy.com. Shared by the web app (index.html) and the GPX service
 * (worker/index.js), so a route converts the same way in both.
 */
export const IHM_HOSTS = ["https://israelhiking.osm.org.il", "https://mapeak.com"];
export const MAPY_MAX_POINTS = 17;

export const IHM_TO_MAPY = { Hike: "foot_hiking", Bike: "bike_mountain", "4WD": "car_short", None: "foot_hiking" };

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function camelize(o) {
  if (Array.isArray(o)) return o.map(camelize);
  if (o && typeof o === "object") {
    const r = {};
    for (const k in o) r[k.charAt(0).toLowerCase() + k.slice(1)] = camelize(o[k]);
    return r;
  }
  return o;
}

export function fromDataContainer(dc, fallbackName) {
  dc = camelize(dc);
  const out = [];
  (dc.routes || []).forEach((r, i) => {
    const segs = r.segments || [];
    const points = [];
    const via = [];
    const types = {};
    for (const s of segs) {
      for (const p of s.latlngs || []) points.push([p.lat, p.lng, p.alt]);
      if (s.routePoint) via.push([s.routePoint.lat, s.routePoint.lng]);
      if (s.routingType) types[s.routingType] = (types[s.routingType] || 0) + 1;
    }
    const routingType = Object.keys(types).sort((a, b) => types[b] - types[a])[0];
    const markers = (r.markers || []).map(m => ({ lat: m.latlng.lat, lng: m.latlng.lng, name: m.title, desc: m.description }));
    if (points.length < 2 && !markers.length) return;
    out.push({ name: r.name || fallbackName || `Route ${i + 1}`, desc: r.description, color: r.color, routingType, points, via, markers });
  });
  return out;
}

export function attachMarkers(out, markers, fileName) {
  if (!markers.length) return;
  if (out.length) out[0].markers.push(...markers);
  else out.push({ name: fileName, points: [], via: [], markers });
}

export function haversine(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function stats(points) {
  let dist = 0, up = 0, down = 0;
  for (let i = 1; i < points.length; i++) {
    dist += haversine(points[i - 1], points[i]);
    const a = points[i - 1][2], b = points[i][2];
    if (a != null && b != null && !isNaN(a) && !isNaN(b)) { if (b > a) up += b - a; else down += a - b; }
  }
  return { dist, up, down };
}

/** Picks the n points that keep the line's shape best, always keeping both ends (greedy Douglas–Peucker). */
export function reduceTo(points, n) {
  if (points.length <= n) return points.slice();
  const k = Math.cos(points[0][0] * Math.PI / 180);
  const xy = points.map(p => [p[1] * k, p[0]]);
  const off = (i, a, b) => {
    const [x, y] = xy[i], [x1, y1] = xy[a], [x2, y2] = xy[b];
    const dx = x2 - x1, dy = y2 - y1, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len)) : 0;
    return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
  };
  const keep = [0, points.length - 1];
  while (keep.length < n) {
    let best = -1, bestD = -1;
    for (let s = 0; s < keep.length - 1; s++) {
      for (let i = keep[s] + 1; i < keep[s + 1]; i++) {
        const d = off(i, keep[s], keep[s + 1]);
        if (d > bestD) { bestD = d; best = i; }
      }
    }
    if (best < 0) break;
    keep.push(best);
    keep.sort((a, b) => a - b);
  }
  return keep.map(i => points[i]);
}

export const NIGHT_RE = /חניון\s*לילה|חנ"?ל|לינה|לילה|camp|night|overnight|bivouac/i;
export const DAY_COLORS = ["#1d5fbf", "#d9730d", "#9b4dca", "#0f8b8d", "#c8102e", "#1f7a4d"];

export function cumulative(points) {
  const c = [0];
  for (let i = 1; i < points.length; i++) c.push(c[i - 1] + haversine(points[i - 1], points[i]));
  return c;
}

export function nearestIndex(points, lat, lng) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < points.length; i++) {
    const d = haversine(points[i], [lat, lng]);
    if (d < bestD) { bestD = d; best = i; }
  }
  return { i: best, d: bestD };
}

/**
 * Splits a multi-day route at its night-camp points (named like "חניון לילה", "לינה" or "camp"), so each day
 * can go to Mapy.com as its own route with its own 15 via points. Camps more than 1.5 km off the line are ignored.
 */
export function splitDays(r) {
  if (r.points.length < 2 || !r.markers.length) return [];
  const cum = cumulative(r.points), total = cum[cum.length - 1];
  const cuts = r.markers.filter(m => NIGHT_RE.test(m.name || ""))
    .map(m => nearestIndex(r.points, m.lat, m.lng))
    .filter(c => c.d <= 1500 && cum[c.i] > 500 && cum[c.i] < total - 500)
    .map(c => c.i);
  const idx = [...new Set(cuts)].sort((a, b) => a - b);
  if (!idx.length) return [];
  const bounds = [0, ...idx, r.points.length - 1];
  const viaIdx = r.via.map(v => nearestIndex(r.points, v[0], v[1]).i);
  const markerIdx = r.markers.map(m => nearestIndex(r.points, m.lat, m.lng).i);
  const word = /[\u0590-\u05FF]/.test(r.name) ? "יום" : "Day";
  const last = bounds.length - 2;
  return bounds.slice(0, -1).map((a, k) => {
    const b = bounds[k + 1];
    return {
      name: `${r.name} – ${word} ${k + 1}`, label: `${word} ${k + 1}`, desc: r.desc, color: DAY_COLORS[k % DAY_COLORS.length],
      routingType: r.routingType, points: r.points.slice(a, b + 1),
      via: [r.points[a], ...r.via.filter((v, j) => viaIdx[j] > a && viaIdx[j] < b), r.points[b]],
      markers: r.markers.filter((m, j) => (k === 0 || markerIdx[j] > a) && (k === last || markerIdx[j] <= b))
    };
  });
}

/** Shares sometimes hold the same line twice; keeps one copy and merges their points. */
export function mergeDuplicates(list, existing = []) {
  const out = [];
  const key = r => r.points.length >= 2 ? JSON.stringify(r.points.map(p => [+p[0].toFixed(6), +p[1].toFixed(6)])) : null;
  for (const r of list) {
    const k = key(r);
    const twin = k && [...existing, ...out].find(o => key(o) === k);
    if (!twin) { out.push(r); continue; }
    for (const m of r.markers) {
      if (!twin.markers.some(t => t.lat === m.lat && t.lng === m.lng && t.name === m.name)) twin.markers.push(m);
    }
  }
  return out;
}

export function dedupe(pts) {
  return pts.filter((p, i) => i === 0 || haversine(pts[i - 1], p) > 5);
}

export function mapyUrl(route, routeType) {
  const first = route.points[0], last = route.points[route.points.length - 1];
  let via = dedupe(route.via.length >= 2 ? route.via : []);
  if (via.length >= 2) {
    if (haversine(via[0], first) > 5) via.unshift(first);
    if (haversine(via[via.length - 1], last) > 5) via.push(last);
  }
  const pts = via.length >= 2 && via.length <= MAPY_MAX_POINTS ? via : reduceTo(route.points, MAPY_MAX_POINTS);
  const f = p => `${p[1].toFixed(6)},${p[0].toFixed(6)}`;
  let url = `https://mapy.com/fnc/v1/route?mapset=outdoor&start=${f(pts[0])}&end=${f(pts[pts.length - 1])}&routeType=${routeType}`;
  const mid = pts.slice(1, -1);
  if (mid.length) url += "&waypoints=" + mid.map(f).join(";");
  return { url, count: pts.length, simplified: !(via.length >= 2 && via.length <= MAPY_MAX_POINTS) };
}

export function xml(s) { return esc(s); }

export function toGpx(list) {
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="IHM to Mapy" xmlns="http://www.topografix.com/GPX/1/1">',
    `<metadata><name>${xml(list.length === 1 ? list[0].name : "Israel Hiking Map routes")}</name></metadata>`];
  let n = 0;
  for (const r of list) for (const m of r.markers) {
    const name = (m.name || "").trim() || `Point ${++n}`;
    lines.push(`<wpt lat="${m.lat.toFixed(7)}" lon="${m.lng.toFixed(7)}"><name>${xml(name)}</name>${m.desc ? `<desc>${xml(m.desc.trim())}</desc>` : ""}</wpt>`);
  }
  for (const r of list.flatMap(r => r.days && r.days.length > 1 ? r.days : [r])) {
    if (r.points.length < 2) continue;
    lines.push(`<trk><name>${xml(r.name)}</name>${r.desc ? `<desc>${xml(r.desc)}</desc>` : ""}<trkseg>`);
    let prev;
    for (const p of r.points) {
      if (prev && prev[0] === p[0] && prev[1] === p[1]) continue;
      const ele = p[2] != null && !isNaN(p[2]) ? `<ele>${(+p[2]).toFixed(1)}</ele>` : "";
      lines.push(`<trkpt lat="${p[0].toFixed(7)}" lon="${p[1].toFixed(7)}">${ele}</trkpt>`);
      prev = p;
    }
    lines.push("</trkseg></trk>");
  }
  lines.push("</gpx>");
  return lines.join("\n");
}

export function fileName(name) {
  return ((name || "route").replace(/[\\/:*?"<>|]+/g, "_").trim().slice(0, 80) || "route") + ".gpx";
}

export function shareId(input) {
  const s = input.trim();
  const m = s.match(/\/share\/([A-Za-z0-9_-]+)/) || s.match(/[?&]s=([A-Za-z0-9_-]+)/) || s.match(/^([A-Za-z0-9_-]{4,})$/);
  return m && m[1];
}

/** Reads a share from Israel Hiking Map, trying its current host first. */
export async function fetchShare(id) {
  let lastErr;
  for (const host of IHM_HOSTS) {
    try {
      const res = await fetch(`${host}/api/urls/${encodeURIComponent(id)}`, { headers: { Accept: "application/json" } });
      if (!res.ok) { lastErr = new Error(`The server answered ${res.status}.`); continue; }
      return camelize(await res.json());
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error("unknown error");
}

/** Turns a share into routes named after the trip, with duplicates merged and multi-day routes split. */
export function shareToRoutes(share) {
  share = camelize(share);
  const title = (share.title || "").trim();
  const list = mergeDuplicates(fromDataContainer(share.dataContainer || {}, title));
  if (list.length === 1 && title) list[0].name = title;
  if (list.length > 1 && title) list.forEach((r, k) => { r.name = r.name && r.name.trim() !== title ? `${title} – ${r.name.trim()}` : `${title} – ${k + 1}`; });
  for (const r of list) r.days = splitDays(r);
  return { title, routes: list };
}
