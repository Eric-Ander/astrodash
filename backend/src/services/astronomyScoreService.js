/**
 * Calculate astronomy quality score based on weather and atmospheric conditions.
 * Score ranges from 0-100, where 100 is perfect conditions for stargazing.
 *
 * Max points per category:
 *   Cloud cover (layers weighted):  45
 *   Precipitation probability:       15
 *   Visibility:                      15
 *   Humidity:                        10
 *   Dew point spread (fog risk):      5
 *   Atmospheric seeing (7Timer):     10
 *                               Total: 100
 *
 * When seeing data is unavailable a neutral 7/10 is assumed.
 */
class AstronomyScoreService {

  calculateScore(item) {
    const clouds  = item.clouds || {};
    const main    = item.main   || {};

    const cloudScore    = this.calculateCloudScore(clouds);
    const precipScore   = this.calculatePrecipitationScore(item.pop || 0);
    const visScore      = this.calculateVisibilityScore(item.visibility || 0);
    const humidityScore = this.calculateHumidityScore(main.humidity || 100);
    const dewpointScore = this.calculateDewpointScore(main.temp, main.dewpoint);
    const seeingScore   = this.calculateSeeingScore(item.seeing);

    const total = Math.min(100, Math.round(
      cloudScore + precipScore + visScore + humidityScore + dewpointScore + seeingScore
    ));

    return {
      total,
      breakdown: {
        clouds:      Math.round(cloudScore),
        precipitation: Math.round(precipScore),
        visibility:  Math.round(visScore),
        humidity:    Math.round(humidityScore),
        dewpoint:    Math.round(dewpointScore),
        seeing:      item.seeing != null ? Math.round(seeingScore) : null
      }
    };
  }

  /**
   * Cloud score (0-45 pts).
   * Uses clouds.all (total sky coverage) as the primary measure — this is the
   * actual fraction of sky blocked and must drive the score. Layer data only
   * applies modest adjustments:
   *   - Substantial low clouds (stratus, fog) → small extra penalty
   *   - Sky dominated by thin cirrus with minimal low+mid → small leniency
   */
  calculateCloudScore(clouds) {
    const total = clouds.all ?? 100;

    if (clouds.low == null || clouds.mid == null || clouds.high == null) {
      return 45 * (1 - total / 100);
    }

    let effective = total;

    // Low cloud penalty: stratus/fog are hardest to observe through
    if (clouds.low > 30) {
      effective = Math.min(100, effective + clouds.low * 0.10);
    }

    // High-cirrus leniency: when thin cirrus dominates and low/mid are clear
    const highDominated = clouds.high >= 50 && clouds.low < 20 && clouds.mid < 30;
    if (highDominated) {
      effective = Math.max(0, effective - clouds.high * 0.20);
    }

    return 45 * (1 - effective / 100);
  }

  /**
   * Precipitation score (0-15 pts).
   * 0% chance = 15 pts, 100% chance = 0 pts.
   */
  calculatePrecipitationScore(pop) {
    return 15 * (1 - pop);
  }

  /**
   * Visibility score (0-15 pts).
   * >10 km = 15 pts, <1 km = 0 pts.
   */
  calculateVisibilityScore(visibilityMeters) {
    const km = visibilityMeters / 1000;
    if (km >= 10) return 15;
    if (km <= 1)  return 0;
    return 15 * (km / 10);
  }

  /**
   * Humidity score (0-10 pts).
   * <40% = 10 pts, >80% = 0 pts.
   */
  calculateHumidityScore(humidity) {
    if (humidity <= 40) return 10;
    if (humidity >= 80) return 0;
    return 10 * (1 - (humidity - 40) / 40);
  }

  /**
   * Dew point spread score (0-5 pts).
   * A small spread between temperature and dew point signals fog risk.
   * <2°C spread = fog imminent, >7°C = dry and safe.
   */
  calculateDewpointScore(temp, dewpoint) {
    if (temp == null || dewpoint == null) return 3; // neutral
    const spread = temp - dewpoint;
    if (spread < 2) return 0;
    if (spread < 4) return 2;
    if (spread < 7) return 3.5;
    return 5;
  }

