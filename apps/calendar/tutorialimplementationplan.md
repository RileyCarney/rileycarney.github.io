# Tutorial Implementation Plan — Calendar

## Application Summary

Calendar (`apps/calendar/`) is a client-side day breakdown and shared event manager backed by encrypted `window.RCSecureStore` (`rc_calendar_events_v1`) when signed in. It provides day-by-day navigation, event CRUD with optional times and locations, theme syncing, cross-app sharing with the Hub taskbar calendar and Travel Planner (`rc-travel`), and `RiApp` bridge integration.

## Mascot Presentation: Professor Ri

Whenever Calendar is the focused window, Ri perches on its top windowpane with both arms draped over the border. Clicking Ri opens Professor Ri with glasses, a mortarboard teacher cap, and a slate blackboard showing chalk lessons and diagrams for each part of the calendar system.

## Application Pieces

### Piece 1: Encrypted Shared Event Store

#### Summary

`calendar-data.js` (`CarnsiCalendar`) encapsulates reading, writing, sorting, and normalizing calendar events stored in `rc_calendar_events_v1` via `window.RCSecureStore`, sharing one canonical source of truth with the taskbar calendar popup and Travel Planner.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws a hub-and-spoke diagram in chalk: instead of each app keeping its own copy of dates, every consumer reads and writes through one validated storage layer so edits appear everywhere consistently.

```text
[Calendar App]     --+
[Taskbar Popup]    --+--> [calendar-data.js] --> [RCSecureStore Encrypted]
[Travel Planner]   --+
```

#### Software Company Infrastructure & Architecture Examples

- **Google Calendar**: Serves web, mobile, and workspace sidebar widgets from a single canonical event store so schedule changes propagate immediately across surfaces.
- **Apple iCloud Calendar**: Synchronizes shared event records through a unified local cache + encrypted sync store used across Calendar, Mail, and Spotlight.
- **Cal.com**: Centralizes availability and booking mutations in a shared scheduling data layer consumed by dashboards, embeds, and API webhooks.

### Piece 2: Day Breakdown View & Date Navigation

#### Summary

`index.html`, `calendar.css`, and `calendar-day.js` render a day-by-day schedule view with previous/next controls, quick jump to today, and direct `YYYY-MM-DD` date routing, styled cleanly with `--d-*` theme variables.

#### Professor Ri's Blackboard Lesson

Professor Ri chalks `YYYY-MM-DD` in big letters: ISO calendar date strings sort chronologically, avoid timezone off-by-one surprises for all-day events, and make jumping directly to any day deterministic and URL-friendly.

```text
[Date Input / Prev / Next / Today] -> [ISO Key: YYYY-MM-DD] -> [Filter & Sort Events]
                                                                      |
                                             [Day Timeline UI] <------+
```

#### Software Company Infrastructure & Architecture Examples

- **Microsoft Outlook**: Separates floating all-day calendar dates from timezone-aware timed instants so daylight-saving transitions do not shift birthdays or holidays.
- **Notion Calendar**: Uses keyboard-driven day/week navigation indexed by canonical ISO date keys for fast agenda jumps and multi-calendar overlays.
- **Airbnb**: Stores check-in/check-out reservation dates as locale-independent ISO date strings to avoid booking shifts across traveler timezones.

### Piece 3: Event Creation, Editing & Time Normalization

#### Summary

`calendar-day.js` manages local event creation, editing, and deletion with optional start/end times, all-day toggles, and locations, enforcing safe DOM rendering with `textContent` and clean validation.

#### Professor Ri's Blackboard Lesson

Professor Ri points his chalk stick at the timeline rules: an event can be all-day (no clock bounds) or timed (sorted by start time). Validating inputs before persistence keeps downstream consumers like Travel Planner and taskbar alerts predictable.

```text
[Form Input] -> [All-Day? Toggle] -> [Validate Title/Time] -> [Save to Store]
                                                                   |
                                            [Re-render Day List] <-+
```

#### Software Company Infrastructure & Architecture Examples

- **Google Workspace**: Uses explicit `start.date` vs `start.dateTime` discriminated fields in the Calendar REST API to eliminate ambiguity between all-day and timed events.
- **Calendly**: Validates event intervals and conflict bounds deterministically before committing booking records to the user's primary calendar.
- **Slack**: Parses and normalizes reminder timestamps client-side before syncing structured event objects to workspace notification schedulers.

### Piece 4: RiApp & Hub AI Capability Bridge

#### Summary

`calendar-day.js` registers structured `RiApp` capabilities (`calendar.goto`, `calendar.today`, `calendar.listEvents`, `calendar.nextEvent`) that also back `CarnSiAI` / WebMCP actions (`listEvents`, `nextEvent`, `gotoDate`, `createEvent` with write confirmation).

#### Professor Ri's Blackboard Lesson

Professor Ri circles the permission gate on the chalkboard: exposing structured actions lets assistants jump to dates or read today's agenda cleanly, while gating writes (`confirm: true`) and auth (`AUTH_REQUIRED`) protects personal schedules.

```text
[Agent / Ri Command] -> [CarnSiAI Auth + Schema Gate] -> [calendar-day.js]
                         (confirm: true for writes)          |
                                           [Updated Day UI] <+
```

#### Software Company Infrastructure & Architecture Examples

- **Apple Intelligence / Siri**: Exposes app actions through typed App Intents where read lookups run directly and destructive/write actions enforce confirmation policies.
- **Microsoft 365 Copilot**: Routes calendar reads and meeting creation through Microsoft Graph with OAuth scopes and explicit user confirmation for event writes.
- **Zapier**: Wraps calendar integrations in schema-typed triggers and actions so automated workflows validate dates and payloads before modifying schedules.

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/calendar/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `calendar`.
- [ ] Add optional guided highlights for date jump, all-day toggle, and event list.
- [ ] Verify all 4 pieces render in Professor Ri's blackboard modal.
