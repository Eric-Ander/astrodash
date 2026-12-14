const axios = require('axios');
const db = require('../config/database');

const OPENWEATHER_API_KEY = process.env.OPENWEATHER_API_KEY;
const CACHE_DURATION = parseInt(process.env.CACHE_DURATION) || 60; // minutes

// WMO weather interpretation codes
const WMO_CODES = {
  0:  { description: 'Clear sky',              icon: '01' },
  1:  { description: 'Mainly clear',            icon: '02' },
  2:  { description: 'Partly cloudy',           icon: '03' },
  3:  { description: 'Overcast',                icon: '04' },
  45: { description: 'Fog',                     icon: '50' },
  48: { description: 'Rime fog',                icon: '50' },
  51: { description: 'Light drizzle',           icon: '09' },
  53: { description: 'Drizzle',                 icon: '09' },
  55: { description: 'Dense drizzle',           icon: '09' },
  56: { description: 'Freezing drizzle',        icon: '09' },
  57: { description: 'Heavy freezing drizzle',  icon: '09' },
  61: { description: 'Light rain',              icon: '10' },
  63: { description: 'Rain',                    icon: '10' },
  65: { description: 'Heavy rain',              icon: '10' },
  66: { description: 'Freezing rain',           icon: '10' },
  67: { description: 'Heavy freezing rain',     icon: '10' },
  71: { description: 'Light snow',              icon: '13' },
  73: { description: 'Snow',                    icon: '13' },
  75: { description: 'Heavy snow',              icon: '13' },
  77: { description: 'Snow grains',             icon: '13' },
  80: { description: 'Light showers',           icon: '09' },
  81: { description: 'Showers',                 icon: '09' },
  82: { description: 'Heavy showers',           icon: '09' },
  85: { description: 'Snow showers',            icon: '13' },
  86: { description: 'Heavy snow showers',      icon: '13' },
  95: { description: 'Thunderstorm',            icon: '11' },
  96: { description: 'Thunderstorm with hail',  icon: '11' },
  99: { description: 'Thunderstorm + hail',     icon: '11' },
};

class WeatherService {
  constructor() {
    this.geocodeBaseUrl = 'http://api.openweathermap.org/geo/1.0';
  }

  /**
   * Get coordinates from city name using OpenWeather Geocoding API
   */
  async getCoordinatesFromCity(cityName) {
    try {
      const response = await axios.get(`${this.geocodeBaseUrl}/direct`, {
        params: { q: cityName, limit: 1, appid: OPENWEATHER_API_KEY }
      });

      if (response.data && response.data.length > 0) {
        const location = response.data[0];
        return {
          lat: location.lat,
          lon: location.lon,
          name: location.name,
          country: location.country,
          state: location.state || null
        };
      }
      return null;
    } catch (error) {
      console.error('Error fetching coordinates:', error.message);
      throw new Error('Failed to fetch coordinates for the city');
    }
  }

  /**
   * Search for cities matching a name - returns up to 10 results
   */
  async searchCities(cityName, limit = 10) {
    try {
      const response = await axios.get(`${this.geocodeBaseUrl}/direct`, {
        params: { q: cityName, limit, appid: OPENWEATHER_API_KEY }
      });

      if (response.data && response.data.length > 0) {
        return response.data.map(location => ({
          lat: location.lat,
          lon: location.lon,
          name: location.name,
          country: location.country,
          state: location.state || null,
          displayName: location.state
            ? `${location.name}, ${location.state}, ${location.country}`
            : `${location.name}, ${location.country}`
        }));
      }
      return [];
    } catch (error) {
      console.error('Error searching cities:', error.message);
      throw new Error('Failed to search for cities');
    }
  }

  /**
   * Fetch weather forecast from Open-Meteo (free, no API key, high-resolution ICON model)
   */
  async fetchOpenMeteoForecast(lat, lon) {
    const response = await axios.get('https://api.open-meteo.com/v1/forecast', {
      params: {
        latitude: lat,
        longitude: lon,
        hourly: [
          'temperature_2m', 'apparent_temperature', 'dewpoint_2m',
          'relativehumidity_2m', 'windspeed_10m',
          'cloudcover', 'cloudcover_low', 'cloudcover_mid', 'cloudcover_high',
          'precipitation_probability', 'weathercode', 'visibility'
        ].join(','),
        wind_speed_unit: 'ms',
        timezone: 'UTC',
        forecast_days: 7
      },
      timeout: 15000
    });
    return response.data;
  }

