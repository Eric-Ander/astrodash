import { html, css } from 'lit';
import { BaseCard } from '/js/base-card.js';

class ForecastAccuracyCard extends BaseCard {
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
      .no-data {
        text-align: center;
        padding: 24px 16px;
        color: #888;
        font-size: 0.9rem;
        line-height: 1.6;
      }

      .stats-row {
        display: flex;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 16px;
      }

      .stat-box {
        flex: 1;
        min-width: 90px;
        background: rgba(0,0,0,0.25);
        border-radius: 8px;
        padding: 12px;
        text-align: center;
      }

      .stat-box .stat-value {
        font-size: 1.5rem;
        font-weight: 700;
        color: #00d4ff;
      }

      .stat-box .stat-label {
        font-size: 0.7rem;
        color: #888;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        margin-top: 2px;
      }

      .table-wrap {
        overflow-x: auto;
      }

      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.8rem;
      }

      thead th {
        text-align: left;
        padding: 6px 8px;
        color: #888;
        font-size: 0.7rem;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        border-bottom: 1px solid #1e3a5f;
        white-space: nowrap;
      }

      tbody tr:nth-child(even) { background: rgba(255,255,255,0.02); }

      tbody td {
        padding: 6px 8px;
        color: #ccc;
        white-space: nowrap;
        border-bottom: 1px solid rgba(255,255,255,0.04);
      }

      .diff-pos { color: #ff6b6b; }  /* forecast too high */
      .diff-neg { color: #7fff00; }  /* forecast too low  */
      .diff-ok  { color: #aaa; }

      .bar-cell {
        width: 120px;
        vertical-align: middle;
      }

      .bar-wrap {
        display: flex;
        align-items: center;
        gap: 4px;
      }

      .bar-bg {
        flex: 1;
        height: 6px;
        background: #1e3a5f;
        border-radius: 3px;
        overflow: hidden;
        position: relative;
      }

      .bar-predicted {
        position: absolute;
        top: 0; left: 0; height: 100%;
        background: #4a90d9;
        border-radius: 3px;
        opacity: 0.7;
      }

      .bar-actual {
        position: absolute;
        top: 0; left: 0; height: 100%;
        background: #e94560;
        border-radius: 3px;
        width: 2px;
      }

      /* ── Info button & panel ── */
      .info-btn {
        background: none;
        border: 1px solid #4a5568;
        border-radius: 50%;
        width: 22px; height: 22px;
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
        top: 52px; right: 16px;
        z-index: 100;
        background: #0d1f3c;
        border: 1px solid #2d4a7a;
        border-radius: 10px;
        padding: 16px;
        width: min(320px, calc(100vw - 32px));
        box-shadow: 0 8px 24px rgba(0,0,0,0.5);
        font-size: 0.8rem;
        color: #ccc;
        line-height: 1.6;
      }

      .info-panel-close {
        position: absolute; top: 10px; right: 12px;
        background: none; border: none; color: #888;
        font-size: 1rem; cursor: pointer; line-height: 1;
      }

      .info-panel-close:hover { color: #fff; }
    `;
  }

  renderHeaderActions() {
    return html`
      <button
        class="info-btn"
        title="About this data"
        @click=${e => { e.stopPropagation(); this._showInfo = !this._showInfo; }}
      >ℹ</button>
      ${this._showInfo ? html`
        <div class="info-panel" @click=${e => e.stopPropagation()}>
          <button class="info-panel-close" @click=${() => this._showInfo = false}>✕</button>
          <p><strong style="color:#00d4ff">How it works</strong></p>
          <p>Each time you view the hourly forecast, the predicted cloud cover is logged. After 5 days, the app fetches actual observations from the <strong>ERA5</strong> reanalysis (Open-Meteo historical archive) and compares them.</p>
          <p><strong>Correct call</strong> means both forecast and actual were on the same side of the 30% cloud threshold (clear vs cloudy).</p>
          <p style="color:#888; font-size:0.75rem">ERA5 is a global atmospheric reanalysis dataset by ECMWF — not direct measurements, but very close to actual observed conditions.</p>
        </div>
      ` : ''}
    `;
  }

  renderSummary() {
    const d = this._data;
    if (!d || !d.stats) {
      return html`<div class="summary-row"><span style="color:#888">${this._pendingShort(d)}</span></div>`;
    }
    const { stats } = d;
    return html`
      <div class="summary-row">
        <span class="summary-metric">
          <span class="label">Avg error:</span>
          <span class="value">±${stats.mae}%</span>
        </span>
        <span class="summary-metric">
          <span class="label">Correct calls:</span>
          <span class="value">${stats.correct_call_pct}%</span>
        </span>
        <span class="summary-metric">
          <span class="label">Comparisons:</span>
          <span class="value">${stats.count}</span>
        </span>
      </div>
    `;
  }

  renderContent() {
    const d = this._data;
    if (!d || d.rows.length === 0) {
      return html`
        <div class="no-data">
          <div style="font-size:2rem; margin-bottom:8px">📊</div>
          <div>No comparisons yet.</div>
          <div style="margin-top:6px; color:#666; font-size:0.8rem">
            ${this._pendingLong(d)}
          </div>
        </div>
      `;
    }

    const { rows, stats } = d;

    return html`
      <div class="stats-row">
        <div class="stat-box">
          <div class="stat-value">±${stats.mae}%</div>
          <div class="stat-label">Mean error</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${stats.correct_call_pct}%</div>
          <div class="stat-label">Correct calls</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${stats.count}</div>
          <div class="stat-label">Comparisons</div>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date (UTC)</th>
              <th>Hour</th>
              <th>Predicted</th>
              <th>Actual (ERA5)</th>
              <th>Diff</th>
              <th class="bar-cell"></th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => this.renderRow(r))}
          </tbody>
        </table>
      </div>
    `;
  }

  renderRow(r) {
    const dt = new Date(r.target_time * 1000);
    const dateStr = dt.toLocaleDateString('en-CH', { month: 'short', day: 'numeric' });
    const hourStr = dt.getUTCHours().toString().padStart(2, '0') + ':00';
    const diff = r.diff;
    const diffClass = Math.abs(diff) <= 10 ? 'diff-ok' : diff > 0 ? 'diff-pos' : 'diff-neg';
    const diffStr = diff > 0 ? `+${diff}%` : `${diff}%`;

    return html`
      <tr>
        <td>${dateStr}</td>
        <td>${hourStr}</td>
        <td>${r.predicted_clouds}%</td>
        <td>${r.actual_clouds}%</td>
        <td class="${diffClass}">${diffStr}</td>
        <td class="bar-cell">
          <div class="bar-wrap">
            <div class="bar-bg">
              <div class="bar-predicted" style="width:${r.predicted_clouds}%"></div>
              <div class="bar-actual" style="left:${r.actual_clouds}%"></div>
            </div>
          </div>
        </td>
      </tr>
    `;
  }

  _fmtDate(ts) {
    return new Date(ts * 1000).toLocaleString('en-CH', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  }

  _pendingShort(d) {
    const p = d?.pending;
    if (!p || p.count === 0) return 'No forecasts logged for this location yet';
    return `${p.count} hours logged — first comparison ${this._fmtDate(p.expected_at)}`;
  }

  _pendingLong(d) {
    const p = d?.pending;
    if (!p || p.count === 0) {
      return html`No forecasts have been logged for this location yet. Save it as a location
        (logged every evening) or open the hourly forecast here once; comparisons follow
        about 5 days after the forecast night.`;
    }
    return html`${p.count} forecast hours logged since
      <strong style="color:#aaa">${this._fmtDate(p.first_target_time)}</strong>.
      ERA5 actuals lag about 5 days and are fetched daily at 06:00 UTC.<br>
      First comparison expected
      <strong style="color:#aaa">${this._fmtDate(p.expected_at)}</strong>${p.overdue
        ? html` <span style="color:#e9a545">(overdue: ERA5 data may be delayed)</span>` : ''}.`;
  }
}

customElements.define('forecast-accuracy-card', ForecastAccuracyCard);
