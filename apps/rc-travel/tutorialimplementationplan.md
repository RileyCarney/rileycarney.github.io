# Tutorial Implementation Plan — Travel Planner (RC Travel)

## Application Summary

Travel Planner (`apps/rc-travel/`) is an offline-capable travel planning and map organization application focused on North America (United States, Canada, and Mexico). It bundles local regional map manifests and vector layers under `maps/` so itineraries, pins, and geography work completely offline without external map API keys, and integrates with encrypted `RCSecureStore` and the shared Calendar app.

## Mascot Presentation: Professor Ri

Whenever Travel Planner (RC Travel) is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Local Bundled Map Manifests & Regional Layers

#### Summary

`maps/` stores bundled regional vector/map datasets and manifests covering overview, United States, Canada, Mexico, Pacific Northwest, Vancouver, and street/road views so geographic browsing requires zero third-party API requests.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and sketches stacked transparency sheets on the blackboard: layering coarse continent outlines beneath regional and street manifests lets the map render instantaneously offline while loading higher detail only where the user zooms!

```text
[Overview Layer] -> [Country Layer (US/CA/MX)] -> [Regional / Street Layer]
                    (all bundled locally under maps/)
```

#### Software Company Infrastructure & Architecture Examples

- **Apple Maps / Google Maps**: Download layered vector tile packs regionally so offline navigation caches highways, cities, and street detail cleanly inside device storage.
- **Mapbox**: Uses manifest-driven vector tile sets where style layers toggle visibility progressively based on zoom level.
- **Garmin / AllTrails**: Bundle self-contained offline regional map packs so travelers navigate reliably without cellular connectivity.

#### Interactive Target

- **Selector**: `#nav-tabs, #app-main`
- **Anchor**: `48%, 24%`
- **Tour Spot**: `Map Manifests & Layers`

### Piece 2: Itinerary & Saved Places Organization

#### Summary

`index.html` and `app.js` organize destinations, notes, dates, and travel plans locally inside `window.RCSecureStore`, keeping personal itineraries protected per user profile while running cleanly offline.

#### Professor Ri's Blackboard Lesson

Professor Ri draws a pin linked to a date card: coupling geographic coordinates with structured itinerary metadata turns a static map into a chronological planner where places map naturally onto trip days.

```text
[Place Record: Name, Coords, Region, Dates, Notes] -> [RCSecureStore]
                                                            |
                       [Map Pins + Trip List] <-------------+
```

#### Software Company Infrastructure & Architecture Examples

- **TripIt / Wanderlog**: Combine saved geocoded place pins with chronological trip day cards so travelers switch smoothly between map view and schedule view.
- **Airbnb**: Indexes listing coordinates alongside reservation dates in shared user trip state for cohesive pre-trip organization.
- **Google Travel**: Links saved destination bookmarks directly to itinerary timelines and local notes.

#### Interactive Target

- **Selector**: `#hdr-trip-select, #nav-prev`
- **Anchor**: `28%, 14%`
- **Tour Spot**: `Trip & Saved Places Switcher`

### Piece 3: Cross-App Calendar Synchronization

#### Summary

Travel Planner shares event data with `apps/calendar/` (`CarnsiCalendar` / `rc_calendar_events_v1`), letting trip dates and scheduled stops appear coherently across both Travel Planner and the hub taskbar calendar popup.

#### Professor Ri's Blackboard Lesson

Professor Ri points his chalk stick between two connected boxes: sharing one normalized date/event schema across apps prevents double-entry drift — update a flight or hotel date once and every schedule surface stays in sync.

```text
[Travel Planner] <--> [rc_calendar_events_v1] <--> [Calendar & Taskbar]
```

#### Software Company Infrastructure & Architecture Examples

- **Google Flights / Calendar**: Automatically projects trip bookings into the user's primary calendar timeline using shared event schemas.
- **Apple Mail / Maps / Calendar**: Cross-links flight itineraries, destination pins, and calendar alerts through unified local event stores.
- **Booking.com / Expedia**: Emit standardized calendar/iCal feeds so reservations sync cleanly across desktop and mobile calendars.

#### Interactive Target

- **Selector**: `#btn-data`
- **Anchor**: `78%, 14%`
- **Tour Spot**: `Data & Calendar Sync`

### Piece 4: Hub AI & Place Action Bridge

#### Summary

Travel Planner exposes `listPlaces` (read) and `addPlace` (write, requires `confirm: true`) via `CarnSiAI` / WebMCP (`apps/rc-travel/openapi.json`), letting assistants review saved destinations or propose new stops under explicit user confirmation.

#### Professor Ri's Blackboard Lesson

Professor Ri circles the confirmation gate in yellow chalk: read-only queries (`listPlaces`) can help summarize an itinerary automatically, while adding new places (`addPlace`) requires explicit confirmation so personal trip plans never mutate silently.

```text
[CarnSiAI / WebMCP] -> listPlaces (read)            -> Saved Destinations
                    -> addPlace (write + confirm)   -> New Trip Stop
```

#### Software Company Infrastructure & Architecture Examples

- **Google Gemini / Travel Assistants**: Pair read-only itinerary lookup tools with explicit user confirmation before writing new bookings or stops.
- **Expedia / Kayak Plugins**: Expose typed destination/search contracts so AI agents pass structured coordinates, names, and dates.
- **Notion**: Gates workspace mutations behind scoped permissions and confirmation UX when automated tools edit trip pages.

#### Interactive Target

- **Selector**: `#status-region, #nav-next, #app-main`
- **Anchor**: `64%, 72%`
- **Tour Spot**: `Status & Hub AI Bridge`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/rc-travel/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `rc-travel`.
- [x] Add optional highlights on the regional map switcher, saved places drawer, and calendar sync link.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
