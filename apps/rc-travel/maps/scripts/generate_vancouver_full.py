#!/usr/bin/env python3
"""
Download a seamless, gap-free mosaic covering 100% of the City of Vancouver, BC
(plus Stanley Park, UBC, Burrard Inlet shoreline, Burnaby edge, and Richmond/YVR edge)
from the Province of British Columbia Imagery WMS (Open Government Licence – BC).

Output:
  apps/rc-travel/maps/vancouver/van-r{row}-c{col}.png  (6x4 = 24 seamless tiles, 512x512 px each)
  apps/rc-travel/maps/data/vancouver_manifest.json

Usage:
  /opt/anaconda3/bin/python3 apps/rc-travel/maps/scripts/generate_vancouver_full.py \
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

BC_WMS_URL = "https://openmaps.gov.bc.ca/imagex/ecw_wms.dll"
LAYER = "regional_mosaics_bc_lowermainland_xc500mm_bcalb_1999"

# Full City of Vancouver + Stanley Park + UBC + Burnaby/Richmond edges + Burrard Inlet
LON_MIN, LON_MAX = -123.275, -123.005
LAT_MIN, LAT_MAX = 49.185, 49.335
COLS = 6
ROWS = 4
TILE_PX = 512
COLORS = 192


def download(url: str, dest: Path, retries: int = 3) -> Path:
    if dest.exists() and dest.stat().st_size > 1000:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "rc-travel-atlas/1.0"})
            with urllib.request.urlopen(req, timeout=30) as r:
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


def fetch_and_save(cache_dir: Path, out_dir: Path, r: int, c: int):
    dlon = (LON_MAX - LON_MIN) / COLS
    dlat = (LAT_MAX - LAT_MIN) / ROWS
    x0 = LON_MIN + c * dlon
    x1 = LON_MIN + (c + 1) * dlon
    # Row 0 = northmost
    y1 = LAT_MAX - r * dlat
    y0 = LAT_MAX - (r + 1) * dlat

    params = urllib.parse.urlencode({
        "service": "WMS",
        "version": "1.1.1",
        "request": "GetMap",
        "layers": LAYER,
        "styles": "",
        "bbox": f"{x0:.6f},{y0:.6f},{x1:.6f},{y1:.6f}",
        "width": str(TILE_PX),
        "height": str(TILE_PX),
        "srs": "EPSG:4326",
        "format": "image/jpeg",
    })
    raw_path = download(f"{BC_WMS_URL}?{params}", cache_dir / "vancouver_full" / f"r{r}_c{c}.jpg")
    with Image.open(raw_path) as im:
        img = im.convert("RGB")
    img = ImageEnhance.Color(img).enhance(1.12)
    img = ImageEnhance.Contrast(img).enhance(1.06)
    q = img.quantize(colors=COLORS, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)

    tid = f"van-r{r}-c{c}"
    rel = f"vancouver/{tid}.png"
    out_path = out_dir / rel
    out_path.parent.mkdir(parents=True, exist_ok=True)
    q.save(out_path, format="PNG", optimize=True)

    mid_lat = (y0 + y1) / 2.0
    width_m = dlon * 111320.0 * math.cos(math.radians(mid_lat))
    mpp = round(width_m / TILE_PX, 2)

    return {
        "id": tid,
        "code": "CA-BC",
        "name": f"Vancouver, BC — Grid R{r+1}C{c+1}",
        "country": "CA",
        "type": "Vancouver Full",
        "path": rel,
        "sizeKB": round(out_path.stat().st_size / 1024, 1),
        "width": TILE_PX,
        "height": TILE_PX,
        "zoom": 15,
        "colors": COLORS,
        "metersPerPx": mpp,
        "source": "DataBC WMS Ortho (1999 50cm, Open Gov Licence BC)",
        "bbox": [round(x0, 5), round(y0, 5), round(x1, 5), round(y1, 5)],
        "row": r,
        "col": c,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    cache_dir = Path(args.cache)
    out_dir = Path(args.out)

    tasks = [(r, c) for r in range(ROWS) for c in range(COLS)]
    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(fetch_and_save, cache_dir, out_dir, r, c) for r, c in tasks]
        for i, f in enumerate(concurrent.futures.as_completed(futs), 1):
            meta = f.result()
            results.append(meta)
            print(f"  [{i:2d}/{len(tasks)}] {meta['path']} ({meta['metersPerPx']} m/px, {meta['sizeKB']} KB)")

    results.sort(key=lambda x: (x["row"], x["col"]))
    man_path = out_dir / "data" / "vancouver_manifest.json"
    man_path.parent.mkdir(parents=True, exist_ok=True)
    man_path.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")

    # Also stitch a single crisp overview composite of ALL of Vancouver (768x512)
    full = Image.new("RGB", (COLS * TILE_PX, ROWS * TILE_PX), (12, 12, 16))
    for item in results:
        with Image.open(out_dir / item["path"]) as im:
            full.paste(im.convert("RGB"), (item["col"] * TILE_PX, item["row"] * TILE_PX))
    ov = full.resize((768, 512), Image.Resampling.LANCZOS).quantize(colors=192, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    ov_path = out_dir / "overview" / "vancouver-full.png"
    ov_path.parent.mkdir(parents=True, exist_ok=True)
    ov.save(ov_path, format="PNG", optimize=True)

    total_kb = sum(r["sizeKB"] for r in results)
    print(f"Done! Wrote {len(results)} seamless Vancouver tiles ({round(total_kb/1024, 2)} MB) + overview/vancouver-full.png ({round(ov_path.stat().st_size/1024, 1)} KB).")


if __name__ == "__main__":
    main()
