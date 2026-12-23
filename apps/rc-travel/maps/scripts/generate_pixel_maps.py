#!/usr/bin/env python3
"""
Generate pixel maps of Canada, the United States (50 states, DC, and territories),
and Mexico (31 states + Ciudad de México) from public-domain data:

  1. Satellite imagery: NASA GIBS BlueMarble_ShadedRelief_Bathymetry (EPSG:4326, 500m)
     https://gibs.earthdata.nasa.gov/ (Public Domain / NASA Earth Observatory)
  2. Boundaries & coastlines: Natural Earth 1:10m Admin-1 States & Provinces
     https://www.naturalearthdata.com/ (Public Domain)

Usage:
  /opt/anaconda3/bin/python3 apps/rc-travel/maps/scripts/generate_pixel_maps.py \
      --cache /path/to/geo_cache \
      --out apps/rc-travel/maps
"""

import argparse
import concurrent.futures
import json
import math
import re
import time
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance

GIBS_BASE = (
    "https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/"
    "BlueMarble_ShadedRelief_Bathymetry/default/2004-08-01/500m/{z}/{row}/{col}.jpeg"
)
NE_10M_URL = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/"
    "master/geojson/ne_10m_admin_1_states_provinces.geojson"
)

# Exact NASA GIBS EPSG4326_500m TileMatrix specs
TILE_PX = 512
Z_SPECS = {
    0: (2, 1),
    1: (3, 2),
    2: (5, 3),
    3: (10, 5),
    4: (20, 10),
    5: (40, 20),
    6: (80, 40),
    7: (160, 80),
}


def tile_deg(z: int) -> float:
    return 288.0 / (2 ** z)


def ensure_file(url: str, dest: Path, retries: int = 3) -> Path:
    if dest.exists() and dest.stat().st_size > 200:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "rc-travel-pixel-map-gen/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = resp.read(50 * 1024 * 1024 + 1)
            if len(data) > 50 * 1024 * 1024:
                raise RuntimeError(f"Response too large for {url}")
            if len(data) < 200:
                raise RuntimeError(f"Suspiciously small response ({len(data)} bytes) for {url}")
            tmp = dest.with_suffix(dest.suffix + ".tmp")
            tmp.write_bytes(data)
            tmp.replace(dest)
            return dest
        except Exception as e:
            last_err = e
            time.sleep(0.4 * (attempt + 1))
    raise RuntimeError(f"Failed to download {url}: {last_err}")


def fetch_tile(cache_dir: Path, z: int, row: int, col: int) -> Path:
    mw, mh = Z_SPECS[z]
    col = col % mw
    row = max(0, min(mh - 1, row))
    dest = cache_dir / "tiles" / f"z{z}" / f"{row}_{col}.jpg"
    url = GIBS_BASE.format(z=z, row=row, col=col)
    return ensure_file(url, dest)


def tiles_for_bbox(z: int, min_lon: float, min_lat: float, max_lon: float, max_lat: float):
    td = tile_deg(z)
    mw, mh = Z_SPECS[z]
    c0 = max(0, int(math.floor((min_lon + 180.0) / td)))
    c1 = min(mw - 1, int(math.floor((max_lon + 180.0) / td)))
    r0 = max(0, int(math.floor((90.0 - max_lat) / td)))
    r1 = min(mh - 1, int(math.floor((90.0 - min_lat) / td)))
    return [(r, c) for r in range(r0, r1 + 1) for c in range(c0, c1 + 1)]


