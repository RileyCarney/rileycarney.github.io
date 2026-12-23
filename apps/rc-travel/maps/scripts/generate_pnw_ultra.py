#!/usr/bin/env python3
"""
Generate ultra-detailed (~1.6–2.0 m/px, 768x768 px, 192-color palette) pixel maps
for major Washington State cities and Vancouver, BC using public-domain / open imagery:

  - Washington State: USGS The National Map (USGSImageryOnly, z=16, Public Domain)
    https://basemap.nationalmap.gov/
  - Vancouver, BC: Province of British Columbia Imagery WMS
    (Open Government Licence — British Columbia, 50cm & 20cm orthophoto mosaics)
    https://openmaps.gov.bc.ca/imagex/ecw_wms.dll

Usage:
  /opt/anaconda3/bin/python3 apps/rc-travel/maps/scripts/generate_pnw_ultra.py \
      --cache /path/to/geo_cache \
      --out apps/rc-travel/maps
"""

import argparse
import concurrent.futures
import json
import math
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, ImageEnhance

USGS_URL = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"
BC_WMS_URL = "https://openmaps.gov.bc.ca/imagex/ecw_wms.dll"

# (id, name, country, code, lat, lon, source, extra)
# For USGS: extra = zoom (16), fetches 3x3 tiles (768x768 NATIVE px, ZERO downsampling!)
# For BC:   extra = (layer_name, half_span_km)
PNW_TARGETS = [
    # --- Washington State (USGS Public Domain z=16, ~1.6 m/px native!) ---
    ("wa-seattle-downtown", "Seattle — Downtown & Waterfront", "US", "WA", 47.6062, -122.3321, "USGS", 16),
    ("wa-seattle-center", "Seattle — Space Needle & Seattle Center", "US", "WA", 47.6205, -122.3493, "USGS", 16),
    ("wa-seattle-capitolhill", "Seattle — Capitol Hill & Lake Union", "US", "WA", 47.6253, -122.3222, "USGS", 16),
    ("wa-seattle-stadiums", "Seattle — Stadiums & Pioneer Square", "US", "WA", 47.5952, -122.3316, "USGS", 16),
    ("wa-bellevue-dt", "Bellevue — Downtown", "US", "WA", 47.6148, -122.1930, "USGS", 16),
    ("wa-tacoma-dt", "Tacoma — Downtown & Foss Waterway", "US", "WA", 47.2529, -122.4443, "USGS", 16),
    ("wa-spokane-dt", "Spokane — Downtown & Riverfront Park", "US", "WA", 47.6615, -117.4208, "USGS", 16),
    ("wa-bellingham-dt", "Bellingham — Downtown & Waterfront", "US", "WA", 48.7519, -122.4787, "USGS", 16),
    ("wa-olympia-capitol", "Olympia — Downtown & Capitol Campus", "US", "WA", 47.0379, -122.9007, "USGS", 16),
    ("wa-everett-marina", "Everett — Downtown & Marina", "US", "WA", 47.9790, -122.2021, "USGS", 16),
    ("wa-redmond-dt", "Redmond — Downtown & Sammamish River", "US", "WA", 47.6740, -122.1215, "USGS", 16),
    ("wa-vancouver-dt", "Vancouver, WA — Downtown & Waterfront", "US", "WA", 45.6272, -122.6716, "USGS", 16),
    ("wa-yakima-dt", "Yakima — Downtown", "US", "WA", 46.6021, -120.5059, "USGS", 16),
    ("wa-tricities-kennewick", "Tri-Cities — Kennewick & Columbia River", "US", "WA", 46.2112, -119.1372, "USGS", 16),

    # --- Vancouver, British Columbia (Province of BC Open Data WMS, ~1.8 m/px!) ---
    ("bc-vancouver-downtown", "Vancouver, BC — Downtown & Coal Harbour", "CA", "CA-BC", 49.2860, -123.1200, "BC", ("regional_mosaics_bc_lowermainland_xc500mm_bcalb_1999", 0.72)),
    ("bc-vancouver-stanley", "Vancouver, BC — Stanley Park & Lions Gate", "CA", "CA-BC", 49.3043, -123.1443, "BC", ("regional_mosaics_bc_lowermainland_xc500mm_bcalb_1999", 0.85)),
    ("bc-vancouver-falsecreek", "Vancouver, BC — Kitsilano & Granville Island", "CA", "CA-BC", 49.2713, -123.1360, "BC", ("regional_mosaics_bc_lowermainland_xc500mm_bcalb_1999", 0.75)),
    ("bc-vancouver-ubc", "Vancouver, BC — UBC & Point Grey", "CA", "CA-BC", 49.2606, -123.2460, "BC", ("regional_mosaics_bc_lowermainland_xc500mm_bcalb_1999", 0.85)),
    ("bc-vancouver-yvr", "Vancouver, BC — YVR Airport & Richmond", "CA", "CA-BC", 49.1947, -123.1792, "BC", ("regional_mosaics_bc_lowermainland_xc500mm_bcalb_1999", 1.1)),
    ("bc-burnaby-metrotown", "Burnaby — Metrotown (2009 20cm Ortho)", "CA", "CA-BC", 49.2276, -122.9990, "BC", ("regional_mosaics_bc_gvrd_east_xc200mm_utm10_2009", 0.65)),
]


