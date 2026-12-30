# Forecast Accuracy card

The Forecast Accuracy card (`cards/forecast-accuracy/`) compares the cloud cover
that Open-Meteo predicted for a night with what actually happened (ERA5
reanalysis). It answers: how reliable are the forecasts for this location?

## How it works

```
 20:07 / 22:07 / 00:07 UTC            daily 06:00 UTC                card
 ┌──────────────────────────┐   ┌──────────────────────────────┐   ┌──────────────┐
 │ scheduler.js             │   │ forecastLogService            │   │ GET /api/    │
 │ fetch tonight's forecast │──►│ .backfillActuals()            │──►│ cards/       │
 │ → forecast_log           │   │ ERA5 actuals for hours >5 days│   │ forecast-    │
 │   (predicted clouds)     │   │ → forecast_log.actual_clouds  │   │ accuracy/data│
 └──────────────────────────┘   └──────────────────────────────┘   └──────────────┘
```

1. **Logging.** Tonight's hourly forecast (18:00–05:00 UTC) is written to the
   `forecast_log` table: total, low, mid and high cloud cover and precipitation
   probability. Coordinates are rounded to 2 decimals (~1 km); that rounded
   pair is the key the card uses. `INSERT OR IGNORE` keeps duplicates out.
2. **Backfill.** ERA5 data lags about 5 days. The job at 06:00 UTC fetches
   actuals from `archive-api.open-meteo.com` for every logged hour older than
   5 days and fills `actual_clouds`.
3. **Card.** `/api/cards/forecast-accuracy/data?lat=…&lon=…` returns the last 90
   compared hours, the mean absolute error and the share of "correct calls"
   (predicted and actual on the same side of 30 %). If nothing is compared
   yet, it returns `pending`: how many hours are logged and when the first
   comparison is expected (first logged hour + 5 days, at the next 06:00 UTC
   run; marked *overdue* if ERA5 is late).

## Which locations are logged

| Source | When | Notes |
|---|---|---|
| Basel (47.56, 7.59), Gersbach (47.67, 7.86) | every evening, scheduler | fixed list in `scheduler.js` |
| Saved locations | every evening, scheduler | since PR #4, see below |
| Any other location | when someone opens the hourly forecast card there | `cards/hourly-forecast/backend/routes.js` |

### Saved locations (PR #4)

At each run the scheduler reads `saved_locations` and adds them to the queue:

- **Scope:** by default only locations saved by admin users
  (`users.is_admin = 1`). Set `MONITORED_SAVED_SCOPE=all` to include every user.
  An account that is not admin gets nothing logged automatically.
- **Deduplication:** rounded to ~1 km; locations that collapse onto Basel,
  Gersbach or each other are fetched once.
- **Order and cap:** favourites first, then oldest saved first. At most
  `MONITORED_SAVED_MAX` (default 10) extra locations per run, so a newly saved
  location never pushes out one that already has history. Skipped locations
  are logged as `📍 N saved location(s) not logged`.
- **Privacy:** only the rounded coordinates are sent to Open-Meteo and 7Timer
  by this job, and the user's own label is not copied into `forecast_log`
  (stored as NULL). The label stays in `saved_locations` only.

## Configuration

| Variable | Default | Effect |
|---|---|---|
| `MONITORED_FORECASTS` | `true` | `false` turns off all nightly logging. `deploy.sh staging` sets it, so only prod calls the API. |
| `MONITORED_SAVED_LOCATIONS` | `true` | `false` logs only Basel and Gersbach. |
| `MONITORED_SAVED_SCOPE` | `admins` | `all` includes every user's saved locations. |
| `MONITORED_SAVED_MAX` | `10` | Max. extra saved locations per run; `0` = none. |

The ERA5 backfill always runs; it only touches rows that exist.

## API load and errors

Open-Meteo often answers **HTTP 503** around the full hour. Since PR #3:

- Runs start at **:07**, away from the top-of-hour peak.
- Locations are fetched **5 s apart**.
- Failed locations are retried after **2, 5 and 10 minutes**, then given up for
  that run. Errors are logged with status and reason, e.g.
  `❌ Failed to log forecast for Basel (attempt 1, will retry): HTTP 503 – …`.

Each location costs one Open-Meteo and one 7Timer call per run, three runs a
night. With the default cap that is at most 12 locations × 3 = 36 calls a night.

## Checking it on the server

```bash
# Did tonight's runs work?
docker logs astrodash-prod 2>&1 | grep -E "📍|❌|📊" | tail -30

# How many hours are logged / compared per location?
docker exec astrodash-prod node -e "
const db = require('better-sqlite3')('/app/data/astrodash.db', { readonly: true });
console.table(db.prepare(\`SELECT lat, lon, COUNT(*) logged, COUNT(actual_clouds) compared,
  datetime(MAX(forecast_made_at), 'unixepoch') last_logged
  FROM forecast_log GROUP BY lat, lon\`).all());"
```

## Known limits

- The card endpoint is public (`requiresAuth: false`). It returns only cloud
  values for a coordinate, never names or users. Someone who guesses a
  location to ~1 km can see that forecasts are logged there; this was already
  true for every location where the hourly forecast was opened.
- The database is not backed up automatically. See *Database backup* in
  `DEPLOYMENT.md`.

## History

| Date | Change |
|---|---|
| 2026-12-15 | Card added; Basel/Gersbach logged at 20/22/00 UTC, ERA5 backfill 06:00 UTC. |
| 2026-12-20 | PR #2: empty state shows the real first-comparison date instead of "today + 5 days". |
| 2026-12-25 | PR #3: retries and 5 s gap on Open-Meteo errors, runs at :07, staging off (`MONITORED_FORECASTS=false`), healthcheck uses `127.0.0.1`. |
| 2026-12-30 | PR #4: saved locations logged every evening (admins only by default, rounded, no labels, capped). |