def stitch_bbox(cache_dir: Path, z: int, min_lon: float, min_lat: float, max_lon: float, max_lat: float) -> Image.Image:
    """Download/load NASA GIBS tiles covering bbox and crop exactly to (min_lon, min_lat, max_lon, max_lat)."""
    td = tile_deg(z)
    deg_per_px = td / TILE_PX
    coords = tiles_for_bbox(z, min_lon, min_lat, max_lon, max_lat)

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(fetch_tile, cache_dir, z, r, c): (r, c) for r, c in coords}
        paths = {}
        for f in concurrent.futures.as_completed(futs):
            paths[futs[f]] = f.result()

    rs = [r for r, _ in coords]
    cs = [c for _, c in coords]
    r0, r1 = min(rs), max(rs)
    c0, c1 = min(cs), max(cs)

    mosaic = Image.new("RGB", ((c1 - c0 + 1) * TILE_PX, (r1 - r0 + 1) * TILE_PX), (10, 30, 62))
    for (r, c), p in paths.items():
        with Image.open(p) as im:
            mosaic.paste(im.convert("RGB"), ((c - c0) * TILE_PX, (r - r0) * TILE_PX))

    origin_lon = -180.0 + c0 * td
    origin_lat = 90.0 - r0 * td
    x0 = (min_lon - origin_lon) / deg_per_px
    x1 = (max_lon - origin_lon) / deg_per_px
    y0 = (origin_lat - max_lat) / deg_per_px
    y1 = (origin_lat - min_lat) / deg_per_px

    box = (
        max(0, int(round(x0))),
        max(0, int(round(y0))),
        min(mosaic.width, max(1, int(round(x1)))),
        min(mosaic.height, max(1, int(round(y1)))),
    )
    return mosaic.crop(box)


def iter_rings(geom):
    """Yield (outer_ring, [hole_rings]) from Polygon or MultiPolygon GeoJSON geometry."""
    gtype = geom["type"]
    coords = geom["coordinates"]
    if gtype == "Polygon":
        yield coords[0], coords[1:]
    elif gtype == "MultiPolygon":
        for poly in coords:
            yield poly[0], poly[1:]


def geom_bbox(geom):
    xs, ys = [], []
    for outer, _ in iter_rings(geom):
        for x, y in outer:
            xs.append(x)
            ys.append(y)
    return min(xs), min(ys), max(xs), max(ys)


def choose_best_bbox_for_antimeridian(geom):
    """
    Handle geometries that cross the antimeridian (e.g., Alaska Aleutian Islands).
    Returns (min_lon, min_lat, max_lon, max_lat, wrapped_mode).
    """
    b = geom_bbox(geom)
    if b[2] - b[0] <= 180.0:
        return b[0], b[1], b[2], b[3], False
    # Shift negative longitudes to [0, 360) and compute tighter bbox
    xs, ys = [], []
    for outer, _ in iter_rings(geom):
        for x, y in outer:
            xs.append(x + 360.0 if x < 0 else x)
            ys.append(y)
    return min(xs), min(ys), max(xs), max(ys), True


def rasterize_features_mask(geoms, width: int, height: int, min_lon: float, min_lat: float, max_lon: float, max_lat: float, wrap360: bool = False):
    """Return a boolean numpy mask (H, W) inside any polygon in geoms."""
    mask_im = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(mask_im)
    span_lon = max_lon - min_lon
    span_lat = max_lat - min_lat

    def to_px(pt):
        lon, lat = pt[0], pt[1]
        if wrap360 and lon < 0:
            lon += 360.0
        px = (lon - min_lon) / span_lon * width
        py = (max_lat - lat) / span_lat * height
        return (px, py)

    for geom in geoms:
        for outer, holes in iter_rings(geom):
            if len(outer) >= 3:
                draw.polygon([to_px(p) for p in outer], fill=255)
            for hole in holes:
                if len(hole) >= 3:
                    draw.polygon([to_px(p) for p in hole], fill=0)
    return np.array(mask_im) > 127


def compute_border(mask: np.ndarray) -> np.ndarray:
    """1-pixel inner outline of boolean mask (4-connected)."""
    padded = np.pad(mask, 1, mode="constant", constant_values=False)
    interior = (
        mask
        & padded[:-2, 1:-1]
        & padded[2:, 1:-1]
        & padded[1:-1, :-2]
        & padded[1:-1, 2:]
    )
    return mask & (~interior)