  /**
   * Fetch seeing and transparency data from 7Timer! ASTRO API
   * Returns a Map of unix timestamp -> {seeing, transparency}, or null on failure
   * Scale 1-8: 1=excellent, 8=very poor (lower is better for astronomy)
   */
  async fetch7TimerData(lat, lon) {
    try {
      const response = await axios.get('https://www.7timer.info/bin/api.pl', {
        params: { lon, lat, product: 'astro', output: 'json' },
        timeout: 10000
      });

      const data = response.data;
      if (!data || !data.init || !data.dataseries) {
        return null;
      }

      // Parse init time: "2024010112" = YYYYMMDDHH in UTC
      const s = data.init;
      const initTime = Date.UTC(
        parseInt(s.substring(0, 4)),
        parseInt(s.substring(4, 6)) - 1,
        parseInt(s.substring(6, 8)),
        parseInt(s.substring(8, 10))
      );

      const seeingMap = new Map();
      for (const entry of data.dataseries) {
        const ts = Math.floor(initTime / 1000) + entry.timepoint * 3600;
        seeingMap.set(ts, {
          seeing: entry.seeing,           // 1-8 (1=best)
          transparency: entry.transparency // 1-8 (1=best)
        });
      }

      return seeingMap;
    } catch (err) {
      console.warn('7Timer API unavailable, skipping seeing data:', err.message);
      return null;
    }
  }

  /**
   * Convert Open-Meteo + 7Timer data into the internal hourly item format
   */
  buildHourlyItems(openMeteoData, seeingMap) {
    const hourly = openMeteoData.hourly;

    return hourly.time.map((timeStr, i) => {
      // Open-Meteo uses UTC ISO strings without Z; add Z for safe Date parsing
      const dt = Math.floor(new Date(timeStr + 'Z').getTime() / 1000);

      // Enrich with 7Timer seeing data: find closest 3-hour bucket
      let seeingData = null;
      if (seeingMap) {
        const rounded = Math.round(dt / 10800) * 10800;
        seeingData = seeingMap.get(rounded) || null;
      }

      const wmo = hourly.weathercode[i];
      const wmoInfo = WMO_CODES[wmo] || { description: 'Unknown', icon: '03' };
      const hour = new Date(timeStr + 'Z').getUTCHours();
      const iconSuffix = (hour >= 6 && hour < 20) ? 'd' : 'n';

      return {
        dt,
        main: {
          temp: hourly.temperature_2m[i],
          feels_like: hourly.apparent_temperature[i] ?? hourly.temperature_2m[i],
          humidity: hourly.relativehumidity_2m[i],
          dewpoint: hourly.dewpoint_2m[i]
        },
        clouds: {
          all: hourly.cloudcover[i] || 0,
          low: hourly.cloudcover_low[i] || 0,
          mid: hourly.cloudcover_mid[i] || 0,
          high: hourly.cloudcover_high[i] || 0
        },
        visibility: hourly.visibility[i] ?? 24000,
        wind: { speed: hourly.windspeed_10m[i] || 0 },
        pop: (hourly.precipitation_probability[i] || 0) / 100,
        weather: [{ description: wmoInfo.description, icon: `${wmoInfo.icon}${iconSuffix}` }],
        seeing: seeingData?.seeing ?? null,
        transparency: seeingData?.transparency ?? null,
        source: 'open-meteo'
      };
    });
  }

  /**
   * Check if we have valid cached forecast data
   */
  getCachedForecast(lat, lon) {
    try {
      const stmt = db.prepare(`
        SELECT forecast_data
        FROM forecast_cache
        WHERE latitude = ?
          AND longitude = ?
          AND expires_at > datetime('now')
        ORDER BY fetched_at DESC
        LIMIT 1
      `);

      const result = stmt.get(lat, lon);
      if (result) {
        const data = JSON.parse(result.forecast_data);
        // Discard cache entries from the old OpenWeatherMap format
        if (data.source !== 'open-meteo') return null;
        return data;
      }
      return null;
    } catch (error) {
      console.error('Error reading cache:', error.message);
      return null;
    }
  }

