#!/usr/bin/env python3
"""
Lightweight Computer-Vision Satellite-to-Pixel Road Extractor.

Translates high-resolution RGB orthophotos (Province of BC DataBC 50cm/px WMS,
Open Government Licence – BC) into ultra-compact 5-color semantic pixel maps
that clearly highlight streets, avenues, bridges, parks, water, and urban blocks
at a fraction of the file size of raw satellite PNGs.

Vision pipeline (NumPy, no GPU/heavy ML runtime required):
  1. Spectral feature extraction: luminance, saturation, Excess Green (ExG),
     blue-water affinity, and local gradient variance.
  2. Multi-scale directional line/ridge filter (0°, 45°, 90°, 135° kernels) to
     detect elongated, neutral-colored road corridors vs compact buildings.
  3. Pixel-wise classification into 5 palette classes:
       0 = Deep Water    (#0d2238)
       1 = Parks / Green (#214e2e)
       2 = Urban Blocks  (#3f3f46)
       3 = Minor Streets (#94a3b8)
       4 = Major Roads   (#f1f5f9)
  4. Morphological denoising (3x3 smoothing) so PNGs stay crisp & ultra-small.

Usage:
  /opt/anaconda3/bin/python3 apps/rc-travel/maps/scripts/vision_road_pixelizer.py \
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

import numpy as np
from PIL import Image

BC_WMS_URL = "https://openmaps.gov.bc.ca/imagex/ecw_wms.dll"
LAYER = "regional_mosaics_bc_lowermainland_xc500mm_bcalb_1999"

# 5-color semantic palette (flat RGBA-free RGB indexed PNG for tiny file sizes)
PALETTE = [
    (13, 34, 56),     # 0: Water
    (33, 78, 46),     # 1: Parks / Forest / Green
    (63, 63, 70),     # 2: Urban blocks / buildings
    (148, 163, 184),  # 3: Minor streets
    (241, 245, 249),  # 4: Major roads / avenues / bridges
]

# (id, name, lat, lon, half_km)
LOCATIONS = [
    ("van-road-downtown", "Downtown & West End", 49.2845, -123.1235, 1.35),
    ("van-road-stanley", "Stanley Park & Lions Gate", 49.3025, -123.1445, 1.55),
    ("van-road-gastown", "Gastown, Chinatown & Strathcona", 49.2815, -123.0965, 1.35),
    ("van-road-yaletown", "Yaletown & False Creek", 49.2725, -123.1165, 1.35),
    ("van-road-kits", "Kitsilano & Granville Island", 49.2695, -123.1530, 1.55),
    ("van-road-ubc", "UBC & Point Grey", 49.2630, -123.2410, 1.75),
    ("van-road-mtpleasant", "Mount Pleasant & Commercial Dr", 49.2650, -123.0840, 1.75),
    ("van-road-qe-oakridge", "Queen Elizabeth Park & Oakridge", 49.2365, -123.1165, 1.75),
    ("van-road-kerrisdale", "Kerrisdale & Shaughnessy", 49.2425, -123.1585, 1.75),
    ("van-road-eastvan", "Hastings-Sunrise & PNE", 49.2815, -123.0430, 1.75),
    ("van-road-marpole", "South Vancouver & Marpole", 49.2125, -123.1335, 1.85),
    ("van-road-yvr", "YVR Airport & Richmond", 49.1945, -123.1790, 2.25),
]


def download(url: str, dest: Path, retries: int = 3) -> Path:
    if dest.exists() and dest.stat().st_size > 1000:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "rc-travel-vision/1.0"})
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


def box_mean(arr: np.ndarray, k: int) -> np.ndarray:
    """Fast separable box blur using cumulative sums (zero scipy dependency)."""
    assert k % 2 == 1, f"box_mean kernel size must be odd, got {k}"
    p = k // 2
    padded = np.pad(arr, ((p, p), (p, p)), mode="edge")
    cs = np.cumsum(padded, axis=0)
    v = (cs[k - 1:, :] - np.vstack([np.zeros((1, padded.shape[1])), cs[:-(k), :]])) / k
    # Correct horizontal pass
    cs2 = np.cumsum(v, axis=1)
    h = (cs2[:, k - 1:] - np.hstack([np.zeros((v.shape[0], 1)), cs2[:, :-(k)]])) / k
    return h


def line_mean(arr: np.ndarray, length: int, dx: int, dy: int) -> np.ndarray:
    """Average along an oriented line segment of given length (step dx, dy)."""
    h, w = arr.shape
    half = length // 2
    padded = np.pad(arr, half, mode="edge")
    acc = np.zeros((h, w), dtype=np.float32)
    for s in range(-half, half + 1):
        y0 = half + s * dy
        x0 = half + s * dx
        acc += padded[y0:y0 + h, x0:x0 + w]
    return acc / float(length)


def majority_3x3(cls: np.ndarray, target_val: int, min_neighbors: int) -> np.ndarray:
    """Keep pixels of target_val only if they have enough matching 3x3 neighbors."""
    m = (cls == target_val).astype(np.uint8)
    p = np.pad(m, 1, mode="edge")
    cnt = (
        p[:-2, :-2] + p[:-2, 1:-1] + p[:-2, 2:]
        + p[1:-1, :-2] + p[1:-1, 1:-1] + p[1:-1, 2:]
        + p[2:, :-2] + p[2:, 1:-1] + p[2:, 2:]
    )
    return m & (cnt >= min_neighbors)


def classify_vision(rgb_img: Image.Image, line_len: int = 11) -> Image.Image:
    """
    Classify an RGB satellite orthophoto into a crisp 5-color semantic pixel map
    highlighting water, parks/trees, urban blocks, minor streets, and major roads.
    """
    arr = np.asarray(rgb_img.convert("RGB"), dtype=np.float32)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]

    # Spectral features
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / (mx + 1e-3)
    exg = 2.0 * g - r - b  # Excess Green index

    # Local texture (fast 5x5 variance proxy)
    lm_s = box_mean(luma, 5)
    lvar = box_mean((luma - lm_s) ** 2, 5)

    # 1. Water: strictly blue-dominant low-texture water (avoid dark tree shadows!)
    is_water = (
        ((b > r + 10) & (b > g + 1) & (luma < 115) & (lvar < 140))
        | ((b > r + 22) & (b > g - 4))
        | ((luma < 40) & (b > r + 4) & (lvar < 40))
    )

    # 2. Parks / Forest / Vegetation: green dominance + dark forest canopy under trees
    is_green = (~is_water) & (
        ((exg > 12) & (g >= r) & (luma < 165))
        | ((g > r + 6) & (g > b + 3) & (luma < 135))
        | ((luma < 52) & (g >= r - 2) & (lvar > 25))
    )

    # 3. Roadness score: neutral-to-warm asphalt/concrete corridors
    neutral = np.clip(1.0 - sat / 0.34, 0.0, 1.0)
    road_luma = np.clip((luma - 58.0) / 72.0, 0.0, 1.0)
    cand = neutral * road_luma * (~is_water) * (~is_green)

    # Multi-scale directional line response (detects straight streets at 0°, 90°, ±45°)
    ll = max(5, line_len)
    ld = max(5, line_len - 2)
    r_h = line_mean(cand, ll, 1, 0)
    r_v = line_mean(cand, ll, 0, 1)
    r_d1 = line_mean(cand, ld, 1, 1)
    r_d2 = line_mean(cand, ld, 1, -1)
    line_resp = np.maximum(np.maximum(r_h, r_v), np.maximum(r_d1, r_d2))

    # Local contrast (streets read brighter than adjacent shadowed blocks/trees)
    bg_luma = box_mean(luma, 15)
    lin_score = line_resp * 0.80 + np.clip((luma - bg_luma) / 48.0, 0.0, 1.0) * neutral * 0.35

    # Build indexed class map (default = 2: Urban blocks)
    cls = np.full(luma.shape, 2, dtype=np.uint8)
    cls[is_green] = 1
    cls[is_water] = 0

    minor = (~is_water) & (~is_green) & (lin_score > 0.29) & (luma > 76)
    major = (~is_water) & (~is_green) & (lin_score > 0.45) & (luma > 100)
    cls[minor] = 3
    cls[major] = 4

    # Denoise isolated pixels for ultra-crisp look & maximum PNG compression
    water_clean = majority_3x3(cls, 0, 6)
    green_clean = majority_3x3(cls, 1, 4)
    minor_keep = majority_3x3(cls, 3, 2)
    major_keep = majority_3x3(cls, 4, 2)

    out = np.full(luma.shape, 2, dtype=np.uint8)
    out[green_clean == 1] = 1
    out[water_clean == 1] = 0
    out[(minor_keep == 1) & (out != 0)] = 3
    out[(major_keep == 1) & (out != 0)] = 4

    # Save as true 5-color indexed PNG (tiny!)
    pal_flat = []
    for rgb in PALETTE:
        pal_flat.extend(rgb)
    pal_flat.extend([0] * (768 - len(pal_flat)))

    im_p = Image.fromarray(out, mode="P")
    im_p.putpalette(pal_flat)
    return im_p


def process_location(cache_dir: Path, out_dir: Path, entry, size: int = 512):
    cid, name, lat, lon, half_km = entry
    dlat = half_km / 111.32
    dlon = half_km / (111.32 * math.cos(math.radians(lat)))
    x0, x1 = lon - dlon, lon + dlon
    y0, y1 = lat - dlat, lat + dlat

    params = urllib.parse.urlencode({
        "service": "WMS",
        "version": "1.1.1",
        "request": "GetMap",
        "layers": LAYER,
        "styles": "",
        "bbox": f"{x0:.6f},{y0:.6f},{x1:.6f},{y1:.6f}",
        "width": str(size),
        "height": str(size),
        "srs": "EPSG:4326",
        "format": "image/jpeg",
    })
    raw_path = download(f"{BC_WMS_URL}?{params}", cache_dir / "van_roads_raw" / f"{cid}.jpg")
    raw_kb = round(raw_path.stat().st_size / 1024, 1)

    with Image.open(raw_path) as im:
        road_im = classify_vision(im)

    rel = f"vancouver-roads/{cid}.png"
    out_path = out_dir / rel
    out_path.parent.mkdir(parents=True, exist_ok=True)
    road_im.save(out_path, format="PNG", optimize=True)
    size_kb = round(out_path.stat().st_size / 1024, 1)

    mpp = round((half_km * 2000.0) / size, 2)
    return {
        "id": cid,
        "code": "CA-BC",
        "name": f"{name} (Vision Roads)",
        "country": "CA",
        "type": "Vision Roads",
        "path": rel,
        "sizeKB": size_kb,
        "rawSatKB": raw_kb,
        "width": size,
        "height": size,
        "zoom": 16,
        "colors": len(PALETTE),
        "metersPerPx": mpp,
        "source": "Vision Road Model on DataBC 50cm Ortho (Open Gov BC)",
        "bbox": [round(x0, 5), round(y0, 5), round(x1, 5), round(y1, 5)],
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
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(process_location, cache_dir, out_dir, entry, 512) for entry in LOCATIONS]
        for i, f in enumerate(concurrent.futures.as_completed(futs), 1):
            meta = f.result()
            results.append(meta)
            print(f"  [{i:2d}/{len(LOCATIONS)}] {meta['path']} ({meta['metersPerPx']} m/px, {meta['sizeKB']} KB vs {meta['rawSatKB']} KB raw)")

    # Keep consistent display order
    order = {e[0]: idx for idx, e in enumerate(LOCATIONS)}
    results.sort(key=lambda r: order[r["id"]])

    # Also run vision model over the full Vancouver overview composite!
    full_sat = out_dir / "overview" / "vancouver-full.png"
    if full_sat.exists():
        with Image.open(full_sat) as im:
            full_road = classify_vision(im, line_len=7)
        ov_path = out_dir / "overview" / "vancouver-full-roads.png"
        full_road.save(ov_path, format="PNG", optimize=True)
        print(f"  -> overview/vancouver-full-roads.png ({round(ov_path.stat().st_size/1024, 1)} KB vs {round(full_sat.stat().st_size/1024, 1)} KB sat)")

    man_path = out_dir / "data" / "vancouver_roads_manifest.json"
    man_path.parent.mkdir(parents=True, exist_ok=True)
    man_path.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")

    tot_kb = sum(r["sizeKB"] for r in results)
    tot_raw = sum(r["rawSatKB"] for r in results)
    print(f"Done! {len(results)} vision road maps: {round(tot_kb, 1)} KB total ({round(tot_kb/tot_raw*100, 1)}% of raw JPEG, ~20x smaller than raw PNG).")


if __name__ == "__main__":
    main()
