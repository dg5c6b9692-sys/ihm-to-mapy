# Israel Hiking Map → Mapy.com

A small web app that converts routes planned on [Israel Hiking Map](https://israelhiking.osm.org.il) for import into [Mapy.com](https://mapy.com).

- Load a route from an Israel Hiking Map share link, or open a GPX, KML or GeoJSON export.
- **GPX for Mapy.com:** the exact line plus your marked points, ready for *My Maps → Import GPX*. On iPhone it opens straight in the Mapy.com app through the share sheet.
- **Open in Mapy.com:** opens Mapy.com's route planner with your start, end and via points (at most 15 via points).
- Can be installed on an iPhone with *Add to Home Screen*. Everything runs in the browser, except "Open all in Mapy.com", which uses a small Cloudflare Worker (`worker/`) that turns a share into GPX for Mapy.com's import link. It stores nothing.

Map tiles © Israel Hiking Map (CC BY-NC-SA 3.0), map data © OpenStreetMap contributors.
