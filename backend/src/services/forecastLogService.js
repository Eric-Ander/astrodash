const db = require('../config/database');
const https = require('https');

// Round to 2 decimal places (~1 km) for deduplication
function round2(v) { return Math.round(v * 100) / 100; }

const insert = db.prepare(`
  INSERT OR IGNORE INTO forecast_log
    (lat, lon, location_name, forecast_made_at, target_time,
     predicted_clouds, predicted_clouds_low, predicted_clouds_mid,
     predicted_clouds_high, predicted_precip_prob)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const insertMany = db.transaction((lat, lon, name, now, items) => {
  for (const item of items) {
    if (item.dt == null || item.clouds?.all == null) continue;
    insert.run(
      round2(lat), round2(lon), name, now, item.dt,
      item.clouds.all,
      item.clouds.low ?? null,
      item.clouds.mid ?? null,
      item.clouds.high ?? null,
      item.pop != null ? Math.round(item.pop * 100) : null
    );
  }
});

function logForecastHours(lat, lon, locationName, hourlyItems) {
  if (!Array.isArray(hourlyItems) || hourlyItems.length === 0) return;
  const now = Math.floor(Date.now() / 1000);
  try {
    insertMany(lat, lon, locationName || null, now, hourlyItems);
  } catch (err) {
    console.error('forecast_log insert error:', err.message);
  }
}

// Fetch ERA5 actual cloud cover for a lat/lon and date range
function fetchEra5(lat, lon, startDate, endDate) {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams({
      latitude: lat.toFixed(2),
      longitude: lon.toFixed(2),
      start_date: startDate,
      end_date: endDate,
      hourly: 'cloudcover',
      timezone: 'UTC',
    });
    const url = `https://archive-api.open-meteo.com/v1/archive?${params}`;
    https.get(url, { timeout: 15000 }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(e); }
      });
    }).on('error', reject).on('timeout', () => reject(new Error('ERA5 timeout')));
  });
}

function toDateStr(ts) {
  return new Date(ts * 1000).toISOString().slice(0, 10);
}

async function backfillActuals() {
  const cutoff = Math.floor(Date.now() / 1000) - 5 * 86400;

  // Find distinct locations that have unfilled rows old enough for ERA5
  const locations = db.prepare(`
    SELECT DISTINCT lat, lon FROM forecast_log
    WHERE actual_clouds IS NULL AND target_time < ?
  `).all(cutoff);

  if (locations.length === 0) return;

  const updateRow = db.prepare(`
    UPDATE forecast_log
    SET actual_clouds = ?, backfilled_at = ?
    WHERE lat = ? AND lon = ? AND target_time = ?
  `);

  let filled = 0;

  for (const { lat, lon } of locations) {
    const rows = db.prepare(`
      SELECT target_time FROM forecast_log
      WHERE lat = ? AND lon = ? AND actual_clouds IS NULL AND target_time < ?
      ORDER BY target_time
    `).all(lat, lon, cutoff);

    if (rows.length === 0) continue;

    const minDate = toDateStr(rows[0].target_time);
    const maxDate = toDateStr(rows[rows.length - 1].target_time);

    try {
      const era5 = await fetchEra5(lat, lon, minDate, maxDate);
      if (era5?.error) {
        console.error(`ERA5 archive refused ${lat},${lon} (${minDate}..${maxDate}): ${era5.reason}`);
        continue;
      }
      const times = era5?.hourly?.time ?? [];
      const clouds = era5?.hourly?.cloudcover ?? [];

      // Build lookup: ISO time string → cloud %
      const lookup = new Map();
      for (let i = 0; i < times.length; i++) {
        if (clouds[i] != null) {
          const ts = Math.floor(new Date(times[i] + 'Z').getTime() / 1000);
          lookup.set(ts, clouds[i]);
        }
      }

      const now = Math.floor(Date.now() / 1000);
      const updateBatch = db.transaction(() => {
        for (const { target_time } of rows) {
          const actual = lookup.get(target_time);
          if (actual != null) {
            updateRow.run(actual, now, lat, lon, target_time);
            filled++;
          }
        }
      });
      updateBatch();
    } catch (err) {
      console.error(`ERA5 backfill error for ${lat},${lon}:`, err.message);
    }
  }

  if (filled > 0) console.log(`📊 Forecast accuracy: backfilled ${filled} hourly observations`);
}

// Backfill runs daily at 06:00 UTC and only fills hours older than 5 days.
const BACKFILL_HOUR_UTC = 6;
const BACKFILL_DELAY_S = 5 * 86400;

// When will the first logged-but-unfilled hour be compared?
function getPendingInfo(rLat, rLon) {
  const p = db.prepare(`
    SELECT COUNT(*) AS count, MIN(target_time) AS first_target_time
    FROM forecast_log
    WHERE lat = ? AND lon = ? AND actual_clouds IS NULL
  `).get(rLat, rLon);

  if (!p || p.count === 0) return { count: 0, first_target_time: null, expected_at: null };

  // First daily backfill run at which first_target_time < run - 5 days
  const eligible = p.first_target_time + BACKFILL_DELAY_S + 1;
  const run = new Date(eligible * 1000);
  run.setUTCHours(BACKFILL_HOUR_UTC, 0, 0, 0);
  if (run.getTime() / 1000 < eligible) run.setUTCDate(run.getUTCDate() + 1);
  const nowS = Date.now() / 1000;
  // Overdue: ERA5 may lag a little; next run is tomorrow 06:00 UTC at the latest
  if (run.getTime() / 1000 < nowS) {
    const next = new Date();
    next.setUTCHours(BACKFILL_HOUR_UTC, 0, 0, 0);
    if (next.getTime() / 1000 < nowS) next.setUTCDate(next.getUTCDate() + 1);
    return { count: p.count, first_target_time: p.first_target_time, expected_at: Math.floor(next.getTime() / 1000), overdue: true };
  }
  return { count: p.count, first_target_time: p.first_target_time, expected_at: Math.floor(run.getTime() / 1000), overdue: false };
}

function getAccuracyData(lat, lon, limit = 90) {
  const rLat = round2(lat);
  const rLon = round2(lon);

  const rows = db.prepare(`
    SELECT target_time, predicted_clouds, actual_clouds,
           predicted_clouds_low, predicted_clouds_mid, predicted_clouds_high
    FROM forecast_log
    WHERE lat = ? AND lon = ? AND actual_clouds IS NOT NULL
    ORDER BY target_time DESC
    LIMIT ?
  `).all(rLat, rLon, limit);

  if (rows.length === 0) return { rows: [], stats: null, pending: getPendingInfo(rLat, rLon) };

  const diffs = rows.map(r => Math.abs(r.predicted_clouds - r.actual_clouds));
  const mae = Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length);

  // "Correct call": both predicted and actual on the same side of 30% threshold
  const threshold = 30;
  const correct = rows.filter(r =>
    (r.predicted_clouds < threshold) === (r.actual_clouds < threshold)
  ).length;

  return {
    rows: rows.map(r => ({
      target_time: r.target_time,
      predicted_clouds: r.predicted_clouds,
      actual_clouds: r.actual_clouds,
      diff: r.predicted_clouds - r.actual_clouds,
    })),
    stats: {
      count: rows.length,
      mae,
      correct_call_pct: Math.round((correct / rows.length) * 100),
      threshold,
    },
  };
}

module.exports = { logForecastHours, backfillActuals, getAccuracyData };