  /**
   * Seeing score (0-10 pts).
   * Uses 7Timer! ASTRO scale: 1=excellent (<0.5"), 8=very poor (>2.5").
   * When no data, assumes average conditions (7 pts).
   */
  calculateSeeingScore(seeing) {
    if (seeing == null) return 7; // neutral assumption
    return Math.max(0, 10 * (1 - (seeing - 1) / 7));
  }

  getQualityRating(score) {
    if (score >= 90) return 'Excellent';
    if (score >= 75) return 'Very Good';
    if (score >= 60) return 'Good';
    if (score >= 45) return 'Fair';
    if (score >= 30) return 'Poor';
    return 'Very Poor';
  }

  getScoreColor(score) {
    if (score >= 90) return '#00ff00';
    if (score >= 75) return '#7fff00';
    if (score >= 60) return '#ffff00';
    if (score >= 45) return '#ffa500';
    if (score >= 30) return '#ff6600';
    return '#ff0000';
  }

  getSeeingLabel(seeing) {
    if (seeing == null) return null;
    if (seeing <= 2) return 'Excellent';
    if (seeing <= 3) return 'Good';
    if (seeing <= 5) return 'Average';
    if (seeing <= 6) return 'Poor';
    return 'Very Poor';
  }

  /**
   * Process an array of hourly forecast items into scored results.
   */
  processNightForecast(forecastData) {
    const processedForecast = forecastData.map(item => {
      const score = this.calculateScore(item);
      const dt = new Date(item.dt * 1000);

      const temp    = item.main?.temp    != null ? Math.round(item.main.temp)    : null;
      const dewpt   = item.main?.dewpoint != null ? Math.round(item.main.dewpoint) : null;
      const spread  = (temp != null && dewpt != null) ? (temp - dewpt) : null;

      return {
        datetime: dt.toISOString(),
        time: dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
        weather: {
          description: item.weather?.[0]?.description || 'Unknown',
          icon:        item.weather?.[0]?.icon        || '01n'
        },
        temperature: {
          current:    temp,
          feels_like: item.main?.feels_like != null ? Math.round(item.main.feels_like) : temp
        },
        dewpoint:    dewpt,
        dewpoint_spread: spread,
        clouds:      item.clouds?.all ?? 0,
        clouds_low:  item.clouds?.low ?? null,
        clouds_mid:  item.clouds?.mid ?? null,
        clouds_high: item.clouds?.high ?? null,
        visibility:    item.visibility  || 0,
        visibility_km: ((item.visibility || 0) / 1000).toFixed(1),
        humidity:  item.main?.humidity || 0,
        wind_speed: item.wind?.speed   || 0,
        precipitation_probability: Math.round((item.pop || 0) * 100),
        seeing:         item.seeing       ?? null,
        seeing_label:   this.getSeeingLabel(item.seeing),
        transparency:   item.transparency ?? null,
        astronomy_score: score.total,
        score_breakdown: score.breakdown,
        quality_rating:  this.getQualityRating(score.total),
        score_color:     this.getScoreColor(score.total)
      };
    });

    return {
      hourly_forecast: processedForecast,
      best_time:       this.findBestObservationTime(processedForecast),
      summary:         this.generateNightSummary(processedForecast)
    };
  }

  findBestObservationTime(processedForecast) {
    if (!processedForecast || processedForecast.length === 0) return null;
    const best = processedForecast.reduce((prev, cur) =>
      cur.astronomy_score > prev.astronomy_score ? cur : prev
    );
    return {
      time:           best.time,
      datetime:       best.datetime,
      score:          best.astronomy_score,
      quality_rating: best.quality_rating
    };
  }

  generateNightSummary(processedForecast) {
    if (!processedForecast || processedForecast.length === 0) {
      return { average_score: 0, average_cloud_coverage: 0, overall_quality: 'No Data' };
    }

    const avgScore  = processedForecast.reduce((s, i) => s + i.astronomy_score, 0) / processedForecast.length;
    const avgClouds = processedForecast.reduce((s, i) => s + i.clouds, 0) / processedForecast.length;
    const hasSeeingData = processedForecast.some(i => i.seeing != null);

    return {
      average_score:          Math.round(avgScore),
      average_cloud_coverage: Math.round(avgClouds),
      overall_quality:        this.getQualityRating(Math.round(avgScore)),
      total_hours:            processedForecast.length,
      has_seeing_data:        hasSeeingData
    };
  }
}

module.exports = new AstronomyScoreService();