def deg2num(lat_deg: float, lon_deg: float, zoom: int):
    lat_rad = math.radians(lat_deg)
    n = 1 << zoom
    x = int((lon_deg + 180.0) / 360.0 * n)
    y = int((1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n)
    return x, y


def num2deg(xtile: float, ytile: float, zoom: int):
    n = 1 << zoom
    lon_deg = xtile / n * 360.0 - 180.0
    lat_rad = math.atan(math.sinh(math.pi * (1.0 - 2.0 * ytile / n)))
    return math.degrees(lat_rad), lon_deg


def download(url: str, dest: Path, retries: int = 3) -> Path:
    if dest.exists() and dest.stat().st_size > 1000:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "rc-travel-atlas/1.0"})
            with urllib.request.urlopen(req, timeout=25) as r:
                data = r.read(50 * 1024 * 1024 + 1)
            if len(data) > 50 * 1024 * 1024:
                raise RuntimeError(f"Response too large for {url}")
            if len(data) < 1000:
                raise RuntimeError(f"Small response ({len(data)}B)")
            tmp = dest.with_name(dest.name + ".tmp")
            tmp.write_bytes(data)
            tmp.replace(dest)
            return dest
        except Exception as e:
            last = e
            time.sleep(0.5 * (attempt + 1))
    raise RuntimeError(f"Failed {url}: {last}")


def render_usgs(cache_dir: Path, out_dir: Path, entry, size: int = 768, colors: int = 192):
    cid, name, country, code, lat, lon, _, z = entry
    cx, cy = deg2num(lat, lon, z)
    x0, y0 = cx - 1, cy - 1
    coords = [(x0 + dx, y0 + dy) for dy in range(3) for dx in range(3)]

    with concurrent.futures.ThreadPoolExecutor(max_workers=9) as ex:
        futs = {
            ex.submit(download, USGS_URL.format(z=z, y=y, x=x), cache_dir / "pnw_tiles" / "USGS" / f"z{z}" / f"{y}_{x}.jpg"): (x, y)
            for x, y in coords
        }
        paths = {futs[f]: f.result() for f in concurrent.futures.as_completed(futs)}

    mosaic = Image.new("RGB", (size, size), (12, 12, 16))
    for (x, y), p in paths.items():
        with Image.open(p) as im:
            mosaic.paste(im.convert("RGB"), ((x - x0) * 256, (y - y0) * 256))

    # Native pixel density (no downsampling!)
    mosaic = ImageEnhance.Color(mosaic).enhance(1.10)
    mosaic = ImageEnhance.Contrast(mosaic).enhance(1.06)
    q = mosaic.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)

    rel = f"pnw/{cid}.png"
    out_path = out_dir / rel
    out_path.parent.mkdir(parents=True, exist_ok=True)
    q.save(out_path, format="PNG", optimize=True)

    lat_max, lon_min = num2deg(x0, y0, z)
    lat_min, lon_max = num2deg(x0 + 3, y0 + 3, z)
    mpp = round(156543.03392 * math.cos(math.radians(lat)) / (2 ** z), 2)

    return {
        "id": cid,
        "code": code,
        "name": name,
        "country": country,
        "type": "PNW Ultra",
        "path": rel,
        "sizeKB": round(out_path.stat().st_size / 1024, 1),
        "width": size,
        "height": size,
        "zoom": z,
        "colors": colors,
        "metersPerPx": mpp,
        "source": "USGS Imagery z=16 (Public Domain)",
        "bbox": [round(lon_min, 5), round(lat_min, 5), round(lon_max, 5), round(lat_max, 5)],
        "center": [lat, lon],
    }