  /**
   * Save forecast data to cache
   */
  cacheForecast(lat, lon, forecastData) {
    try {
      const expiresAt = new Date();
      expiresAt.setMinutes(expiresAt.getMinutes() + CACHE_DURATION);

      const stmt = db.prepare(`
        INSERT INTO forecast_cache (latitude, longitude, forecast_data, expires_at)
        VALUES (?, ?, ?, ?)
      `);
      stmt.run(lat, lon, JSON.stringify(forecastData), expiresAt.toISOString());

      // Clean up old cache entries
      db.prepare(`DELETE FROM forecast_cache WHERE fetched_at < datetime('now', '-24 hours')`).run();
    } catch (error) {
      console.error('Error caching forecast:', error.message);
    }
  }

  /**
   * Fetch forecast from APIs (Open-Meteo primary, 7Timer for seeing)
   */
  async fetchForecastFromAPI(lat, lon) {
    const [openMeteoData, seeingMap] = await Promise.all([
      this.fetchOpenMeteoForecast(lat, lon),
      this.fetch7TimerData(lat, lon)
    ]);

    const list = this.buildHourlyItems(openMeteoData, seeingMap);
    const has7Timer = seeingMap !== null && seeingMap.size > 0;

    return {
      list,
      city: { name: null, country: null },
      source: 'open-meteo',
      has_seeing_data: has7Timer
    };
  }

  /**
   * Get weather forecast for coordinates (with caching)
   */
  async getForecast(lat, lon) {
    const cached = this.getCachedForecast(lat, lon);
    if (cached) {
      console.log('Returning cached forecast (Open-Meteo)');
      return cached;
    }

    console.log('Fetching fresh forecast from Open-Meteo + 7Timer');
    const forecast = await this.fetchForecastFromAPI(lat, lon);
    this.cacheForecast(lat, lon, forecast);
    return forecast;
  }

  /**
   * Get tonight's forecast (18:00 - 05:00)
   */
  async getTonightForecast(lat, lon) {
    const forecast = await this.getForecast(lat, lon);

    if (!forecast || !forecast.list) {
      throw new Error('Invalid forecast data received');
    }

    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    const tonightStart = new Date(today);
    tonightStart.setUTCHours(18, 0, 0, 0);

    const tonightEnd = new Date(today);
    tonightEnd.setUTCDate(tonightEnd.getUTCDate() + 1);
    tonightEnd.setUTCHours(5, 0, 0, 0);

    if (now.getUTCHours() < 5) {
      tonightStart.setUTCDate(tonightStart.getUTCDate() - 1);
      tonightEnd.setUTCDate(tonightEnd.getUTCDate() - 1);
    }

    const tonightData = forecast.list.filter(item => {
      const itemDate = new Date(item.dt * 1000);
      return itemDate >= tonightStart && itemDate <= tonightEnd;
    });

    return {
      location: { lat, lon, city: null, country: null },
      tonight_start: tonightStart.toISOString(),
      tonight_end: tonightEnd.toISOString(),
      forecast: tonightData,
      has_seeing_data: forecast.has_seeing_data
    };
  }

  /**
   * Get multi-day night forecasts (18:00 - 05:00 for each night)
   */
  async getMultiDayNightForecast(lat, lon, days = 5) {
    const forecast = await this.getForecast(lat, lon);

    if (!forecast || !forecast.list) {
      throw new Error('Invalid forecast data received');
    }

    const now = new Date();
    const nightForecasts = [];

    for (let dayOffset = 0; dayOffset < days; dayOffset++) {
      const baseDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      baseDate.setUTCDate(baseDate.getUTCDate() + dayOffset);

      const nightStart = new Date(baseDate);
      nightStart.setUTCHours(18, 0, 0, 0);

      const nightEnd = new Date(baseDate);
      nightEnd.setUTCDate(nightEnd.getUTCDate() + 1);
      nightEnd.setUTCHours(5, 0, 0, 0);

      if (dayOffset === 0 && now.getUTCHours() < 5) {
        nightStart.setUTCDate(nightStart.getUTCDate() - 1);
        nightEnd.setUTCDate(nightEnd.getUTCDate() - 1);
      }

      const nightData = forecast.list.filter(item => {
        const itemDate = new Date(item.dt * 1000);
        return itemDate >= nightStart && itemDate <= nightEnd;
      });

      if (nightData.length > 0) {
        nightForecasts.push({
          date: baseDate.toISOString().split('T')[0],
          night_start: nightStart.toISOString(),
          night_end: nightEnd.toISOString(),
          forecast: nightData
        });
      }
    }

    return {
      location: { lat, lon, city: null, country: null },
      nights: nightForecasts,
      has_seeing_data: forecast.has_seeing_data
    };
  }
}

module.exports = new WeatherService();