def compute_outer_border(mask: np.ndarray) -> np.ndarray:
    """1-pixel outer outline just outside mask."""
    padded = np.pad(mask, 1, mode="constant", constant_values=False)
    dilated = (
        padded[:-2, 1:-1]
        | padded[2:, 1:-1]
        | padded[1:-1, :-2]
        | padded[1:-1, 2:]
    )
    return dilated & (~mask)


def choose_zoom(span_lon: float, span_lat: float, target_px: int) -> int:
    """Pick the lowest NASA GIBS zoom level whose pixel density >= target output density."""
    max_span = max(span_lon, span_lat)
    # Approximate required degrees per pixel
    req_dpp = max_span / max(64, target_px)
    for z in range(2, 8):
        if tile_deg(z) / TILE_PX <= req_dpp * 1.15:
            return z
    return 7


def stitch_wrapped_bbox(cache_dir: Path, z: int, min_lon: float, min_lat: float, max_lon: float, max_lat: float, wrap360: bool) -> Image.Image:
    if not wrap360:
        return stitch_bbox(cache_dir, z, min_lon, min_lat, max_lon, max_lat)
    # Split at 180°: [min_lon, 180] and [-180, max_lon - 360]
    left = stitch_bbox(cache_dir, z, min_lon, min_lat, 180.0, max_lat)
    right = stitch_bbox(cache_dir, z, -180.0, min_lat, max_lon - 360.0, max_lat)
    out = Image.new("RGB", (left.width + right.width, max(left.height, right.height)), (10, 30, 62))
    out.paste(left, (0, 0))
    out.paste(right, (left.width, 0))
    return out


