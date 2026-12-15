const cron = require('node-cron');
const notificationService = require('../services/notificationService');
const forecastLogService = require('../services/forecastLogService');
const weatherService = require('../services/weatherService');

const MONITORED_LOCATIONS = [
  { name: 'Basel',    lat: 47.56, lon: 7.59 },
  { name: 'Gersbach', lat: 47.67, lon: 7.86 },  // ~870 m, near Schopfheim
];

async function fetchMonitoredForecasts() {
  for (const loc of MONITORED_LOCATIONS) {
    try {
      const tonight = await weatherService.getTonightForecast(loc.lat, loc.lon);
      forecastLogService.logForecastHours(loc.lat, loc.lon, loc.name, tonight.forecast);
      console.log(`📍 Logged forecast for ${loc.name} (${tonight.forecast.length} hours)`);
    } catch (err) {
      console.error(`❌ Failed to log forecast for ${loc.name}:`, err.message);
    }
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

  // Auto-fetch tonight's forecast for monitored locations at 20:00, 22:00, 00:00 UTC
  for (const hour of [20, 22, 0]) {
    cron.schedule(`0 ${hour} * * *`, async () => {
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

module.exports = { initializeScheduler };
