import { html, css } from 'lit';
import { BaseCard } from '/js/base-card.js';

class WeatherSummaryCard extends BaseCard {
  static properties = {
    ...BaseCard.properties,
    _showInfo: { type: Boolean, state: true },
  };

  constructor() {
    super();
    this._showInfo = false;
  }

  static get cardStyles() {
    return css`
      /* Summary styles */
      .weather-summary {
        display: flex;
        align-items: center;
        gap: 16px;
        flex-wrap: wrap;
      }

      .weather-summary-badge {
        padding: 6px 14px;
        border-radius: 16px;
        font-size: 0.9rem;
        font-weight: 700;
        color: white;
      }

      .weather-summary-score {
        font-size: 1.4rem;
        font-weight: 700;
        color: #00d4ff;
      }

      .weather-summary-detail {
        font-size: 0.85rem;
        color: #ccc;
      }

      .weather-summary-best {
        margin-left: auto;
        text-align: right;
        font-size: 0.85rem;
        color: #ccc;
      }

      .weather-summary-best .time {
        font-weight: 700;
        color: #e94560;
      }

      /* Full content styles */
      .summary-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
        gap: 16px;
      }

      .summary-item {
        text-align: center;
        padding: 16px;
        background: rgba(0, 0, 0, 0.2);
        border-radius: 8px;
      }

      .summary-item h4 {
        font-size: 0.85rem;
        color: #ccc;
        margin: 0 0 12px;
        text-transform: uppercase;
        letter-spacing: 1px;
      }

      .quality-badge {
        display: inline-block;
        padding: 8px 20px;
        border-radius: 20px;
        font-size: 1.2rem;
        font-weight: 700;
        color: white;
        margin-bottom: 8px;
      }

      .score {
        font-size: 1.8rem;
        font-weight: 700;
        color: #00d4ff;
      }

      .value {
        font-size: 1.6rem;
        font-weight: 600;
        color: #eee;
      }

      .sub-text {
        font-size: 0.85rem;
        color: #ccc;
        margin-top: 4px;
      }

      .best-time-item {
        background: linear-gradient(135deg, #0f3460 0%, #16213e 100%);
        border: 2px solid #e94560;
      }

      /* ── Info button & panel ── */
      .info-btn {
        background: none;
        border: 1px solid #4a5568;
        border-radius: 50%;
        width: 22px;
        height: 22px;
        font-size: 0.75rem;
        color: #888;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition: color 0.15s, border-color 0.15s;
        line-height: 1;
      }

      .info-btn:hover { color: #00d4ff; border-color: #00d4ff; }

      .info-panel {
        position: absolute;
        top: 52px;
        right: 16px;
        z-index: 100;
        background: #0d1f3c;
        border: 1px solid #2d4a7a;
        border-radius: 10px;
        padding: 16px;
        width: min(340px, calc(100vw - 32px));
        box-shadow: 0 8px 24px rgba(0,0,0,0.5);
        font-size: 0.8rem;
        color: #ccc;
        line-height: 1.5;
      }

      .info-panel-close {
        position: absolute;
        top: 10px;
        right: 12px;
        background: none;
        border: none;
        color: #888;
        font-size: 1rem;
        cursor: pointer;
        line-height: 1;
      }

      .info-panel-close:hover { color: #fff; }

      .info-section { margin-bottom: 14px; }
      .info-section:last-child { margin-bottom: 0; }

      .info-section h4 {
        margin: 0 0 6px;
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        color: #00d4ff;
        font-weight: 700;
      }

      .info-row {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        padding: 3px 0;
        border-bottom: 1px solid rgba(255,255,255,0.05);
      }

      .info-row:last-child { border-bottom: none; }
      .info-row .key { color: #aaa; }
      .info-row .val { color: #eee; font-weight: 600; text-align: right; }

      @media (max-width: 768px) {
        .summary-grid {
          grid-template-columns: 1fr;
        }

        .weather-summary-best {
          margin-left: 0;
          text-align: left;
        }
      }
    `;
  }

  renderHeaderActions() {
    return html`
      <button
        class="info-btn"
        title="How is this score calculated?"
        @click=${e => { e.stopPropagation(); this._showInfo = !this._showInfo; }}
      >ℹ</button>
      ${this._showInfo ? this.renderInfoPanel() : ''}
    `;
  }

