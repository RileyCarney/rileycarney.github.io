# RC Travel – Implementation Plan (Single-File, Offline, US-Domestic)

A lightweight travel planner delivered as **one `index.html` file** using only vanilla HTML, CSS and JavaScript. It makes **no network requests**: no APIs, CDNs, fonts, analytics or backends. All analysis runs in the browser on **user-entered data** plus **small rule tables embedded in the file**. It works from disk (`file://`) or GitHub Pages.

**Scope decisions**
- **US-only:** destinations are US states (plus DC). No passports, visas, currency exchange or plug adapters.
- **Multiple trips:** v1 manages any number of separate trips.
- **Units toggle:** a header switch for Imperial (°F, oz, mi) / Metric (°C, ml, km).

## 1. Constraints (hard requirements)

- One deliverable: `apps/rc-travel/index.html` (inline `<style>` and `<script>`). No build step, frameworks or npm.
- Vanilla JS (ES2020), standard browser features only: DOM, `localStorage`, `Date`, `Intl`, `Blob` download, `window.print`, `<dialog>`.
- Zero outside connections: no `fetch`/XHR/WebSocket, no external URLs. CSP meta tag: `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:`.
- Light: target < 100 KB, no images (inline SVG/emoji only), instant load.
- Data stays on-device (`localStorage`); JSON export/import for backup.

## 2. "Analysis" without external data

Rules engines over user inputs + a small embedded US reference table:

| Need | Offline approach |
|---|---|
| ID validity | User enters ID type and expiry; check expiry vs trip dates; flag **REAL ID** requirement for domestic flights (star-marked license/ID or passport/other accepted ID) |
| State context | Embedded table for 50 states + DC: abbreviation, time zone(s), typical climate band by season, sales-tax note (optional), driving notes (e.g., tolls/chains-required regions flagged as generic reminders), and lat/lng centroid |
| Weather | User enters expected low/high and rain chance, or picks the state's suggested climate band (editable) |
| Daylight | Local sunrise/sunset from lat/lng + date (NOAA algorithm, ~30 lines JS); state centroid used as default |
| Time zones | Embedded state → IANA zone mapping; app shows time-zone shifts between trip legs via `Intl.DateTimeFormat` |
| Holidays/hours | Embedded list of US federal holidays computed by rule (e.g., 4th Thursday of Nov) + user-added local closures; stop hours entered by user |
| Distance/transit | User-entered travel minutes, or haversine distance from lat/lng with a speed estimate |
| Budget | User-entered daily budget, cash/card split calculator (no FX) |
| Driving | Optional gas-cost estimator: distance ÷ mpg × price (user enters mpg and price) |

## 3. Features

### 3.1 Multi-Trip Manager
- Trip list screen: create, rename, duplicate, archive, delete; sort by start date; badges (upcoming / in progress / past) and a countdown.
- Each trip is an isolated record: its own checklist, packing, itinerary and notes.
- "Duplicate trip" and "save as template" to reuse packing/checklists.
- Active trip stored in state; all tabs operate on it. Optional cross-trip overview (calendar-style list; warns about overlapping dates).

### 3.2 Units Toggle
- Header switch: **Imperial / Metric**, persisted in settings.
- Affects temperatures (°F/°C), liquid volume (oz/ml), distance (mi/km), fuel economy (mpg/L per 100 km) and fuel price (per gal/L).
- **Store canonical units internally** (°C, ml, km); convert only in display and input parsing, so toggling never corrupts data. Single `fmt`/`parse` helper module.
- Liquids rule stays correct in both modes (3.4 oz = 100 ml).
- First-run default from `navigator.language` (en-US → Imperial).

### 3.3 Trip Setup
Name, destination state(s)/city notes, depart/return dates, transport (fly/drive/train), party size, vibe tags (food, outdoors, culture, nightlife), pace (relaxed/balanced/packed), laundry access, lodging type.

