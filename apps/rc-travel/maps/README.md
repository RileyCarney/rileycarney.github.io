# North America Pixel Map Atlas

Pixel maps of every province, territory, state, federal district, and major US territory across **Canada (13)**, the **United States (56)**, and **Mexico (32)** — **101 high-resolution regional maps (384 px)**, **4 overviews (768 px)**, **1 global texture (1024×512)**, and **31 street-level aerial pixel maps (384×384 px)**.

## Public-Domain & Open Data Sources

- **Regional & overview satellite imagery:** NASA GIBS `BlueMarble_ShadedRelief_Bathymetry` (500m resolution, EPSG:4326) — Public Domain (NASA Earth Observatory).
- **US street-view aerial imagery (15 cities, ~3–6 m/px):** USGS The National Map `USGSImageryOnly` (z=16) — Public Domain.
- **Washington State ultra-detail imagery (14 cities/districts, ~1.6 m/px native):** USGS The National Map `USGSImageryOnly` (z=16, 768×768 px, no downsampling) — Public Domain.
- **Vancouver, BC & Burnaby ultra-detail imagery (6 areas, ~1.7–2.9 m/px):** Province of British Columbia Imagery WMS (50cm & 20cm orthophoto mosaics) — Open Government Licence – British Columbia.
- **Canada & Mexico street-view satellite imagery (16 cities, ~12–18 m/px):** Copernicus Sentinel-2 Cloudless 2020 via EOX (z=14) — Open Data (CC BY 4.0).
- **Boundaries & coastlines:** Natural Earth 1:10m Admin 1 – States, Provinces — Public Domain.

## Layout

- `index.html` — Offline-friendly Pixel Atlas viewer (`#pnw`, `#street`, `#ca`, `#us`, `#mx`, `#overviews`), pixelated zoom (`Fit`, `1×`, `2×`, `3×`, `4×`, `6×`), search, and metadata.
- `overview/` — `north-america.png`, `canada.png`, `united-states-conus.png`, `mexico.png` (768 px max), and `earth-equirectangular.png` (1024×512).
- `ca/` — All 10 Canadian provinces and 3 territories (384 px max).
- `us/` — All 50 US states, District of Columbia, and territories `PR`, `VI`, `GU`, `AS`, `MP` (384 px max).
- `mx/` — All 31 Mexican states and Ciudad de México `mx-cdmx.png` (384 px max).
- `street/` — 31 street-level aerial pixel maps of major cities across the US, Canada, and Mexico (384×384 px, 128-color palette).
- `pnw/` — 20 ultra-detailed `768×768 px` (192-color palette, ~1.6–2.9 m/px) pixel maps of Washington State cities and Vancouver, BC.
- `data/manifest.json`, `data/street_manifest.json`, & `data/pnw_manifest.json` — Machine-readable metadata.
- `scripts/generate_pixel_maps.py`, `scripts/generate_street_maps.py`, & `scripts/generate_pnw_ultra.py` — Reproducible generators.

> Note on scale: Storing true street-level (~1–5 m/px) pixels for the entire 21.5 million km² of Canada, the United States, and Mexico would require tens of terabytes. This atlas pairs 4× higher-resolution regional maps covering 100% of all three countries with street-level aerial pixel maps of 31 major cities.

## Regenerating

```bash
/opt/anaconda3/bin/python3 apps/rc-travel/maps/scripts/generate_pixel_maps.py \
  --cache /tmp/rc-travel-geo-cache --out apps/rc-travel/maps --size 384 --overview-size 768

/opt/anaconda3/bin/python3 apps/rc-travel/maps/scripts/generate_street_maps.py \
  --cache /tmp/rc-travel-geo-cache --out apps/rc-travel/maps --size 384
```
