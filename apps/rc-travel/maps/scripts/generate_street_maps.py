#!/usr/bin/env python3
"""
Generate street-level aerial pixel maps for major cities & landmarks across
Canada, the United States, and Mexico from public-domain / open satellite imagery:

  - United States: USGS The National Map (USGSImageryOnly, z=16, ~2.4 m/px)
    Public Domain — https://basemap.nationalmap.gov/
  - Canada & Mexico: EOX Sentinel-2 Cloudless 2020 (z=14, ~10 m/px)
    Open Data (Copernicus Sentinel-2, CC BY 4.0) — https://s2maps.eu/

Usage:
  /opt/anaconda3/bin/python3 apps/rc-travel/maps/scripts/generate_street_maps.py \
      --cache /path/to/geo_cache \
      --out apps/rc-travel/maps
"""

import argparse
import concurrent.futures
import json
import math
import time
import urllib.request
from pathlib import Path

from PIL import Image, ImageEnhance

USGS_URL = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"
EOX_URL = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg"

# (id, name, country, region_code, lat, lon, source, zoom, grid_radius_tiles)
# grid_radius=2 -> 4x4 tiles (1024x1024 raw) centered around tile(lat, lon)
CITIES = [
    # United States — USGS Public Domain (z=16, ~2.4 m/px street view)
    ("us-nyc-manhattan", "New York City — Midtown & Central Park South", "US", "NY", 40.7614, -73.9776, "USGS", 16, 2),
    ("us-sf-downtown", "San Francisco — Downtown & Embarcadero", "US", "CA", 37.7929, -122.3971, "USGS", 16, 2),
    ("us-la-downtown", "Los Angeles — Downtown", "US", "CA", 34.0522, -118.2437, "USGS", 16, 2),
    ("us-chicago-loop", "Chicago — The Loop & Millennium Park", "US", "IL", 41.8826, -87.6226, "USGS", 16, 2),
    ("us-dc-mall", "Washington, D.C. — National Mall & Capitol", "US", "DC", 38.8895, -77.0353, "USGS", 16, 2),
    ("us-seattle-dt", "Seattle — Downtown & Waterfront", "US", "WA", 47.6062, -122.3321, "USGS", 16, 2),
    ("us-boston-common", "Boston — Common & Back Bay", "US", "MA", 42.3551, -71.0656, "USGS", 16, 2),
    ("us-miami-beach", "Miami Beach — South Beach", "US", "FL", 25.7825, -80.1324, "USGS", 16, 2),
    ("us-austin-dt", "Austin — Downtown & Congress Ave", "US", "TX", 30.2672, -97.7431, "USGS", 16, 2),
    ("us-denver-dt", "Denver — Downtown & LoDo", "US", "CO", 39.7508, -104.9966, "USGS", 16, 2),
    ("us-vegas-strip", "Las Vegas — The Strip", "US", "NV", 36.1147, -115.1728, "USGS", 16, 2),
    ("us-nola-fq", "New Orleans — French Quarter", "US", "LA", 29.9584, -90.0644, "USGS", 16, 2),
    ("us-honolulu-waikiki", "Honolulu — Waikiki Beach", "US", "HI", 21.2793, -157.8292, "USGS", 16, 2),
    ("us-anchorage-dt", "Anchorage — Downtown", "US", "AK", 61.2181, -149.9003, "USGS", 16, 2),
    ("us-sanjuan-old", "San Juan — Old San Juan", "US", "PR", 18.4655, -66.1057, "USGS", 16, 2),
    # Canada — EOX Sentinel-2 Cloudless (z=14, ~10 m/px open data)
    ("ca-toronto-dt", "Toronto — Downtown & Harbourfront", "CA", "CA-ON", 43.6426, -79.3871, "S2", 14, 1),
    ("ca-vancouver-dt", "Vancouver — Downtown & Stanley Park", "CA", "CA-BC", 49.2888, -123.1338, "S2", 14, 1),
    ("ca-montreal-old", "Montréal — Old Port & Downtown", "CA", "CA-QC", 45.5017, -73.5673, "S2", 14, 1),
    ("ca-ottawa-hill", "Ottawa — Parliament Hill & Rideau Canal", "CA", "CA-ON", 45.4236, -75.7009, "S2", 14, 1),
    ("ca-calgary-dt", "Calgary — Downtown & Bow River", "CA", "CA-AB", 51.0447, -114.0719, "S2", 14, 1),
    ("ca-quebec-old", "Québec City — Old Québec", "CA", "CA-QC", 46.8139, -71.2080, "S2", 14, 1),
    ("ca-halifax-dt", "Halifax — Harbour & Citadel", "CA", "CA-NS", 44.6488, -63.5752, "S2", 14, 1),
    ("ca-winnipeg-forks", "Winnipeg — The Forks & Downtown", "CA", "CA-MB", 49.8879, -97.1313, "S2", 14, 1),
    # Mexico — EOX Sentinel-2 Cloudless (z=14, ~10 m/px open data)
    ("mx-cdmx-zocalo", "Ciudad de México — Zócalo & Alameda", "MX", "MX-CDMX", 19.4326, -99.1332, "S2", 14, 1),
    ("mx-gdl-centro", "Guadalajara — Centro Histórico", "MX", "MX-JAL", 20.6767, -103.3475, "S2", 14, 1),
    ("mx-mty-macro", "Monterrey — Macroplaza & Fundidora", "MX", "MX-NLE", 25.6751, -100.2896, "S2", 14, 1),
    ("mx-cancun-hz", "Cancún — Zona Hotelera", "MX", "MX-ROO", 21.1322, -86.7484, "S2", 14, 1),
    ("mx-oaxaca-centro", "Oaxaca — Centro Histórico", "MX", "MX-OAX", 17.0608, -96.7253, "S2", 14, 1),
    ("mx-tijuana-centro", "Tijuana — Zona Río & Border", "MX", "MX-BCN", 32.5335, -117.0195, "S2", 14, 1),
    ("mx-cabo-marina", "Cabo San Lucas — Marina & El Arco", "MX", "MX-BCS", 22.8805, -109.9068, "S2", 14, 1),
    ("mx-merida-centro", "Mérida — Centro Histórico", "MX", "MX-YUC", 20.9674, -89.6237, "S2", 14, 1),
]