  renderInfoPanel() {
    return html`
      <div class="info-panel" @click=${e => e.stopPropagation()}>
        <button class="info-panel-close" @click=${() => this._showInfo = false}>✕</button>

        <div class="info-section">
          <h4>How the Score Is Computed</h4>
          <div class="info-row"><span class="key">Cloud cover</span><span class="val">up to 45 pts</span></div>
          <div class="info-row"><span class="key">Precipitation probability</span><span class="val">up to 15 pts</span></div>
          <div class="info-row"><span class="key">Visibility</span><span class="val">up to 15 pts</span></div>
          <div class="info-row"><span class="key">Humidity</span><span class="val">up to 10 pts</span></div>
          <div class="info-row"><span class="key">Atmospheric seeing (7Timer)</span><span class="val">up to 10 pts</span></div>
          <div class="info-row"><span class="key">Dew point spread</span><span class="val">up to 5 pts</span></div>
        </div>

        <div class="info-section">
          <h4>Quality Ratings</h4>
          <div class="info-row"><span class="key" style="color:#00ff00">■</span><span class="key">Excellent</span><span class="val">90 – 100</span></div>
          <div class="info-row"><span class="key" style="color:#7fff00">■</span><span class="key">Very Good</span><span class="val">75 – 89</span></div>
          <div class="info-row"><span class="key" style="color:#ffff00">■</span><span class="key">Good</span><span class="val">60 – 74</span></div>
          <div class="info-row"><span class="key" style="color:#ffa500">■</span><span class="key">Fair</span><span class="val">45 – 59</span></div>
          <div class="info-row"><span class="key" style="color:#ff6600">■</span><span class="key">Poor</span><span class="val">30 – 44</span></div>
          <div class="info-row"><span class="key" style="color:#ff0000">■</span><span class="key">Very Poor</span><span class="val">0 – 29</span></div>
        </div>

        <div class="info-section">
          <h4>Data Sources</h4>
          <div class="info-row"><span class="key">🌤 Weather forecast</span><span class="val">Open-Meteo (ICON)</span></div>
          <div class="info-row"><span class="key">👁 Atmospheric seeing</span><span class="val">7Timer! ASTRO</span></div>
          <div class="info-row"><span class="key">📍 Location search</span><span class="val">OpenWeatherMap</span></div>
        </div>

        <div style="margin-top:12px; font-size:0.7rem; color:#666; border-top:1px solid #1e3a5f; padding-top:10px;">
          Score shown is the average across tonight's observable hours. Dew point spread &lt; 3 °C → ⚠️ fog risk.
        </div>
      </div>
    `;
  }

  getScoreColor(score) {
    if (score >= 90) return '#00ff00';
    if (score >= 75) return '#7fff00';
    if (score >= 60) return '#ffff00';
    if (score >= 45) return '#ffa500';
    if (score >= 30) return '#ff6600';
    return '#ff0000';
  }

  renderSummary() {
    const d = this._data;
    if (!d) {
      return html`<div class="summary-row"><span style="color:#888">Search for a location</span></div>`;
    }

    const s = d.summary;
    const best = d.best_observation_time;
    const color = this.getScoreColor(s.average_score);

    return html`
      <div class="weather-summary">
        <span class="weather-summary-badge" style="background: ${color}">${s.overall_quality}</span>
        <span class="weather-summary-score">${s.average_score}/100</span>
        <span class="weather-summary-detail">Clouds: ${s.average_cloud_coverage}%</span>
        ${best
          ? html`
              <span class="weather-summary-best">
                Best: <span class="time">${best.time}</span> (${best.score})
              </span>
            `
          : ''}
      </div>
    `;
  }

  renderContent() {
    const d = this._data;
    if (!d) {
      return html`<div class="card-empty">Search for a location to see sky conditions.</div>`;
    }

    const s = d.summary;
    const best = d.best_observation_time;
    const color = this.getScoreColor(s.average_score);

    return html`
      <div class="summary-grid">
        <div class="summary-item">
          <h4>Overall Quality</h4>
          <div class="quality-badge" style="background: ${color}">
            ${s.overall_quality}
          </div>
          <div class="score">${s.average_score}/100</div>
        </div>
        <div class="summary-item">
          <h4>Average Clouds</h4>
          <div class="value">${s.average_cloud_coverage}%</div>
        </div>
        <div class="summary-item best-time-item">
          <h4>Best Observation Time</h4>
          <div class="value">${best ? best.time : 'N/A'}</div>
          ${best
            ? html`<div class="sub-text">Score: ${best.score}/100 (${best.quality_rating})</div>`
            : ''}
        </div>
      </div>
    `;
  }
}

customElements.define('weather-summary-card', WeatherSummaryCard);
