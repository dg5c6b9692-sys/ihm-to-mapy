/**
 * End-to-end check of the live site, the GPX service and the conversion, using two real shares.
 * Run: ../.tools/node/bin/node check.mjs
 */
import { fetchShare, shareToRoutes, mapyUrl, toGpx } from "./convert.js";

const SITE = "https://dg5c6b9692-sys.github.io/ihm-to-mapy/";
const SERVICE = "https://ihm-to-mapy.ihm2mapy.workers.dev";
const SHARES = { qX9G0Ecdci: { routes: 1, days: 3, points: 10 }, "5t3bbJQXoz": { routes: 4, days: 0, points: 7 } };
let failed = 0;

function check(ok, label) {
  console.log(`${ok ? "✔" : "✘"} ${label}`);
  if (!ok) failed++;
}

async function get(url) {
  const res = await fetch(url, { cache: "no-store" });
  return { status: res.status, type: res.headers.get("content-type") || "", text: await res.text() };
}

const count = (t, re) => (t.match(re) || []).length;

for (const file of ["", "convert.js", "sw.js", "manifest.webmanifest", "icon-180.png"]) {
  const r = await get(SITE + file);
  check(r.status === 200, `site ${file || "index.html"} → ${r.status}`);
}
const page = await get(SITE);
check(page.text.includes(SERVICE), "site links to the GPX service");
const localSw = (await import("node:fs")).readFileSync(new URL("./sw.js", import.meta.url), "utf8").match(/ihm2mapy-v\d+/)[0];
check((await get(SITE + "sw.js")).text.includes(localSw), `live site is the latest version (${localSw})`);

for (const [id, want] of Object.entries(SHARES)) {
  const { title, routes } = shareToRoutes(await fetchShare(id));
  const days = routes.reduce((n, r) => n + (r.days.length > 1 ? r.days.length : 0), 0);
  const points = routes.reduce((n, r) => n + r.markers.length, 0);
  check(routes.length === want.routes && days === want.days && points === want.points,
    `share ${id} “${title}”: ${routes.length} route(s), ${days} split day(s), ${points} points`);
  for (const r of routes) {
    for (const part of r.days.length > 1 ? r.days : [r]) {
      const u = mapyUrl(part, r.routeType);
      const via = u.url.includes("waypoints=") ? u.url.split("waypoints=")[1].split(";").length : 0;
      if (via > 15 || !u.url.startsWith("https://mapy.com/fnc/v1/route?")) check(false, `Mapy link for ${part.name} has ${via} via points`);
    }
  }
  const tracks = routes.reduce((n, r) => n + (r.days.length > 1 ? r.days.length : 1), 0);
  const gpx = await get(`${SERVICE}/gpx/${id}.gpx`);
  check(gpx.status === 200 && gpx.type.includes("gpx") && count(gpx.text, /<trk>/g) === tracks && count(gpx.text, /<wpt /g) === points,
    `service GPX for ${id}: ${count(gpx.text, /<trk>/g)} tracks, ${count(gpx.text, /<wpt /g)} points`);
  check(gpx.text === toGpx(routes), `service GPX for ${id} matches the app's own GPX`);
}
const both = await get(`${SERVICE}/gpx/${Object.keys(SHARES).join(",")}.gpx`);
check(both.status === 200 && count(both.text, /<trk>/g) === 7, `service GPX for both shares together: ${count(both.text, /<trk>/g)} tracks`);
check((await get(`${SERVICE}/gpx/nope!.gpx`)).status === 404, "service rejects an invalid share id");

console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
