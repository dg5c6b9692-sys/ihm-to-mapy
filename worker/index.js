import { fetchShare, shareToRoutes, toGpx, fileName } from "../convert.js";

const MAX_SHARES = 5;
const HEADERS = { "access-control-allow-origin": "*" };

export default { fetch: handleRequest };

/**
 * Serves Israel Hiking Map shares as GPX at /gpx/<id>[,<id>…].gpx, so Mapy.com's import link
 * (mapy.com/fnc/v1/gpx?url=…) can open every route and day of a trip in one tap. Nothing is stored.
 * Used by the Worker and by the Cloudflare Pages function (service/functions): Mapy.com's server
 * won't fetch from workers.dev addresses, but does from pages.dev.
 */
export async function handleRequest(request) {
  const url = new URL(request.url);
  const match = url.pathname.match(/^\/gpx\/([A-Za-z0-9_,-]+?)(?:\.gpx)?$/);
  if (request.method !== "GET" || !match) {
    return new Response("Israel Hiking Map → Mapy.com GPX service. Use /gpx/<share id>.gpx", { status: 404, headers: HEADERS });
  }
  const ids = [...new Set(match[1].split(",").filter(Boolean))].slice(0, MAX_SHARES);
  try {
    const shares = await Promise.all(ids.map(async id => shareToRoutes(await fetchShare(id))));
    const routes = shares.flatMap(s => s.routes);
    const name = shares.length === 1 ? shares[0].title || ids[0] : "Israel Hiking Map routes";
    return new Response(toGpx(routes), {
      headers: {
        ...HEADERS,
        "content-type": "application/gpx+xml; charset=utf-8",
        "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(fileName(name))}`,
        "cache-control": "public, max-age=120"
      }
    });
  } catch (err) {
    return new Response(`Couldn't load that share: ${err.message}`, { status: 502, headers: HEADERS });
  }
}