def render_pixel_map(
    cache_dir: Path,
    geoms,
    min_lon: float,
    min_lat: float,
    max_lon: float,
    max_lat: float,
    max_dim: int = 192,
    pad_frac: float = 0.08,
    palette_colors: int = 64,
    wrap360: bool = False,
    border_rgb=(248, 250, 252),
    outline_rgb=(12, 12, 16),
    dim_outside: float = 0.34,
    extra_border_geoms=None,
):
    span_lon = max(0.05, max_lon - min_lon)
    span_lat = max(0.05, max_lat - min_lat)
    plon = span_lon * pad_frac
    plat = span_lat * pad_frac
    b_min_lon = min_lon - plon
    b_max_lon = max_lon + plon
    b_min_lat = max(-85.0, min_lat - plat)
    b_max_lat = min(85.0, max_lat + plat)

    if not wrap360:
        b_min_lon = max(-180.0, b_min_lon)
        b_max_lon = min(180.0, b_max_lon)

    # Preserve approximate true aspect ratio using cos(mid_lat)
    mid_lat = (b_min_lat + b_max_lat) / 2.0
    cos_lat = max(0.28, math.cos(math.radians(mid_lat)))
    eff_w = (b_max_lon - b_min_lon) * cos_lat
    eff_h = b_max_lat - b_min_lat
    if eff_w >= eff_h:
        out_w = max_dim
        out_h = max(48, int(round(max_dim * eff_h / eff_w)))
    else:
        out_h = max_dim
        out_w = max(48, int(round(max_dim * eff_w / eff_h)))

    z = choose_zoom(b_max_lon - b_min_lon, b_max_lat - b_min_lat, max_dim)
    sat = stitch_wrapped_bbox(cache_dir, z, b_min_lon, b_min_lat, b_max_lon, b_max_lat, wrap360)

    # Downsample with BOX/LANCZOS to pixel-grid resolution, boost slight crisp contrast
    sat_px = sat.resize((out_w, out_h), Image.Resampling.LANCZOS)
    sat_px = ImageEnhance.Color(sat_px).enhance(1.18)
    sat_px = ImageEnhance.Contrast(sat_px).enhance(1.10)

    arr = np.array(sat_px, dtype=np.float32)

    if geoms is not None:
        mask = rasterize_features_mask(geoms, out_w, out_h, b_min_lon, b_min_lat, b_max_lon, b_max_lat, wrap360)
        # Slightly darken & desaturate outside region so the target piece of earth pops
        luma = (0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2])[..., None]
        outside = (luma * 0.48 + arr * 0.52) * dim_outside + np.array([6.0, 9.0, 16.0]) * (1.0 - dim_outside)
        arr = np.where(mask[..., None], arr, outside)

        # Draw subtle dark halo outside border + crisp bright 1px border inside
        if extra_border_geoms:
            for eg in extra_border_geoms:
                em = rasterize_features_mask([eg], out_w, out_h, b_min_lon, b_min_lat, b_max_lon, b_max_lat, wrap360)
                eb = compute_border(em)
                arr[eb] = arr[eb] * 0.45 + np.array([210.0, 220.0, 235.0]) * 0.55

        outer_b = compute_outer_border(mask)
        inner_b = compute_border(mask)
        arr[outer_b] = np.array(outline_rgb, dtype=np.float32)
        arr[inner_b] = np.array(border_rgb, dtype=np.float32)

    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    # Quantize to a clean pixel-art palette with no dithering for crisp flat pixel clusters
    q = img.quantize(colors=palette_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    return q, {
        "width": out_w,
        "height": out_h,
        "zoom": z,
        "bbox": [round(b_min_lon, 4), round(b_min_lat, 4), round(b_max_lon, 4), round(b_max_lat, 4)],
        "colors": palette_colors,
        "wrap360": wrap360,
    }


def safe_slug(s: str) -> str:
    return re.sub(r"-+", "-", "".join(ch.lower() if ch.isalnum() else "-" for ch in s)).strip("-")


def collect_regions(ne_path: Path):
    """Collect Canada (13), United States (50 states + DC + PR + VI + GU + AS + MP), Mexico (31 states + CDMX)."""
    with open(ne_path, encoding="utf-8") as f:
        data = json.load(f)
    ca, us, mx = [], [], []
    vi_geoms, as_geoms, mp_geoms = [], [], []

    for f in data["features"]:
        p = f["properties"]
        iso = p.get("iso_a2") or ""
        name = p.get("name") or ""
        iso2 = p.get("iso_3166_2") or ""
        if not name and iso2.endswith("~"):
            continue

        if iso == "CA":
            code = p.get("postal") or iso2.replace("CA-", "")
            ca.append({
                "id": f"ca-{safe_slug(code)}",
                "code": f"CA-{code}",
                "country": "CA",
                "name": name,
                "type": p.get("type_en") or "Province",
                "geoms": [f["geometry"]],
            })
        elif iso == "US":
            code = p.get("postal") or iso2.replace("US-", "")
            us.append({
                "id": f"us-{safe_slug(code)}",
                "code": code,
                "country": "US",
                "name": name,
                "type": p.get("type_en") or "State",
                "geoms": [f["geometry"]],
            })
        elif iso == "PR":
            us.append({
                "id": "us-pr",
                "code": "PR",
                "country": "US",
                "name": "Puerto Rico",
                "type": "Territory",
                "geoms": [f["geometry"]],
            })
        elif iso == "GU":
            us.append({
                "id": "us-gu",
                "code": "GU",
                "country": "US",
                "name": "Guam",
                "type": "Territory",
                "geoms": [f["geometry"]],
            })
        elif iso == "VI":
            vi_geoms.append(f["geometry"])
        elif iso == "AS":
            as_geoms.append(f["geometry"])
        elif iso == "MP":
            mp_geoms.append(f["geometry"])
        elif iso == "MX":
            code = iso2.replace("MX-", "") if iso2 else (p.get("postal") or safe_slug(name).upper())
            display_name = "Ciudad de México (CDMX)" if code == "DIF" else name
            mx_code = "MX-CDMX" if code == "DIF" else f"MX-{code}"
            mx.append({
                "id": f"mx-{'cdmx' if code == 'DIF' else safe_slug(code)}",
                "code": mx_code,
                "country": "MX",
                "name": display_name,
                "type": "Federal District" if code == "DIF" else (p.get("type_en") or "State"),
                "geoms": [f["geometry"]],
            })

    if vi_geoms:
        us.append({
            "id": "us-vi",
            "code": "VI",
            "country": "US",
            "name": "US Virgin Islands",
            "type": "Territory",
            "geoms": vi_geoms,
        })
    if as_geoms:
        us.append({
            "id": "us-as",
            "code": "AS",
            "country": "US",
            "name": "American Samoa",
            "type": "Territory",
            "geoms": as_geoms,
        })
    if mp_geoms:
        us.append({
            "id": "us-mp",
            "code": "MP",
            "country": "US",
            "name": "Northern Mariana Islands",
            "type": "Territory",
            "geoms": mp_geoms,
        })

    ca.sort(key=lambda r: r["name"])
    us.sort(key=lambda r: r["name"])
    mx.sort(key=lambda r: r["name"])
    return ca, us, mx


def main():
    parser = argparse.ArgumentParser(description="Generate public-domain pixel maps for CA, US, and MX.")
    parser.add_argument("--cache", required=True, help="Scratch directory for cached tiles and GeoJSON.")
    parser.add_argument("--out", required=True, help="Output directory (e.g., apps/rc-travel/maps).")
    parser.add_argument("--size", type=int, default=192, help="Max pixel dimension for state/province maps.")
    parser.add_argument("--overview-size", type=int, default=420, help="Max pixel dimension for overview maps.")
    args = parser.parse_args()

    cache_dir = Path(args.cache)
    out_dir = Path(args.out)
    for sub in ("overview", "ca", "us", "mx", "data"):
        (out_dir / sub).mkdir(parents=True, exist_ok=True)

    ne_path = ensure_file(NE_10M_URL, cache_dir / "ne_10m_admin_1_states_provinces.geojson")
    print(f"Loaded Natural Earth 10m vector data: {ne_path}")

    ca, us, mx = collect_regions(ne_path)
    print(f"Found {len(ca)} CA regions, {len(us)} US regions, {len(mx)} MX regions (total {len(ca)+len(us)+len(mx)})")

    manifest = {
        "title": "North America Pixel Maps (Canada, United States & Mexico)",
        "sources": [
            {
                "name": "NASA GIBS Blue Marble: Shaded Relief & Bathymetry (500m, EPSG:4326)",
                "license": "Public Domain (NASA Earth Observatory)",
                "url": "https://gibs.earthdata.nasa.gov/",
            },
            {
                "name": "Natural Earth 1:10m Admin 1 – States, Provinces",
                "license": "Public Domain",
                "url": "https://www.naturalearthdata.com/",
            },
        ],
        "overviews": [],
        "regions": [],
    }

    # --- 1. Overviews ---
    all_ca_geoms = [g for r in ca for g in r["geoms"]]
    all_us_conus_geoms = [g for r in us if r["code"] not in ("AK", "HI", "PR", "VI", "GU", "AS", "MP") for g in r["geoms"]]
    all_mx_geoms = [g for r in mx for g in r["geoms"]]
    all_na_geoms = all_ca_geoms + all_us_conus_geoms + all_mx_geoms + [g for r in us if r["code"] == "AK" for g in r["geoms"]]

    overviews = [
        ("north-america", "North America (CA · US · MX)", "ALL", all_na_geoms, (-172.0, 14.0, -52.0, 74.0), False, args.overview_size, 0.02, all_na_geoms),
        ("canada", "Canada (10 Provinces & 3 Territories)", "CA", all_ca_geoms, (-141.5, 41.5, -52.5, 83.2), False, args.overview_size, 0.03, all_ca_geoms),
        ("united-states-conus", "United States (Contiguous 48 + DC)", "US", all_us_conus_geoms, (-125.5, 24.2, -66.5, 49.6), False, args.overview_size, 0.03, all_us_conus_geoms),
        ("mexico", "Mexico (31 States + CDMX)", "MX", all_mx_geoms, (-118.6, 14.3, -86.5, 32.8), False, args.overview_size, 0.04, all_mx_geoms),
    ]

    for oid, name, cty, geoms, bbox, wrap360, sz, pad, border_geoms in overviews:
        print(f"Rendering overview: {oid} ...")
        img, meta = render_pixel_map(
            cache_dir, geoms, bbox[0], bbox[1], bbox[2], bbox[3],
            max_dim=sz, pad_frac=pad, palette_colors=72, wrap360=wrap360,
            dim_outside=0.45, extra_border_geoms=border_geoms,
        )
        rel = f"overview/{oid}.png"
        img.save(out_dir / rel, format="PNG", optimize=True)
        size_kb = round((out_dir / rel).stat().st_size / 1024, 1)
        manifest["overviews"].append({
            "id": oid,
            "name": name,
            "country": cty,
            "path": rel,
            "sizeKB": size_kb,
            **meta,
        })
        print(f"  -> {rel} ({meta['width']}x{meta['height']}, z={meta['zoom']}, {size_kb} KB)")

    # --- 2. Global Equirectangular Pixel Earth texture (for rc-travel globe) ---
    print("Rendering global Blue Marble equirectangular pixel texture (1024x512)...")
    glob = stitch_bbox(cache_dir, 3, -180.0, -90.0, 180.0, 90.0)
    glob_sm = glob.resize((1024, 512), Image.Resampling.LANCZOS)
    glob_sm = ImageEnhance.Color(glob_sm).enhance(1.15)
    glob_sm = ImageEnhance.Contrast(glob_sm).enhance(1.08)
    glob_q = glob_sm.quantize(colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    glob_rel = "overview/earth-equirectangular.png"
    glob_q.save(out_dir / glob_rel, format="PNG", optimize=True)
    print(f"  -> {glob_rel} (1024x512, {round((out_dir / glob_rel).stat().st_size / 1024, 1)} KB)")

    # --- 3. Every individual region ---
    all_regions = ca + us + mx
    for i, r in enumerate(all_regions, 1):
        # Compute combined bbox across all polygons in region
        wrap360 = False
        if r["code"] == "AK":
            wrap360 = True
            b = choose_best_bbox_for_antimeridian(r["geoms"][0])[:4]
        else:
            bbs = [geom_bbox(g) for g in r["geoms"]]
            b = (min(x[0] for x in bbs), min(x[1] for x in bbs), max(x[2] for x in bbs), max(x[3] for x in bbs))

        # Slight minimum padding for tiny jurisdictions (DC, VI, GU, CDMX)
        pad = 0.22 if max(b[2] - b[0], b[3] - b[1]) < 0.8 else (0.14 if max(b[2] - b[0], b[3] - b[1]) < 2.5 else 0.09)
        img, meta = render_pixel_map(
            cache_dir, r["geoms"], b[0], b[1], b[2], b[3],
            max_dim=args.size, pad_frac=pad, palette_colors=64, wrap360=wrap360,
        )
        folder = safe_slug(r["country"])
        rel = f"{folder}/{safe_slug(r['id'])}.png"
        dest_png = (out_dir / rel).resolve()
        if not dest_png.is_relative_to(out_dir.resolve()):
            raise RuntimeError(f"Refusing to write outside out_dir: {dest_png}")
        img.save(dest_png, format="PNG", optimize=True)
        size_kb = round(dest_png.stat().st_size / 1024, 1)
        manifest["regions"].append({
            "id": r["id"],
            "code": r["code"],
            "name": r["name"],
            "country": r["country"],
            "type": r["type"],
            "path": rel,
            "sizeKB": size_kb,
            **meta,
        })
        if i % 10 == 0 or i == len(all_regions):
            print(f"  [{i}/{len(all_regions)}] {rel} ({meta['width']}x{meta['height']}, z={meta['zoom']}, {size_kb} KB)")

    manifest_path = out_dir / "data" / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    total_kb = sum(x["sizeKB"] for x in manifest["overviews"]) + sum(x["sizeKB"] for x in manifest["regions"])
    print(f"Done! Wrote {len(manifest['overviews'])} overviews + {len(manifest['regions'])} region maps ({round(total_kb/1024, 2)} MB total).")
    print(f"Manifest: {manifest_path}")


if __name__ == "__main__":
    main()