def deg2num_f(lat_deg: float, lon_deg: float, zoom: int):
    lat_rad = math.radians(lat_deg)
    n = 1 << zoom
    x = (lon_deg + 180.0) / 360.0 * n
    y = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return x, y


def num2deg(xtile: float, ytile: float, zoom: int):
    n = 1 << zoom
    lon_deg = xtile / n * 360.0 - 180.0
    lat_rad = math.atan(math.sinh(math.pi * (1.0 - 2.0 * ytile / n)))
    lat_deg = math.degrees(lat_rad)
    return lat_deg, lon_deg


def fetch_tile(cache_dir: Path, source: str, z: int, x: int, y: int) -> Path:
    dest = cache_dir / "street_tiles" / source / f"z{z}" / f"{y}_{x}.jpg"
    if dest.exists() and dest.stat().st_size > 200:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    url = (USGS_URL if source == "USGS" else EOX_URL).format(z=z, x=x, y=y)
    last_err = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "rc-travel-atlas/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = resp.read(50 * 1024 * 1024 + 1)
            if len(data) > 50 * 1024 * 1024:
                raise RuntimeError(f"Response too large for {url}")
            if len(data) < 200:
                raise RuntimeError(f"Small response ({len(data)}B)")
            tmp = dest.with_name(dest.name + ".tmp")
            tmp.write_bytes(data)
            tmp.replace(dest)
            return dest
        except Exception as e:
            last_err = e
            time.sleep(0.4 * (attempt + 1))
    raise RuntimeError(f"Failed {url}: {last_err}")


def render_city(cache_dir: Path, out_dir: Path, entry, size: int = 384):
    cid, name, country, code, lat, lon, source, z, rad = entry
    fx, fy = deg2num_f(lat, lon, z)
    cx, cy = int(fx), int(fy)

    if rad == 2:
        # 4x4 grid centered tightly around (fx, fy)
        x0 = cx - 2 if (fx - cx) < 0.5 else cx - 1
        y0 = cy - 2 if (fy - cy) < 0.5 else cy - 1
        span = 4
    else:
        # 3x3 grid
        x0 = cx - 1
        y0 = cy - 1
        span = 3

    coords = [(x0 + dx, y0 + dy) for dy in range(span) for dx in range(span)]
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(fetch_tile, cache_dir, source, z, x, y): (x, y) for x, y in coords}
        paths = {}
        for f in concurrent.futures.as_completed(futs):
            paths[futs[f]] = f.result()

    mosaic = Image.new("RGB", (span * 256, span * 256), (12, 12, 16))
    for (x, y), p in paths.items():
        with Image.open(p) as im:
            mosaic.paste(im.convert("RGB"), ((x - x0) * 256, (y - y0) * 256))

    # Ground resolution in meters/px at target latitude
    raw_mpp = 156543.03392 * math.cos(math.radians(lat)) / (2 ** z)
    px_mpp = round(raw_mpp * (mosaic.width / size), 1)

    px = mosaic.resize((size, size), Image.Resampling.LANCZOS)
    px = ImageEnhance.Color(px).enhance(1.12)
    px = ImageEnhance.Contrast(px).enhance(1.08)
    q = px.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)

    rel = f"street/{cid}.png"
    out_path = out_dir / rel
    out_path.parent.mkdir(parents=True, exist_ok=True)
    q.save(out_path, format="PNG", optimize=True)
    size_kb = round(out_path.stat().st_size / 1024, 1)

    lat_max, lon_min = num2deg(x0, y0, z)
    lat_min, lon_max = num2deg(x0 + span, y0 + span, z)
    src_label = "USGS Imagery (Public Domain)" if source == "USGS" else "Sentinel-2 Cloudless (CC BY 4.0)"

    return {
        "id": cid,
        "code": code,
        "name": name,
        "country": country,
        "type": "Street View",
        "path": rel,
        "sizeKB": size_kb,
        "width": size,
        "height": size,
        "zoom": z,
        "colors": 128,
        "metersPerPx": px_mpp,
        "source": src_label,
        "bbox": [round(lon_min, 4), round(lat_min, 4), round(lon_max, 4), round(lat_max, 4)],
        "center": [lat, lon],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--size", type=int, default=384)
    args = ap.parse_args()

    cache_dir = Path(args.cache)
    out_dir = Path(args.out)
    results = []
    for i, entry in enumerate(CITIES, 1):
        meta = render_city(cache_dir, out_dir, entry, size=args.size)
        results.append(meta)
        print(f"  [{i:2d}/{len(CITIES)}] {meta['path']} ({meta['width']}x{meta['height']}, {meta['metersPerPx']} m/px, {meta['sizeKB']} KB)")

    man_path = out_dir / "data" / "street_manifest.json"
    man_path.parent.mkdir(parents=True, exist_ok=True)
    man_path.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    total_kb = sum(r["sizeKB"] for r in results)
    print(f"Done! Wrote {len(results)} street-view pixel maps ({round(total_kb/1024, 2)} MB total).")


if __name__ == "__main__":
    main()
