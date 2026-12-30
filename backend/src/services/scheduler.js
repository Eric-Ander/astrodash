const cron = require('node-cron');
const notificationService = require('../services/notificationService');
const forecastLogService = require('../services/forecastLogService');
const weatherService = require('../services/weatherService');
const db = require('../config/database');

const FIXED_LOCATIONS = [
  { name: 'Basel',    lat: 47.56, lon: 7.59 },
  { name: 'Gersbach', lat: 47.67, lon: 7.86 },  // ~870 m, near Schopfheim
];

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Retry schedule for a failed location: Open-Meteo answers 503 at busy times
// (on the hour), so wait a few minutes before trying again.
const RETRY_DELAYS_MS = [2, 5, 10].map(m => m * 60 * 1000);
// Gap between locations so they don't hit the API in the same second
const LOCATION_GAP_MS = 5000;

function describeError(err) {
  const status = err.response?.status;
  const reason = err.response?.data?.reason;
  return [status && `HTTP ${status}`, reason, !status && err.message].filter(Boolean).join(' – ');
}

async function logOneLocation(loc) {
  const tonight = await weatherService.getTonightForecast(loc.lat, loc.lon);
  // The user's label stays in saved_locations only
  forecastLogService.logForecastHours(loc.lat, loc.lon, loc.saved ? null : loc.name, tonight.forecast);
  console.log(`📍 Logged forecast for ${loc.name} (${tonight.forecast.length} hours)`);
}

// Saved locations are logged as well, so the Forecast Accuracy card has data
// there without anyone opening the hourly forecast first.
// - MONITORED_SAVED_LOCATIONS=false turns this off.
// - MONITORED_SAVED_SCOPE=admins (default) uses only admin users' locations;
//   'all' includes every user's saved locations.
// - MONITORED_SAVED_MAX caps how many extra locations are fetched per run
//   (each one is an Open-Meteo call).
// Privacy: only coordinates rounded to ~1 km are sent to Open-Meteo/7Timer and
// stored in forecast_log, and the user's own label is not copied there.
const DEFAULT_SAVED_MAX = 10;

// Same rounding as forecast_log (2 decimals, ~1 km), so duplicates collapse
const round2 = (v) => Math.round(v * 100) / 100;
const coordKey = (lat, lon) => `${round2(lat)},${round2(lon)}`;

function getSavedLocations() {
  if (process.env.MONITORED_SAVED_LOCATIONS === 'false') return [];
  const parsedMax = parseInt(process.env.MONITORED_SAVED_MAX, 10);
  const max = Number.isFinite(parsedMax) && parsedMax >= 0 ? parsedMax : DEFAULT_SAVED_MAX;
  if (max === 0) return [];

  // Favourites first, then oldest saved first, so a newly saved location
  // never pushes out one that already has a logging history.
  const allUsers = process.env.MONITORED_SAVED_SCOPE === 'all';
  const rows = db.prepare(`
    SELECT s.lat, s.lon
    FROM saved_locations s
    JOIN users u ON u.id = s.user_id
    ${allUsers ? '' : 'WHERE u.is_admin = 1'}
    ORDER BY s.is_favorite DESC, s.created_at ASC, s.id ASC
  `).all();

  const seen = new Set(FIXED_LOCATIONS.map(l => coordKey(l.lat, l.lon)));
  const result = [];
  let skipped = 0;
  for (const row of rows) {
    const key = coordKey(row.lat, row.lon);
    if (seen.has(key)) continue;
    seen.add(key);
    if (result.length >= max) { skipped++; continue; }
    result.push({ name: `Saved ${result.length + 1}`, lat: round2(row.lat), lon: round2(row.lon), saved: true });
  }
  if (skipped > 0) {
    console.log(`📍 ${skipped} saved location(s) not logged (MONITORED_SAVED_MAX=${max})`);
  }
  return result;
}

function getMonitoredLocations() {
  let saved = [];
  try {
    saved = getSavedLocations();
  } catch (err) {
    console.error('❌ Could not read saved locations for forecast logging:', err.message);
  }
  return [...FIXED_LOCATIONS, ...saved];
}

async function fetchMonitoredForecasts() {
  let pending = getMonitoredLocations();
  console.log(`📍 Logging ${pending.length} location(s): ${pending.map(l => l.name).join(', ')}`);

  for (let attempt = 0; pending.length > 0; attempt++) {
    const failed = [];
    for (const [i, loc] of pending.entries()) {
      if (i > 0) await sleep(LOCATION_GAP_MS);
      try {
        await logOneLocation(loc);
      } catch (err) {
        failed.push(loc);
        const willRetry = attempt < RETRY_DELAYS_MS.length;
        console.error(`❌ Failed to log forecast for ${loc.name} (attempt ${attempt + 1}${willRetry ? ', will retry' : ', giving up'}): ${describeError(err)}`);
      }
    }
    if (failed.length === 0 || attempt >= RETRY_DELAYS_MS.length) return;
    pending = failed;
    await sleep(RETRY_DELAYS_MS[attempt]);
  }
}

/**
 * Initialize cron jobs for notifications
 */
function initializeScheduler() {
  // Run daily at 2 PM (14:00) to check tonight's forecast
  // Cron format: minute hour day month weekday
  const schedule = process.env.NOTIFICATION_SCHEDULE || '0 14 * * *';

  console.log(`📅 Scheduling notification checks: ${schedule}`);

  cron.schedule(schedule, async () => {
    console.log('⏰ Running scheduled notification check...');
    try {
      await notificationService.checkAndSendNotifications();
    } catch (error) {
      console.error('❌ Error in scheduled notification check:', error);
    }
  });

  // Auto-fetch tonight's forecast for Basel, Gersbach and saved locations at 20:07, 22:07, 00:07 UTC
  // (a few minutes past the hour, away from the top-of-hour request peak).
  // Set MONITORED_FORECASTS=false (e.g. on staging) to avoid duplicate API load.
  const monitoredEnabled = process.env.MONITORED_FORECASTS !== 'false';
  if (!monitoredEnabled) console.log('📍 Monitored forecast logging disabled (MONITORED_FORECASTS=false)');
  for (const hour of monitoredEnabled ? [20, 22, 0] : []) {
    cron.schedule(`7 ${hour} * * *`, async () => {
      console.log('📍 Auto-fetching forecasts for monitored locations...');
      try {
        await fetchMonitoredForecasts();
      } catch (error) {
        console.error('❌ Error in monitored forecast fetch:', error);
      }
    });
  }

  // Backfill ERA5 actuals daily at 06:00 UTC (ERA5 has ~5-day delay)
  cron.schedule('0 6 * * *', async () => {
    console.log('📊 Running forecast accuracy backfill...');
    try {
      await forecastLogService.backfillActuals();
    } catch (error) {
      console.error('❌ Error in forecast accuracy backfill:', error);
    }
  });

  console.log('✅ Notification scheduler initialized');

  // Optional: Run a check on startup for testing (only in development)
  if (process.env.NODE_ENV === 'development') {
    console.log('🧪 Development mode: Running initial notification check...');
    setTimeout(async () => {
      try {
        await notificationService.checkAndSendNotifications();
      } catch (error) {
        console.error('Error in initial check:', error);
      }
    }, 5000); // Wait 5 seconds after startup
  }
}

module.exports = { initializeScheduler, getMonitoredLocations };