def render_bc(cache_dir: Path, out_dir: Path, entry, size: int = 768, colors: int = 192):
    cid, name, country, code, lat, lon, _, (layer, half_km) = entry
    dlat = half_km / 111.32
    dlon = half_km / (111.32 * math.cos(math.radians(lat)))
    lon_min, lon_max = lon - dlon, lon + dlon
    lat_min, lat_max = lat - dlat, lat + dlat

    params = urllib.parse.urlencode({
        "service": "WMS",
        "version": "1.1.1",
        "request": "GetMap",
        "layers": layer,
        "styles": "",
        "bbox": f"{lon_min:.6f},{lat_min:.6f},{lon_max:.6f},{lat_max:.6f}",
        "width": str(size),
        "height": str(size),
        "srs": "EPSG:4326",
        "format": "image/jpeg",
    })
    url = f"{BC_WMS_URL}?{params}"
    raw_path = download(url, cache_dir / "pnw_tiles" / "BC" / f"{cid}.jpg")

    with Image.open(raw_path) as im:
        img = im.convert("RGB")
    img = ImageEnhance.Color(img).enhance(1.12)
    img = ImageEnhance.Contrast(img).enhance(1.06)
    q = img.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)

    rel = f"pnw/{cid}.png"
    out_path = out_dir / rel
    out_path.parent.mkdir(parents=True, exist_ok=True)
    q.save(out_path, format="PNG", optimize=True)

    mpp = round((half_km * 2000.0) / size, 2)
    yr = "2009 20cm" if "2009" in layer else "1999 50cm"
    return {
        "id": cid,
        "code": code,
        "name": name,
        "country": country,
        "type": "PNW Ultra",
        "path": rel,
        "sizeKB": round(out_path.stat().st_size / 1024, 1),
        "width": size,
        "height": size,
        "zoom": 16,
        "colors": colors,
        "metersPerPx": mpp,
        "source": f"DataBC WMS Ortho ({yr}, Open Gov Licence BC)",
        "bbox": [round(lon_min, 5), round(lat_min, 5), round(lon_max, 5), round(lat_max, 5)],
        "center": [lat, lon],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    cache_dir = Path(args.cache)
    out_dir = Path(args.out)
    results = []
    for i, entry in enumerate(PNW_TARGETS, 1):
        meta = render_usgs(cache_dir, out_dir, entry) if entry[6] == "USGS" else render_bc(cache_dir, out_dir, entry)
        results.append(meta)
        print(f"  [{i:2d}/{len(PNW_TARGETS)}] {meta['path']} ({meta['width']}x{meta['height']}, {meta['metersPerPx']} m/px, {meta['sizeKB']} KB)")

    man_path = out_dir / "data" / "pnw_manifest.json"
    man_path.parent.mkdir(parents=True, exist_ok=True)
    man_path.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    total_kb = sum(r["sizeKB"] for r in results)
    print(f"Done! Wrote {len(results)} PNW ultra-detail pixel maps ({round(total_kb/1024, 2)} MB total).")


if __name__ == "__main__":
    main()