### 3.4 Readiness Dashboard (per trip)
- Readiness score (0–100) from weighted checklist completion (critical items weigh more).
- Risk flags with a plain "why" (e.g., "Driver's license expires 2027-01-05, before return date 2027-01-10"; "Not REAL ID-compliant, which TSA requires for domestic flights").
- Countdown to departure.

### 3.5 Documents & Entry
- ID check: license/ID expiry, REAL ID status, backup ID (passport/passport card) option.
- Domestic needs: boarding passes, rental car reservation + license, vehicle registration/insurance proof for driving, state-specific permits (e.g., national park passes, fishing licenses) as user-entered items.
- Health: medications/prescriptions list, health insurance card, user notes on vaccinations/health advisories if relevant.
- Document metadata only (name, "digital copy saved", "separate copy kept", "carry-on"); no file uploads, no ID numbers stored.
- Carry-on essentials tagging (meds, cash, cards, ID).

### 3.6 Money & Insurance
- Checklist: card choice, backup payment method, some cash, bank travel notice (optional for domestic).
- Cash/card calculator from daily budget and party size.
- Coverage advisor (rule-based): checks whether health plan is out-of-network in destination state, suggests travel/trip-protection for high prepaid costs or flights, rental-car coverage check (own auto policy / credit card), adventure vibe → medical evacuation note.

### 3.7 Packing & Security
- Generator from trip length, climate band/temps, rain, vibe, laundry, transport.
  - Layers by temperature range; rain gear if chance ≥ threshold; broken-in shoes; clothing counts `min(days, laundry ? 5 : days)`.
- TSA liquids check: user lists toiletries with volume; flags items over 3.4 oz / 100 ml and whether the total fits one quart bag; carry-on vs checked.
- Organization suggestions (cubes, daypack, TSA-approved locks); custom items; checkbox state persisted.
- Driving trips add: emergency kit, spare tire/jack check, chargers/mounts, snacks/water.

### 3.8 Tech & Connectivity
- Chargers, power bank (airline carry-on rule reminder), cables; no plug adapters (US standard).
- Offline-prep checklist: maps downloaded, boarding passes, hotel/transport confirmations, playlists/podcasts; offline readiness progress bar.

### 3.9 Local Logistics & Home Prep
- Notes cards: local tipping norms, dress codes, parking, airport/station → lodging route (user typed); starter templates only.
- Home prep checklist: lock up, thermostat/timers, pause mail/deliveries, share itinerary with a trusted contact.

### 3.10 Itinerary Planner
- Days auto-created from trip dates; each has Morning / Afternoon / Evening blocks plus a **flex block** (configurable minutes).
- Stops: name, block, duration, optional lat/lng, hours, closed dates, booking required, outdoor flag.
- Analysis:
  - **Hours/holiday conflicts** (stop vs weekday/time/closed dates/federal holidays).
  - **Daylight check** for outdoor stops (local sun calc).
  - **Overload check** vs pace (stops/day, total minutes).
  - **Route ordering** via nearest neighbor (haversine), or user-entered travel times.
  - **Time-zone awareness** for multi-state trips.
- Offline suggestion templates (morning coffee/landmark/market; afternoon lunch/museum/café; evening sunset/show/dinner/gear prep).
- "Night before" panel: tomorrow's hours, daylight, bookings, essentials.

### 3.11 Timeline
Auto-dated tasks relative to departure: T-90 check ID/REAL ID, T-30 book lodging/transport, T-14 coverage review, T-7 bank notice/mail hold, T-1 check-in + offline downloads, T-0 carry-on essentials. Overdue items highlighted.

### 3.12 Export / Print
- Export/import all trips (or a single trip) as JSON; print-friendly CSS; local `.ics` export.

## 4. Architecture (inside one file)

```
index.html
  <meta CSP>
  <style>                 # responsive, prefers-color-scheme, print rules
  <body>
    <header> app title | trip selector | units toggle
    <nav> Trips | Dashboard | Documents | Money | Packing | Tech | Local | Itinerary | Timeline | Data
    <main> sections rendered by JS
  <script>
    const REF = {...}     # US states table, federal holiday rules, templates
    store                 # single state object, save()/load() to localStorage
    units                 # toUnit()/fromUnit()/format helpers
    rules/                # idCheck, packingList, liquids, coverage, hoursConflict,
                          #   sunTimes, routeOrder, holidays, readinessScore, gasCost
    ui/                   # tiny h() element builder, event delegation, render per tab
```

- Pure rule functions separate from DOM code; hidden `#test` self-test panel.
- State has `schema: 1` and simple migrations for imports.
- Accessibility: semantic markup, labels, keyboard use, visible focus, contrast, `prefers-reduced-motion`.

## 5. Data Model

```js
state = {
  schema: 1,
  settings: { units: 'imperial' | 'metric', theme: 'auto', activeTripId },
  traveler: { idType, idExpiry, realId: bool, hasPassport: bool, meds: [], cards: [] },
  trips: [{
    id, name, status,              // status: active | archived
    states: ['CA','NV'], cityNotes,
    start, end, transport, party, vibe: [], pace, laundry,
    climate: { band, lowC, highC, rainPct },   // canonical °C
    needs: [{ type, note, done }],             // permits, reservations, etc.
    docs: [{ name, digital, separate, carryOn }],
    checklist: [{ id, category, title, dueOffsetDays, done, critical }],
    packing: [{ name, qty, category, carryOnOnly, ml, packed }],
    notes: [{ title, body }],
    closures: [{ date, name }],
    drive: { km, kmPerL, pricePerL },          // canonical metric
    days: [{ date, bufferMin, stops: [{ name, block, minutes, lat, lng,
             open, close, closedDates, booking, outdoor }] }]
  }]
}
```

## 6. Privacy & Safety
- No network, tracking or accounts; everything in `localStorage`.
- Never store ID numbers; only expiry dates and notes (warning shown on Data tab).
- Disclaimer: rules and holidays are guidance; confirm with TSA and local sources.
- "Wipe all data" and per-trip delete with confirmation.

## 7. Phases

1. **Skeleton**: layout, tabs, store, multi-trip manager, units toggle + conversion helpers, JSON export/import.
2. **Checklist engine**: timeline tasks, ID/REAL ID check, readiness score, dashboard flags.
3. **Packing & money**: generator, liquids checker, cash calculator, coverage advisor, gas estimator, driving kit.
4. **Itinerary**: days/blocks/stops, hours and holiday conflicts, sun calc, route ordering, time zones, night-before view.
5. **Polish**: trip templates/duplicate, cross-trip overview, print CSS, `.ics`, accessibility pass, size and CSP verification.

## 8. Testing & Verification
- Open via `file://` with the network disabled; DevTools Network tab shows **zero requests**.
- Console self-tests: ID expiry boundaries, leap day, DST/timezone-safe date parsing (local `YYYY-MM-DD`), federal holiday computation (e.g., observed dates when on weekends), liquids sums, sun-time sanity, **unit round-trips** (toggle repeatedly; stored values unchanged).
- Multi-trip tests: create/duplicate/delete, isolated state, overlapping date warning.
- Chrome, Firefox, Safari, mobile viewport; keyboard-only run-through.
- Import/export round-trip and malformed JSON handling.

## 9. Reference Apps & Takeaways (inspiration only)

| App | Idea to borrow (offline) |
|---|---|
| TripIt | Timeline view; multiple trips list |
| Wanderlog | Day-by-day blocks with ordering |
| PackPoint / Pack Hacker | Condition-based packing lists |
| Flighty | Clear countdowns and status |
| Roadtrippers | Driving cost and stop planning |
| Splitwise | Simple money math |

**Differentiators**: single file, zero connections, explainable rule-based flags, built-in flex time, multi-trip and unit toggle.

## 10. Open Questions
- Include territories (PR, Guam) in addition to the 50 states + DC?
- Is a cross-trip calendar overview in v1 or later?
- Should dates display as MM/DD/YYYY only, or follow the unit setting?
