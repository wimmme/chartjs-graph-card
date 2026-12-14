/*!
 * Parts of chartjs-graph-card are derived from apexcharts-card v2.2.3
 * (https://github.com/RomRider/apexcharts-card), used under the MIT License:
 *
 * MIT License
 *
 * Copyright (c) 2020 Jérôme Wiedemann
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
// chartjs-graph-card — Home Assistant time-series card on Chart.js (MIT).
// Reads the apexcharts-card configuration schema, so an existing card only needs
// `type: custom:chartjs-graph-card`. Native Chart.js options go in `chartjs_options`.
import {
  Chart,
  LineController,
  BarController,
  LineElement,
  BarElement,
  PointElement,
  LinearScale,
  LogarithmicScale,
  TimeScale,
  Filler,
  Tooltip,
  Legend,
  Decimation,
} from 'chart.js';
import { DoughnutController, PieController, PolarAreaController, RadarController, ArcElement, RadialLinearScale } from 'chart.js';
import 'chartjs-adapter-moment';
import moment from 'moment';
import parseDuration from 'parse-duration';
import zoomPlugin from 'chartjs-plugin-zoom';
import DataLabels from 'chartjs-plugin-datalabels';

Chart.register(
  zoomPlugin, LineController, BarController, DoughnutController, PieController, PolarAreaController, RadarController,
  LineElement, BarElement, ArcElement, PointElement,
  LinearScale, LogarithmicScale, TimeScale, RadialLinearScale, Filler, Tooltip, Legend, Decimation,
);
// datalabels is registered but opt-in: off unless a series enables show.datalabels.
Chart.register(DataLabels);
Chart.defaults.plugins.datalabels = { ...(Chart.defaults.plugins.datalabels || {}), display: false };

const VERSION = '1.0.3';
const CARD = 'chartjs-graph-card';

const DEFAULT_COLORS = [
  'var(--accent-color)', '#3498db', '#e74c3c', '#9b59b6', '#f1c40f', '#2ecc71',
  '#1abc9c', '#34495e', '#e67e22', '#7f8c8d', '#27ae60', '#2980b9', '#8e44ad',
];
const DEFAULT_AREA_OPACITY = 0.7;
const DEFAULT_FLOAT_PRECISION = 1;
const HOUR_24 = 24 * 3600 * 1000;
const MIN_HISTORY_REFETCH_MS = 5000;
const MIN_STATISTICS_REFETCH_MS = 60000;

// ---------- helpers ----------

// apexcharts-card `color_threshold`: pick the colour of the highest threshold whose
// `value` is <= the data point's value. Below the first threshold → the series colour.
// `thresholds` is pre-sorted ascending by value in setConfig.
function colorAt(thresholds, v, base) {
  if (v === null || v === undefined || Number.isNaN(v)) return base;
  // Below the lowest threshold apexcharts-card keeps the lowest threshold's colour.
  let col = thresholds.length ? thresholds[0].color : base;
  for (const t of thresholds) {
    if (v >= t.value) col = t.color;
    else break;
  }
  return col;
}

// Read the numeric y-value out of a Chart.js scriptable context (bar/point).
function ctxY(ctx) {
  const p = ctx.parsed;
  if (p && typeof p === 'object' && p.y !== undefined) return p.y;
  if (typeof p === 'number') return p;
  const r = ctx.raw;
  if (Array.isArray(r)) return r[1];
  if (r && typeof r === 'object') return r.y;
  return undefined;
}
const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
function mergeDeep(target, ...sources) {
  for (const src of sources) {
    if (!isObj(src)) continue;
    for (const [k, v] of Object.entries(src)) {
      if (isObj(v)) target[k] = mergeDeep(isObj(target[k]) ? target[k] : {}, v);
      else target[k] = v;
    }
  }
  return target;
}
function duration(value, what) {
  const ms = parseDuration(String(value));
  if (ms === null || ms === undefined || Number.isNaN(ms)) throw new Error(`'${what}': bad duration '${value}'`);
  return ms;
}

// Config merge for config_templates: like mergeDeep but merges arrays index-wise
// (so a template's series[0] merges into the card's series[0]), matching apexcharts-card.
function mergeCfg(target, source) {
  if (!isObj(target) || !isObj(source)) {
    if (Array.isArray(target) && Array.isArray(source)) {
      const out = target.slice();
      source.forEach((v, i) => { out[i] = mergeCfg(out[i], v); });
      return out;
    }
    return source === undefined ? target : source;
  }
  const out = { ...target };
  for (const [k, v] of Object.entries(source)) out[k] = mergeCfg(out[k], v);
  return out;
}

// Walk the HA DOM to the Lovelace controller, where config_templates live
// (ll.config.chartjs_graph_card_templates, or apexcharts_card_templates for drop-in configs).
function getLovelace() {
  let root = document.querySelector('home-assistant');
  root = root && root.shadowRoot;
  root = root && root.querySelector('home-assistant-main');
  root = root && root.shadowRoot;
  root = root && root.querySelector('app-drawer-layout partial-panel-resolver, ha-drawer partial-panel-resolver');
  root = (root && root.shadowRoot) || root;
  root = root && root.querySelector('ha-panel-lovelace');
  root = root && root.shadowRoot;
  root = root && root.querySelector('hui-root');
  return root ? root.lovelace : null;
}
function mergeConfigTemplates(config) {
  let tpls = config.config_templates;
  if (!tpls) return config;
  tpls = Array.isArray(tpls) ? tpls : [tpls];
  const ll = getLovelace();
  const store = ll?.config?.chartjs_graph_card_templates || ll?.config?.apexcharts_card_templates;
  let result = {};
  for (const name of tpls) {
    if (!store?.[name]) throw new Error(`${CARD}: config template '${name}' is missing from your Lovelace config`);
    result = mergeCfg(result, mergeConfigTemplates(JSON.parse(JSON.stringify(store[name]))));
  }
  return mergeCfg(result, config);
}

// Interpolate between two colours (resolved to #rrggbb) by factor 0..1.
function toHex(color, el) {
  _ctx2d ||= document.createElement('canvas').getContext('2d');
  _ctx2d.fillStyle = '#000';
  _ctx2d.fillStyle = toRgba(color, el);
  const v = _ctx2d.fillStyle;
  if (v.startsWith('#')) return v;
  const m = v.match(/(\d+(\.\d+)?)/g);
  if (!m) return '#888888';
  return '#' + [0, 1, 2].map((i) => Math.round(+m[i]).toString(16).padStart(2, '0')).join('');
}
function interpolateColor(a, b, factor, el) {
  const ah = parseInt(toHex(a, el).slice(1), 16);
  const bh = parseInt(toHex(b, el).slice(1), 16);
  const ar = ah >> 16, ag = (ah >> 8) & 255, ab = ah & 255;
  const br = bh >> 16, bg = (bh >> 8) & 255, bb = bh & 255;
  const r = Math.round(ar + factor * (br - ar));
  const g = Math.round(ag + factor * (bg - ag));
  const bl = Math.round(ab + factor * (bb - ab));
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

// Resolve CSS variables / named colours to an rgb() string the canvas understands.
let _ctx2d;
function toRgba(color, el, alpha) {
  let c = color;
  if (typeof c === 'string' && c.startsWith('var(')) {
    const name = c.slice(4, -1).split(',')[0].trim();
    c = getComputedStyle(el).getPropertyValue(name).trim() || c.slice(4, -1).split(',')[1]?.trim() || '#888';
  }
  if (alpha === undefined || alpha >= 1) return c;
  _ctx2d ||= document.createElement('canvas').getContext('2d');
  _ctx2d.fillStyle = '#000';
  _ctx2d.fillStyle = c;
  const v = _ctx2d.fillStyle; // #rrggbb or rgba(...)
  if (v.startsWith('#')) {
    const n = parseInt(v.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }
  return v.replace(/rgba?\(([^,]+),([^,]+),([^,)]+).*\)/, `rgba($1,$2,$3, ${alpha})`);
}
function contrastText(rgb) {
  _ctx2d ||= document.createElement('canvas').getContext('2d');
  _ctx2d.fillStyle = rgb;
  const v = _ctx2d.fillStyle;
  if (!v.startsWith('#')) return '#fff';
  const n = parseInt(v.slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? '#000' : '#fff';
}
function formatNumber(value, hass, precision) {
  if (value === null || value === undefined) return null;
  let v = value;
  if (typeof v === 'string') {
    v = parseFloat(v);
    if (Number.isNaN(v)) return value;
  }
  const lang = hass?.locale?.language || hass?.language || navigator.language;
  const fmt = hass?.locale?.number_format;
  let locale = lang;
  if (fmt === 'comma_decimal') locale = 'en-US';
  else if (fmt === 'decimal_comma') locale = 'de';
  else if (fmt === 'space_comma') locale = 'fr';
  else if (fmt === 'none') locale = undefined;
  try {
    return new Intl.NumberFormat(locale, {
      maximumFractionDigits: precision === undefined ? DEFAULT_FLOAT_PRECISION : precision,
      useGrouping: fmt !== 'none',
    }).format(v);
  } catch (e) {
    return v.toFixed(precision ?? DEFAULT_FLOAT_PRECISION);
  }
}
// Axis labels like apexcharts: fixed decimals, no thousands grouping.
function formatAxis(v, hass, decimals) {
  const d = decimals ?? DEFAULT_FLOAT_PRECISION;
  const fmt = hass?.locale?.number_format;
  const locale = fmt === 'decimal_comma' ? 'de' : fmt === 'space_comma' ? 'fr' : fmt === 'comma_decimal' ? 'en-US' : hass?.locale?.language || 'en';
  try {
    return new Intl.NumberFormat(locale, { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false }).format(v);
  } catch (e) {
    return Number(v).toFixed(d);
  }
}
// When min/max are forced to values off the "nice" grid, Chart.js adds them as extra, crowded
// ticks. apexcharts instead divides the range evenly: do the same (4 intervals).
function apexTicks(scale) {
  const t = scale.ticks;
  if (t.length < 3) return;
  const step = t[2].value - t[1].value;
  const first = t[1].value - t[0].value;
  const last = t[t.length - 1].value - t[t.length - 2].value;
  if (first > step * 0.999 && last > step * 0.999) return;
  const { min, max } = scale;
  const n = 4;
  scale.ticks = Array.from({ length: n + 1 }, (_, i) => ({ value: min + ((max - min) * i) / n }));
}
// Pretty-print a numeric value interpreted as a quantity of `unit` time (show.as_duration).
function prettyDuration(value, unit) {
  const mult = { millisecond: 1, second: 1000, minute: 60000, hour: 3600000, day: 86400000, week: 604800000, month: 2592000000, year: 31536000000 };
  const n = Number(value);
  if (!Number.isFinite(n)) return 'N/A';
  let ms = Math.abs(n) * (mult[unit] || 1);
  const sign = n < 0 ? '-' : '';
  const d = Math.floor(ms / 86400000); ms %= 86400000;
  const h = Math.floor(ms / 3600000); ms %= 3600000;
  const m = Math.floor(ms / 60000); ms %= 60000;
  const s = Math.floor(ms / 1000);
  const comps = [[d, 'd'], [h, 'h'], [m, 'm'], [s, 's']];
  let first = -1;
  let last = -1;
  comps.forEach(([val], i) => { if (val > 0) { if (first < 0) first = i; last = i; } });
  if (first < 0) return `${sign}0s`;
  const parts = [];
  for (let i = first; i <= last && parts.length < 3; i += 1) parts.push(comps[i][0] + comps[i][1]);
  return sign + parts.join(' ');
}
// Language for Intl date formatting: the config `locale` wins (apexcharts-card parity,
// getLang = config.locale || hass.language), then the HA profile language, then the browser.
function getLang(hass, config) {
  return config?.locale || hass?.locale?.language || hass?.language || navigator.language;
}
function use12h(hass, config) {
  if (config.hours_12 !== undefined) return config.hours_12;
  const tf = hass?.locale?.time_format;
  if (tf === '12') return true;
  if (tf === '24') return false;
  const lang = getLang(hass, config);
  try {
    return new Intl.DateTimeFormat(lang, { hour: 'numeric' }).resolvedOptions().hour12 === true;
  } catch (e) {
    return false;
  }
}

// The HA server timezone's UTC offset (ms) at a given instant, via Intl (no moment-timezone dep).
function tzOffsetMs(tz, when) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const m = {};
  for (const p of dtf.formatToParts(new Date(when))) m[p.type] = p.value;
  const asUTC = Date.UTC(+m.year, +m.month - 1, +m.day, +m.hour, +m.minute, +m.second);
  return asUTC - Math.floor(when / 1000) * 1000;
}
// Amount (ms) to ADD to real timestamps so browser-local formatting renders the HA server's
// wall-clock time. Only non-zero when the user's HA profile uses "server" time. Mirrors
// apexcharts-card's serverTimeOffset (there subtracted; here the sign is folded to an add).
function serverTzShift(hass) {
  if (hass?.locale?.time_zone !== 'server') return 0;
  const tz = hass?.config?.time_zone;
  if (!tz) return 0;
  const now = Date.now();
  try {
    const browserOff = -new Date(now).getTimezoneOffset() * 60000;
    return tzOffsetMs(tz, now) - browserOff;
  } catch (e) {
    return 0;
  }
}

// ---------- history cache (apexcharts-card `cache`, default on; statistics never cached) ----------
// Persist a series' fetched raw history so that after a page reload the card primes from storage
// and only fetches the delta since `lastEnd`, instead of the whole span. Best-effort: any storage
// error (unavailable, quota) is swallowed and the card keeps working from memory.
const CACHE_PREFIX = 'chartjs-graph-card.cache.v2';
try {
  // Entries from older versions are never read again; free the space.
  Object.keys(window.localStorage)
    .filter((k) => k.startsWith('chartjs-graph-card.cache.') && !k.startsWith(`${CACHE_PREFIX}:`))
    .forEach((k) => window.localStorage.removeItem(k));
} catch (e) {
  // storage unavailable
}
function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
function cacheRead(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}
function cacheWrite(key, value) {
  try {
    const s = JSON.stringify(value);
    if (s.length > 500000) return; // ~500 KB/series cap — keep it in memory, don't blow the quota
    window.localStorage.setItem(key, s);
  } catch (e) {
    // storage full / disabled → best-effort, skip silently
  }
}

// ---------- one series: data loading + aggregation (derived from apexcharts-card GraphEntry) ----------
class Series {
  constructor(index, cfg, cacheOn, rangeSig) {
    this.index = index;
    this.cfg = cfg;
    this.raw = []; // [ts, value][] raw history / statistics / generated
    this.band = null; // [ts, min, max][] for statistics min/max band (show.band)
    this.points = []; // computed (grouped) points
    this.lastFetch = 0;
    // `raw` holds the complete history between lastStart and lastEnd
    this.lastStart = 0;
    this.lastEnd = 0;
    this.groupMs = duration(cfg.group_by.duration, `series[${index}].group_by.duration`);
    // Caching applies to plain state history only (apexcharts-card disables it for statistics
    // and there is nothing to persist for a data_generator). The key folds in every attribute
    // that changes how a raw point is produced, plus the time range (graph_span, span and the
    // series offset), so cards or series showing another range never share a cache.
    this._cacheKey = null;
    if (cacheOn && cfg.entity && !cfg.statistics && !cfg.data_generator) {
      const sig = [rangeSig, cfg._offset, cfg.entity, cfg.attribute || '', cfg.fill_raw, cfg.transform ? `T${hashStr(cfg.transform)}` : ''].join('|');
      this._cacheKey = `${CACHE_PREFIX}:${sig}`;
      const cached = cacheRead(this._cacheKey);
      if (cached && Array.isArray(cached.raw) && cached.raw.length) {
        this.raw = cached.raw;
        this.lastStart = cached.start ?? Infinity;
        this.lastEnd = cached.lastEnd || 0;
        this.lastFetch = cached.lastFetch || 0;
      }
    }
  }

  get lastState() {
    return this.points.length ? this.points[this.points.length - 1][1] : null;
  }

  nowValue(now, before) {
    const h = this.points;
    const i = h.findIndex((p, idx) => {
      if (!before && p[0] > now) return true;
      if (before && p[0] < now && h[idx + 1] && h[idx + 1][0] > now) return true;
      return false;
    });
    return i === -1 ? null : h[i][1];
  }

  minMax(start, end) {
    const h = this.points;
    if (!h.length) return undefined;
    let from = start;
    const firstIn = h.findIndex((p) => p[0] >= start) - 1;
    if (firstIn >= 0) from = h[firstIn][0];
    let min = null;
    let max = null;
    for (const [t, v] of h) {
      if (v === null || t < from || t > end) continue;
      if (min === null || v < min) min = v;
      if (max === null || v > max) max = v;
    }
    return { min, max };
  }

  // Min/max point WITH its timestamp, for the `show.extremas` markers.
  minMaxWithTimestamp(start, end) {
    const h = this.points;
    let min = [0, null];
    let max = [0, null];
    for (const [t, v] of h) {
      if (v === null || t < start || t > end) continue;
      if (min[1] === null || v < min[1]) min = [t, v];
      if (max[1] === null || v > max[1]) max = [t, v];
    }
    return { min, max };
  }

  _parse(value, item, last) {
    let v = value;
    if (this.cfg.transform) {
      v = new Function('x', 'hass', 'entity', `'use strict'; ${this.cfg.transform}`).call(this, v, this.hass, item);
    }
    let n = parseFloat(v);
    n = Number.isNaN(n) ? null : n;
    if (n === null) {
      if (this.cfg.fill_raw === 'zero') n = 0;
      else if (this.cfg.fill_raw === 'last') n = last.v;
    } else last.v = n;
    return n;
  }

  async update(hass, start, end, force) {
    this.hass = hass;
    const cfg = this.cfg;
    const entity = hass.states[cfg.entity];
    let startHistory = start.getTime();
    if (cfg.group_by.func !== 'raw') {
      const range = end.getTime() - start.getTime();
      const n = Math.floor(range / this.groupMs) + (range % this.groupMs > 0 ? 1 : 0);
      startHistory = end.getTime() - (n + 1) * this.groupMs;
    }

    if (cfg.data_generator) {
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
      try {
        const fn = new AsyncFunction('entity', 'start', 'end', 'hass', 'moment', `'use strict'; ${cfg.data_generator}`);
        const data = await fn(entity, start, end, hass, moment);
        this.raw = (data || []).map(([t, v]) => [new Date(t).getTime(), v === null || v === undefined ? null : Number(v)]);
      } catch (e) {
        // When the entity is temporarily unavailable/unknown (e.g. its integration is
        // reloading or offline), its attributes are gone, so a generator that reads them
        // throws. That is a transient data gap, not a config error: keep the last data and
        // render on, instead of replacing the chart with a red error (apexcharts-card would
        // surface it). A generator that throws while the entity IS available is a real error
        // and is still reported, so broken generators stay debuggable.
        const st = entity?.state;
        if (entity && st !== 'unavailable' && st !== 'unknown') {
          const f = cfg.data_generator.trim();
          throw new Error(`${e.name}: ${e.message} in '${f.length > 100 ? f.slice(0, 98) + '...' : f}'`);
        }
      }
    } else if (cfg.statistics) {
      if (!force && Date.now() - this.lastFetch < MIN_STATISTICS_REFETCH_MS && this.lastEnd === end.getTime()) {
        // keep data
      } else {
        const st = cfg.statistics;
        const period = st.period || 'hour';
        const wantBand = !!cfg.show?.band;
        const mainType = st.type || 'mean';
        const types = wantBand ? [...new Set([mainType, 'min', 'max'])] : [mainType];
        const res = await hass.callWS({
          type: 'recorder/statistics_during_period',
          start_time: new Date(startHistory).toISOString(),
          end_time: end.toISOString(),
          statistic_ids: [cfg.entity],
          period,
          types,
        });
        const half = { '5minute': 150000, hour: 1800000, day: 43200000, week: 259200000, month: 1296000000 }[period] ?? 1800000;
        const last = { v: null };
        const rows = res?.[cfg.entity] || [];
        const mapped = rows.map((item) => {
          const s = typeof item.start === 'number' ? item.start : new Date(item.start).getTime();
          const e = typeof item.end === 'number' ? item.end : new Date(item.end).getTime();
          const t = !st.align || st.align === 'middle' ? s + half : st.align === 'start' ? s : e;
          return { t, item };
        });
        this.raw = mapped.map(({ t, item }) => [t, this._parse(item[mainType], item, last)]);
        this.band = wantBand
          ? mapped.map(({ t, item }) => [t, item.min == null ? null : Number(item.min), item.max == null ? null : Number(item.max)])
          : null;
        this.lastFetch = Date.now();
        this.lastEnd = end.getTime();
      }
    } else {
      // Incremental state history: only fetch what is new since the last fetch. `raw`/`lastEnd`
      // may have been primed from the browser cache, so a reload appends the delta too. `force`
      // only bypasses the refetch throttle here — a full refetch is forced via lastFetch = 0.
      const keepFrom = startHistory - 1;
      const canAppend = this.raw.length && this.lastFetch && this.lastStart <= keepFrom && this.lastEnd >= keepFrom;
      if (canAppend && !force && Date.now() - this.lastFetch < MIN_HISTORY_REFETCH_MS) {
        // throttled
      } else {
        // Continue from the last known point instead of lastEnd: the recorder writes with a delay,
        // so states from just before the previous fetch may only show up now.
        const from = canAppend ? Math.max(keepFrom, this.raw[this.raw.length - 1][0]) : keepFrom;
        const fetchedAt = Date.now();
        const needAttrs = !!cfg.attribute;
        const res = await hass.callWS({
          type: 'history/history_during_period',
          start_time: new Date(from).toISOString(),
          end_time: end.toISOString(),
          entity_ids: [cfg.entity],
          minimal_response: !needAttrs && !cfg.transform,
          no_attributes: !needAttrs && !cfg.transform,
          significant_changes_only: false,
          include_start_time_state: !canAppend,
        });
        const rows = res?.[cfg.entity] || [];
        const last = { v: this.raw.length ? this.raw[this.raw.length - 1][1] : null };
        let attrs = {};
        const pts = rows.map((r) => {
          if (r.a) attrs = r.a;
          const tu = (r.lu ?? r.lc) * 1000;
          const tc = (r.lc ?? r.lu) * 1000;
          const item = { entity_id: cfg.entity, state: r.s, attributes: attrs, last_changed: new Date(tc).toISOString(), last_updated: new Date(tu).toISOString() };
          const value = cfg.attribute ? attrs?.[cfg.attribute] : r.s;
          return [cfg.attribute ? tu : tc, this._parse(value, item, last)];
        });
        if (canAppend) {
          const lastT = this.raw[this.raw.length - 1][0];
          this.raw.push(...pts.filter((p) => p[0] > lastT));
          const firstKeep = this.raw.findIndex((p) => p[0] >= keepFrom);
          if (firstKeep > 1) this.raw = this.raw.slice(firstKeep - 1);
        } else this.raw = pts;
        this.lastFetch = Date.now();
        this.lastStart = keepFrom;
        this.lastEnd = Math.min(end.getTime(), fetchedAt); // the span may end in the future
        if (this._cacheKey) cacheWrite(this._cacheKey, { raw: this.raw, start: this.lastStart, lastEnd: this.lastEnd, lastFetch: this.lastFetch });
      }
    }

    if (cfg.group_by.func !== 'raw') {
      const res = this._bucket(startHistory, end.getTime());
      if ([undefined, 'line', 'area'].includes(cfg.type)) while (res.length && res[0][1] === null) res.shift();
      this.points = res;
    } else {
      // keep one point before the range so lines start at the left edge
      const firstIn = this.raw.findIndex((p) => p[0] >= start.getTime());
      if (firstIn > 0) this.points = this.raw.slice(firstIn - 1);
      else if (firstIn === -1 && this.raw.length) this.points = this.raw.slice(-1);
      else this.points = this.raw.slice();
    }
  }

  _bucket(from, to) {
    const step = this.groupMs;
    const ts = [];
    for (let t = to; t >= from; t -= step) ts.push(t);
    ts.reverse();
    const buckets = ts.map((t) => ({ t, data: [] }));
    let bi = 1;
    for (const p of this.raw) {
      while (bi < buckets.length && p[0] >= buckets[bi].t) bi++;
      if (bi < buckets.length && p[0] >= buckets[bi - 1].t) buckets[bi - 1].data.push(p);
    }
    const fill = this.cfg.group_by.fill;
    const now = Date.now();
    let lastNonNull = null;
    buckets.forEach((b, i) => {
      if (!b.data.length) {
        if (fill === 'last' && (b.t <= now || this.cfg.data_generator)) b.data[0] = [b.t, lastNonNull];
        else if (fill === 'zero' && (b.t <= now || this.cfg.data_generator)) b.data[0] = [b.t, 0];
        else if (fill === 'null') b.data[0] = [b.t, null];
      } else lastNonNull = b.data[b.data.length - 1][1];
      if (this.cfg.group_by.start_with_last) {
        if (i > 0) {
          if (!b.data.length || b.data[0][0] !== b.t) {
            const prev = buckets[i - 1].data;
            if (prev.length) b.data.unshift([b.t, prev[prev.length - 1][1]]);
          }
        } else {
          const after = this.raw.findIndex((p) => p[0] > b.t);
          if (after > 0) b.data.unshift([b.t, this.raw[after - 1][1]]);
        }
      }
    });
    buckets.shift();
    buckets.pop();
    while (buckets.length && (!buckets[buckets.length - 1].data.length || (buckets[buckets.length - 1].data.length === 1 && buckets[buckets.length - 1].data[0][1] === null))) buckets.pop();
    const f = AGG[this.cfg.group_by.func];
    return buckets.map((b) => [b.t, f(b.data)]);
  }
}

const nn = (items) => items.filter((i) => i[1] !== null);
const AGG = {
  sum: (items) => {
    if (!items.length) return 0;
    let li = 0;
    return items.reduce((s, e, i) => {
      if (e[1] === null) return s + (items[li][1] ?? 0);
      li = i;
      return s + e[1];
    }, 0);
  },
  avg: (items) => {
    const a = nn(items);
    return a.length ? AGG.sum(a) / a.length : null;
  },
  min: (items) => {
    const a = nn(items);
    return a.length ? Math.min(...a.map((i) => i[1])) : null;
  },
  max: (items) => {
    const a = nn(items);
    return a.length ? Math.max(...a.map((i) => i[1])) : null;
  },
  last: (items) => (items.length ? items[items.length - 1][1] : null),
  first: (items) => (items.length ? items[0][1] : null),
  median: (items) => {
    const a = nn(items).map((i) => i[1]).sort((x, y) => x - y);
    if (!a.length) return null;
    const mid = Math.floor((a.length - 1) / 2);
    return a.length % 2 ? a[mid] : (a[mid] + a[mid + 1]) / 2;
  },
  delta: (items) => {
    const mx = AGG.max(items);
    const mn = AGG.min(items);
    return mx === null || mn === null ? null : mx - mn;
  },
  diff: (items) => {
    const a = nn(items);
    return a.length ? a[a.length - 1][1] - a[0][1] : null;
  },
};

// ---------- y-axis min/max syntax: number | 'auto' | '~soft' | '|absolute offset|' ----------
function minMaxType(value) {
  if (typeof value === 'number') return [value, 'fixed'];
  if (value === undefined || value === 'auto') return [undefined, 'auto'];
  const m = String(value).match(/[+-]?\d+(\.\d+)?/g);
  if (!m || m.length !== 1) throw new Error(`Bad yaxis min/max format: ${value}`);
  const f = parseFloat(m[0]);
  if (value.startsWith('~')) return [f, 'soft'];
  if (value.startsWith('|') && value.endsWith('|')) return [f, 'absolute'];
  throw new Error(`Bad yaxis min/max format: ${value}`);
}
function applyMinMax(isMin, value, conf, type) {
  if (type === 'soft') return (isMin && value > conf) || (!isMin && value < conf) ? conf : value;
  if (type === 'absolute') return value + conf;
  return value;
}

// ---------- "now" marker plugin (dashed line + vertical label, like apexcharts) ----------
const nowPlugin = {
  id: 'cgcNow',
  afterDatasetsDraw(chart, _args, opts) {
    if (!opts || !opts.show) return;
    const x = chart.scales.x.getPixelForValue(Date.now() + (opts.shift || 0));
    const { top, bottom, left, right } = chart.chartArea;
    if (x < left || x > right) return;
    const ctx = chart.ctx;
    ctx.save();
    ctx.strokeStyle = opts.color;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    if (opts.label) {
      ctx.setLineDash([]);
      ctx.font = '11px var(--ha-font-family-body, Roboto, sans-serif)';
      const w = ctx.measureText(opts.label).width + 8;
      ctx.translate(x, top);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = opts.color;
      ctx.fillRect(-w, -8, w, 16);
      ctx.fillStyle = opts.textColor;
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.label, -w + 4, 0);
    }
    ctx.restore();
  },
};

// ---------- extremas plugin: min/max markers + value labels per series (show.extremas) ----------
const extremasPlugin = {
  id: 'cgcExtremas',
  afterDatasetsDraw(chart, _args, opts) {
    const pts = opts?.points;
    if (!pts || !pts.length) return;
    const ctx = chart.ctx;
    const { top, bottom, left, right } = chart.chartArea;
    ctx.save();
    ctx.font = '11px var(--ha-font-family-body, Roboto, sans-serif)';
    ctx.textBaseline = 'middle';
    for (const p of pts) {
      const scale = chart.scales[p.yKey] || chart.scales.y;
      const x = chart.scales.x.getPixelForValue(p.x);
      const y = scale.getPixelForValue(p.y);
      if (x < left || x > right || y < top || y > bottom) continue;
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, 2 * Math.PI);
      ctx.fillStyle = p.color;
      ctx.fill();
      const w = ctx.measureText(p.text).width + 8;
      const above = p.isMax;
      const bx = Math.min(Math.max(x - w / 2, left), right - w);
      const by = above ? y - 20 : y + 6;
      ctx.fillStyle = p.color;
      ctx.fillRect(bx, by, w, 14);
      ctx.fillStyle = p.textColor;
      ctx.textAlign = 'left';
      ctx.fillText(p.text, bx + 4, by + 7);
    }
    ctx.restore();
  },
};

// ---------- statistics min/max band (shaded envelope behind a mean line) ----------
const bandPlugin = {
  id: 'cgcBand',
  beforeDatasetsDraw(chart, _args, opts) {
    const series = opts?.series;
    if (!series || !series.length) return;
    const xs = chart.scales.x;
    const { left, right, top, bottom } = chart.chartArea;
    const ctx = chart.ctx;
    series.forEach((b) => {
      const ys = chart.scales[b.yKey];
      if (!ys || !b.points || b.points.length < 2) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();
      ctx.beginPath();
      b.points.forEach(([x, , mx], i) => {
        const px = xs.getPixelForValue(x);
        const py = ys.getPixelForValue(mx);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      for (let i = b.points.length - 1; i >= 0; i -= 1) {
        const [x, mn] = b.points[i];
        ctx.lineTo(xs.getPixelForValue(x), ys.getPixelForValue(mn));
      }
      ctx.closePath();
      ctx.fillStyle = b.color;
      ctx.fill();
      ctx.restore();
    });
  },
};

// ---------- annotations: threshold lines + shaded zones (native extra, not in apexcharts-card) ----------
// Items are resolved in _update (axis key + display-space values). A `box` fills behind the data,
// a `line` is stroked on top with an optional label. Modelled on chartjs-plugin-annotation's
// line/box types but drawn locally so the card ships no extra dependency.
const annoPlugin = {
  id: 'cgcAnno',
  beforeDatasetsDraw(chart, _args, opts) {
    const items = opts?.items;
    if (!items || !items.length) return;
    const ctx = chart.ctx;
    const { left, right, top, bottom } = chart.chartArea;
    items.filter((a) => a.kind === 'box').forEach((a) => {
      const sc = chart.scales[a.axis];
      if (!sc) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();
      ctx.fillStyle = a.color;
      if (a.axis === 'x') {
        const p1 = sc.getPixelForValue(a.from);
        const p2 = sc.getPixelForValue(a.to);
        ctx.fillRect(Math.min(p1, p2), top, Math.abs(p2 - p1), bottom - top);
      } else {
        const p1 = sc.getPixelForValue(a.from);
        const p2 = sc.getPixelForValue(a.to);
        ctx.fillRect(left, Math.min(p1, p2), right - left, Math.abs(p2 - p1));
      }
      ctx.restore();
    });
  },
  afterDatasetsDraw(chart, _args, opts) {
    const items = opts?.items;
    if (!items || !items.length) return;
    const ctx = chart.ctx;
    const { left, right, top, bottom } = chart.chartArea;
    ctx.save();
    ctx.font = '11px var(--ha-font-family-body, Roboto, sans-serif)';
    ctx.textBaseline = 'middle';
    items.filter((a) => a.kind === 'line').forEach((a) => {
      const sc = chart.scales[a.axis];
      if (!sc) return;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = a.width || 1.5;
      ctx.setLineDash(a.dash || []);
      ctx.beginPath();
      if (a.axis === 'x') {
        const x = sc.getPixelForValue(a.v);
        if (x < left || x > right) return;
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
      } else {
        const y = sc.getPixelForValue(a.v);
        if (y < top || y > bottom) return;
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (a.label) {
        const w = ctx.measureText(a.label).width + 8;
        let bx;
        let by;
        if (a.axis === 'x') { bx = Math.min(sc.getPixelForValue(a.v) + 3, right - w); by = top + 8; }
        else { bx = right - w - 2; by = Math.max(top + 8, sc.getPixelForValue(a.v) - 9); }
        ctx.fillStyle = a.color;
        ctx.fillRect(bx, by, w, 15);
        ctx.fillStyle = a.textColor;
        ctx.textAlign = 'left';
        ctx.fillText(a.label, bx + 4, by + 8);
      }
    });
    ctx.restore();
  },
};

// ---------- brush selection overlay (drawn on the mini brush chart) ----------
const brushSelectPlugin = {
  id: 'cgcBrushSel',
  afterDatasetsDraw(chart, _args, opts) {
    if (!opts || opts.min == null || opts.max == null) return;
    const xs = chart.scales.x;
    const { top, bottom, left, right } = chart.chartArea;
    const x1 = Math.max(left, Math.min(right, xs.getPixelForValue(opts.min)));
    const x2 = Math.max(left, Math.min(right, xs.getPixelForValue(opts.max)));
    const ctx = chart.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(127,127,127,0.38)';
    ctx.fillRect(left, top, x1 - left, bottom - top);
    ctx.fillRect(x2, top, right - x2, bottom - top);
    ctx.strokeStyle = opts.color;
    ctx.lineWidth = 1;
    ctx.strokeRect(x1, top, Math.max(1, x2 - x1), bottom - top);
    ctx.fillStyle = opts.color;
    ctx.fillRect(x1 - 1, top, 2, bottom - top);
    ctx.fillRect(x2 - 1, top, 2, bottom - top);
    ctx.restore();
  },
};

// ---------- the card ----------
class ChartjsGraphCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._headerState = [];
    this._updating = false;
    this._pending = false;
  }

  static getStubConfig() {
    return { graph_span: '24h', header: { show: true, title: 'Graph' }, series: [{ entity: 'sun.sun', attribute: 'elevation' }] };
  }

  setConfig(config) {
    let c = JSON.parse(JSON.stringify(config));
    if (c.config_templates) c = mergeConfigTemplates(c);
    if (c.entities && !c.series) c.series = c.entities;
    if (!Array.isArray(c.series) || !c.series.length) throw new Error(`${CARD}: 'series' is required`);
    if (c.all_series_config) c.series = c.series.map((s) => mergeDeep(JSON.parse(JSON.stringify(c.all_series_config)), s));
    if (c.span?.start && c.span?.end) throw new Error(`span: Only one of 'start' or 'end' is allowed.`);
    this._graphSpan = duration(c.graph_span || '24h', 'graph_span');
    this._offset = c.span?.offset ? duration(c.span.offset, 'span.offset') : 0;
    this._interval = c.update_interval ? duration(c.update_interval, 'update_interval') : 0;
    this._delay = c.update_delay ? duration(c.update_delay, 'update_delay') : 1500;
    const palette = c.color_list || DEFAULT_COLORS;
    c.series.forEach((s, i) => {
      s.index = i;
      s.color = s.color || palette[i % palette.length];
      s.type = s.type || 'line';
      s.fill_raw = s.fill_raw || 'null';
      s.extend_to = s.extend_to !== undefined ? s.extend_to : 'end';
      s.group_by = { duration: '1h', func: 'raw', fill: 'last', ...(s.group_by || {}) };
      s.show = {
        in_legend: true, legend_value: true, in_header: true, in_chart: true,
        name_in_header: true, null_in_header: true, zero_in_header: true, offset_in_name: true,
        hidden_by_default: !!c.experimental?.hidden_by_default,
        ...(s.show || {}),
      };
      s._offset = s.offset ? duration(s.offset, `series[${i}].offset`) : 0;
      s._timeDelta = s.time_delta ? duration(s.time_delta, `series[${i}].time_delta`) : 0;
      if (Array.isArray(s.color_threshold) && s.color_threshold.length) {
        s._thresholds = s.color_threshold.slice().sort((a, b) => a.value - b.value);
      }
    });
    if (c.yaxis && c.yaxis.length > 1) {
      if (c.series.some((s) => s.show.in_chart && !s.yaxis_id)) throw new Error(`Multiple yaxis detected: Some series are missing the 'yaxis_id' configuration.`);
      if (c.yaxis.some((y) => !y.id)) throw new Error(`Multiple yaxis detected: Some yaxis are missing an 'id'.`);
    }
    this._yaxis = (c.yaxis || [{}]).map((y, i) => {
      const [min, minType] = minMaxType(y.min);
      const [max, maxType] = minMaxType(y.max);
      return { ...y, key: i === 0 ? 'y' : `y${i}`, min, minType, max, maxType };
    });
    this._circular = ['pie', 'donut', 'radialBar', 'radar', 'polarArea'].includes(c.chart_type);
    this._hasBrush = !this._circular && c.series.some((s) => s.show?.in_brush);
    this._brushSpan = c.brush?.selection_span ? duration(c.brush.selection_span, 'brush.selection_span') : 0;
    this._brushSel = null;
    this._brushAtEnd = true;
    this._tzShift = 0;
    this._cache = c.cache !== false; // apexcharts-card default: cache on
    this._config = c;
    const rangeSig = `${this._graphSpan}|${c.span ? JSON.stringify(c.span) : ''}`;
    this._series = c.series.map((s, i) => (s.entity ? new Series(i, s, this._cache, rangeSig) : undefined));
    this._entities = [];
    this._headerState = [];
    this._destroyChart();
    this._renderShell();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    let changed = false;
    this._config.series.forEach((s, i) => {
      const st = hass.states[s.entity];
      if (st !== this._entities[i]) {
        this._entities[i] = st;
        changed = true;
        if (st && s.show.in_header === 'raw') {
          this._headerState[i] = parseFloat(s.attribute ? st.attributes[s.attribute] : st.state);
        }
      }
    });
    const missing = this._config.series.filter((s, i) => !this._entities[i]).map((s) => s.entity);
    if (missing.length) {
      this._renderWarning(missing);
      return;
    }
    // Re-resolve theme colours when HA switches between light and dark.
    const dark = hass.themes?.darkMode;
    const theme = hass.themes?.theme;
    if (this._chart && (dark !== this._dark || theme !== this._theme)) {
      this._destroyChart();
      this._series?.forEach((g) => g && (g.lastFetch = 0));
    }
    this._dark = dark;
    this._theme = theme;
    if (!this._chart && this.isConnected) {
      // wait a frame so the new theme's CSS variables are applied before reading them
      requestAnimationFrame(() => {
        if (!this._chart && this.isConnected) this._initChart();
      });
    }
    else if (changed && !this._interval) this._scheduleUpdate(this._delay);
  }

  connectedCallback() {
    if (this._config && this._hass && !this._chart) this._initChart();
    if (this._interval) {
      clearInterval(this._timer);
      this._timer = setInterval(() => this._scheduleUpdate(0), this._interval);
    }
    // keep the "now" line and span moving even without state changes
    clearInterval(this._tick);
    this._tick = setInterval(() => this._scheduleUpdate(0, true), 60000);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    clearInterval(this._tick);
  }

  getCardSize() {
    return 4;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: this._config?.section_mode ? 4 : 'auto' };
  }

  // ----- rendering -----
  _renderShell() {
    const c = this._config;
    const h = c.header || {};
    const sh = c.show || {};
    const showHeader = h.show && (h.show_states || !h.standard_format);
    this.shadowRoot.innerHTML = `
      <style>
        ha-card { position: relative; overflow: hidden; height: ${c.section_mode ? '100%' : 'auto'}; }
        .wrapper { display: grid; grid-template-rows: min-content 1fr; height: 100%; }
        #header { padding: 8px 16px 0; overflow: hidden; }
        #header.floating { position: absolute; top: 0; left: 0; right: 0; z-index: 1; }
        #title { color: var(--secondary-text-color); font-size: 16px; font-weight: 500; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; padding-bottom: 5px; }
        #states { display: flex; justify-content: space-between; flex-flow: row wrap; margin: -5px; }
        #states > div { margin: 5px; flex: 0 0 10%; cursor: pointer; }
        .value { display: table; white-space: nowrap; }
        .value .state { font-size: 1.8em; font-weight: 500; }
        .value .uom { font-size: 1em; font-weight: 400; opacity: 0.8; }
        .name { font-size: 0.8em; font-weight: 300; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
        #graph { position: relative; min-height: 0; padding: 0 4px 4px; ${c.section_mode ? 'height: 100%;' : ''} }
        #brush { position: relative; height: 64px; padding: 2px 4px 6px; }
        #brush canvas { touch-action: none; cursor: ew-resize; }
        canvas { display: block; touch-action: pan-y; }
        #reset { display: none; position: absolute; top: 4px; right: 12px; z-index: 2; border: 1px solid var(--divider-color); border-radius: 12px;
          background: var(--card-background-color); color: var(--primary-text-color); font-size: 14px; line-height: 20px; padding: 0 8px; cursor: pointer; }
        .warning { padding: 16px; color: var(--warning-color, #ffa600); }
        #spinner-wrapper { position: absolute; top: 5px; right: 5px; height: 20px; width: 20px; opacity: 0.5; z-index: 3; pointer-events: none; }
        .lds-ring { display: none; position: relative; width: 20px; height: 20px; }
        .lds-ring.on { display: inline-block; }
        .lds-ring div { box-sizing: border-box; display: block; position: absolute; width: 16px; height: 16px; margin: 2px; border: 2px solid var(--primary-text-color); border-radius: 50%; animation: lds-ring 1.2s cubic-bezier(0.5, 0, 0.5, 1) infinite; border-color: var(--primary-text-color) transparent transparent transparent; }
        .lds-ring div:nth-child(1) { animation-delay: -0.45s; }
        .lds-ring div:nth-child(2) { animation-delay: -0.3s; }
        .lds-ring div:nth-child(3) { animation-delay: -0.15s; }
        @keyframes lds-ring { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
        #last_updated { font-size: 0.63em; font-weight: 300; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; position: absolute; bottom: 0; right: 4px; opacity: 0.5; }
        #version_info { font-size: 0.63em; font-weight: 300; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; position: absolute; bottom: 0; left: 4px; opacity: 0.5; }
      </style>
      <ha-card ${h.standard_format && h.title ? `header="${h.title.replace(/"/g, '&quot;')}"` : ''}>
        ${sh.loading ? '<div id="spinner-wrapper"><div id="spinner" class="lds-ring"><div></div><div></div><div></div><div></div></div></div>' : ''}
        <div class="wrapper">
          ${showHeader ? `<div id="header" class="${h.floating ? 'floating' : ''}">${!h.standard_format && h.title ? `<div id="title"></div>` : ''}${h.show_states ? '<div id="states"></div>' : ''}</div>` : '<div></div>'}
          <div id="graph"><canvas></canvas><button id="reset" title="Zoom reset">⤺</button></div>
          ${this._hasBrush ? '<div id="brush"><canvas></canvas></div>' : ''}
        </div>
        ${sh.last_updated ? '<div id="last_updated"></div>' : ''}
        ${sh.version ? `<div id="version_info">${CARD} v${VERSION}</div>` : ''}
      </ha-card>`;
    this.shadowRoot.getElementById('reset')?.addEventListener('click', () => this._resetZoom());
    this.shadowRoot.querySelector('canvas')?.addEventListener('dblclick', () => this._resetZoom());
    this._zoomed = false;
    const t = this.shadowRoot.getElementById('title');
    if (t) {
      t.textContent = h.title;
      this._bindActions(t, h.title_actions, undefined);
    }
  }

  _renderWarning(missing) {
    this._destroyChart();
    this.shadowRoot.innerHTML = `<ha-card><div class="warning" style="padding:16px;color:var(--warning-color,#ffa600)"></div></ha-card>`;
    this.shadowRoot.querySelector('.warning').textContent = `Entity not available: ${missing.join(', ')}`;
    this._warned = true;
  }

  // Loading spinner (top-level show.loading): a thin ring shown while a fetch is in flight.
  _setLoading(on) {
    if (!this._config?.show?.loading) return;
    this.shadowRoot.getElementById('spinner')?.classList.toggle('on', !!on);
  }

  // "Last updated at …" stamp (top-level show.last_updated), bottom-right, like apexcharts-card.
  _setLastUpdated() {
    if (!this._config?.show?.last_updated) return;
    const el = this.shadowRoot.getElementById('last_updated');
    if (!el) return;
    const lang = getLang(this._hass, this._config);
    const h12 = use12h(this._hass, this._config);
    try {
      el.textContent = new Intl.DateTimeFormat(lang, {
        year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: h12,
      }).format(new Date());
    } catch (e) {
      el.textContent = new Date().toLocaleString();
    }
  }

  _renderStates() {
    const el = this.shadowRoot.getElementById('states');
    if (!el) return;
    const c = this._config;
    el.innerHTML = '';
    c.series.forEach((s, i) => {
      const v = this._headerState[i];
      if (!s.show.in_header || (!s.show.null_in_header && (v === null || v === undefined)) || (!s.show.zero_in_header && v === 0)) return;
      const d = document.createElement('div');
      const hc = this._headerColor(s, v);
      d.innerHTML = `<div class="value"><span class="state"></span> <span class="uom"></span></div>${s.show.name_in_header ? '<div class="name"></div>' : ''}`;
      const state = d.querySelector('.state');
      if (hc) state.style.color = hc; // never through innerHTML: the colour comes from the config
      state.textContent = s.show.as_duration
        ? prettyDuration(v, s.show.as_duration)
        : v === 0 ? '0' : formatNumber(v, this._hass, s.float_precision) ?? 'N/A';
      d.querySelector('.uom').textContent = s.show.as_duration ? '' : this._uom(i);
      if (s.show.name_in_header) d.querySelector('.name').textContent = this._name(i);
      this._bindActions(d, s.header_actions, s.entity);
      el.appendChild(d);
    });
  }

  // Header state colour: base series colour when colorize_states, or interpolated/stepped
  // by color_threshold when the series opts in via show.header_color_threshold (apex parity).
  _headerColor(s, v) {
    const c = this._config;
    if (!c.header?.colorize_states) return '';
    const th = s._thresholds;
    if (s.show?.header_color_threshold && th && th.length && v !== null && v !== undefined) {
      const idx = th.findIndex((t) => t.value > v);
      let col;
      if (idx < 0) col = th[th.length - 1].color || s.color;
      else if (idx === 0) col = th[0].color || s.color;
      else {
        const prev = th[idx - 1];
        const next = th[idx];
        if (s.type === 'column') col = prev.color || s.color;
        else col = interpolateColor(prev.color || s.color, next.color || s.color, (v - prev.value) / (next.value - prev.value), this);
      }
      return toRgba(col, this);
    }
    return toRgba(s.color, this);
  }

  _moreInfo(entityId) {
    const e = new Event('hass-more-info', { bubbles: true, composed: true });
    e.detail = { entityId };
    this.dispatchEvent(e);
  }

  // Run a Home Assistant action config (header_actions / title_actions). Mirrors HA's action set.
  _handleAction(cfg, entity) {
    if (!cfg || cfg.action === 'none') return;
    const hass = this._hass;
    switch (cfg.action) {
      case 'navigate':
        if (cfg.navigation_path) {
          history.pushState(null, '', cfg.navigation_path);
          this.dispatchEvent(new Event('location-changed', { bubbles: true, composed: true }));
        }
        break;
      case 'url':
        if (cfg.url_path) window.open(cfg.url_path);
        break;
      case 'toggle':
        if (cfg.entity || entity) hass?.callService('homeassistant', 'toggle', { entity_id: cfg.entity || entity });
        break;
      case 'call-service':
      case 'perform-action': {
        const svc = cfg.service || cfg.perform_action;
        if (!svc || !svc.includes('.')) break;
        const [dom, service] = svc.split('.');
        hass?.callService(dom, service, cfg.service_data || cfg.data || {}, cfg.target);
        break;
      }
      case 'fire-dom-event': {
        const e = new Event('ll-custom', { bubbles: true, composed: true });
        e.detail = cfg;
        this.dispatchEvent(e);
        break;
      }
      case 'more-info':
      default:
        if (cfg.entity || entity) this._moreInfo(cfg.entity || entity);
    }
  }

  // Wire tap / hold / double_tap handlers onto an element (default tap = more-info of the entity).
  _bindActions(el, actions, fallbackEntity) {
    if (this._config.header?.disable_actions) return;
    const ent = actions?.entity || fallbackEntity;
    const tap = actions?.tap_action || (ent ? { action: 'more-info' } : null);
    const hold = actions?.hold_action;
    const dbl = actions?.double_tap_action;
    if (!tap && !hold && !dbl) return;
    el.style.cursor = 'pointer';
    let holdTimer = null;
    let held = false;
    let clicks = 0;
    let clickTimer = null;
    const clearHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
    el.addEventListener('pointerdown', () => {
      held = false;
      if (hold) holdTimer = setTimeout(() => { held = true; this._handleAction(hold, ent); }, 500);
    });
    el.addEventListener('pointerup', clearHold);
    el.addEventListener('pointerleave', clearHold);
    el.addEventListener('click', () => {
      if (held) { held = false; return; }
      if (dbl) {
        clicks += 1;
        if (clicks === 1) clickTimer = setTimeout(() => { clicks = 0; if (tap) this._handleAction(tap, ent); }, 250);
        else { clearTimeout(clickTimer); clicks = 0; this._handleAction(dbl, ent); }
      } else if (tap) this._handleAction(tap, ent);
    });
  }

  _name(i) {
    const s = this._config.series[i];
    const st = this._entities[i];
    const n = s.name || st?.attributes?.friendly_name || s.entity || '';
    return n + (s.show.offset_in_name && s.offset ? ` (${s.offset})` : '');
  }

  _uom(i) {
    const s = this._config.series[i];
    return s.unit ?? this._entities[i]?.attributes?.unit_of_measurement ?? '';
  }

  _spanDates() {
    const c = this._config;
    // Shift "now" into the server-tz frame so moment's browser-local startOf/endOf lands on the
    // server's wall-clock boundary, then unshift back to a real (UTC) timestamp. S=0 → unchanged.
    const S = this._tzShift || 0;
    let end = new Date();
    let start = new Date(end.getTime() - this._graphSpan + 1);
    if (c.span?.start) {
      start = new Date(moment(Date.now() + S).startOf(c.span.start).toDate().getTime() - S);
      end = new Date(start.getTime() + this._graphSpan);
    } else if (c.span?.end) {
      end = new Date(moment(Date.now() + S).endOf(c.span.end).toDate().getTime() + 1 - S);
      start = new Date(end.getTime() - this._graphSpan + 1);
    }
    if (this._offset) {
      start = new Date(start.getTime() + this._offset);
      end = new Date(end.getTime() + this._offset);
    }
    return { start, end };
  }

  _translateApex(apex) {
    // Map the commonly used apex_config keys onto Chart.js. Unknown keys are ignored.
    const o = {};
    if (!apex) return o;
    if (apex.legend?.show === false) mergeDeep(o, { plugins: { legend: { display: false } } });
    if (apex.legend?.position) mergeDeep(o, { plugins: { legend: { position: apex.legend.position } } });
    if (apex.tooltip?.enabled === false) mergeDeep(o, { plugins: { tooltip: { enabled: false } } });
    if (apex.grid?.show === false) mergeDeep(o, { scales: { y: { grid: { display: false } } } });
    if (apex.xaxis?.labels?.show === false) mergeDeep(o, { scales: { x: { ticks: { display: false } } } });
    if (apex.chart?.height) this._fixedHeight = typeof apex.chart.height === 'number' ? `${apex.chart.height}px` : apex.chart.height;
    const ya = Array.isArray(apex.yaxis) ? apex.yaxis : apex.yaxis ? [apex.yaxis] : [];
    ya.forEach((y, i) => {
      const k = i === 0 ? 'y' : `y${i}`;
      if (y?.tickAmount) mergeDeep(o, { scales: { [k]: { ticks: { maxTicksLimit: y.tickAmount + 1 } } } });
      if (y?.show === false) mergeDeep(o, { scales: { [k]: { display: false } } });
    });
    return o;
  }

  _initChart() {
    const canvas = this.shadowRoot.querySelector('canvas');
    if (!canvas || !this._hass) return;
    if (this._circular) return this._initCircular(canvas);
    const c = this._config;
    const hass = this._hass;
    const text = toRgba('var(--primary-text-color)', this) || '#ddd';
    const gridColor = toRgba('var(--divider-color)', this, 1) || 'rgba(127,127,127,0.3)';
    const h12 = use12h(hass, c);
    const lang = getLang(hass, c);
    this._fixedHeight = undefined;
    const apexOpts = this._translateApex(c.apex_config);

    const scales = {
      x: {
        type: 'time',
        stacked: !!c.stacked,
        grid: { display: false },
        border: { display: true, color: gridColor },
        ticks: {
          color: text,
          maxRotation: 0,
          autoSkipPadding: 12,
          font: { size: 11 },
          callback(value) {
            // Localised labels via Intl (HA language + 12/24h), independent of moment locales.
            const unit = this._unit;
            const d = new Date(value);
            const opt =
              unit === 'minute' || unit === 'hour' || unit === 'second'
                ? { hour: '2-digit', minute: '2-digit', hour12: h12 }
                : unit === 'day' || unit === 'week'
                  ? { day: 'numeric', month: 'short' }
                  : unit === 'month'
                    ? { month: 'short', year: '2-digit' }
                    : { year: 'numeric' };
            return new Intl.DateTimeFormat(lang, opt).format(d);
          },
        },
        // Round tick positions (15 min, 30 min, 1 h, 2 h, ... 1 day) instead of Chart.js' skipped minute ticks.
        afterBuildTicks: (scale) => {
          const { min, max } = scale;
          const width = scale.width || 400;
          const wanted = Math.max(3, Math.floor(width / 70));
          const steps = [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080].map((m) => m * 60000);
          const step = steps.find((st) => (max - min) / st <= wanted) || steps[steps.length - 1];
          const tzOff = (t) => new Date(t).getTimezoneOffset() * 60000;
          let t = Math.ceil((min - tzOff(min)) / step) * step + tzOff(min);
          const ticks = [];
          for (; t <= max && ticks.length < 100; t += step) ticks.push({ value: t });
          scale._unit = step >= 1440 * 60000 ? 'day' : 'hour';
          scale.ticks = ticks;
        },
        time: {
          tooltipFormat: h12 ? 'ddd D MMM, h:mm a' : 'ddd D MMM, HH:mm',
          displayFormats: { minute: h12 ? 'h:mm a' : 'HH:mm', hour: h12 ? 'hh:mm a' : 'HH:mm', day: 'D MMM', week: 'D MMM', month: 'MMM YYYY' },
        },
      },
    };
    this._yaxis.forEach((y, i) => {
      scales[y.key] = {
        type: y.logarithmic ? 'logarithmic' : 'linear',
        stacked: !!c.stacked,
        position: y.opposite ? 'right' : 'left',
        display: y.show !== false,
        grid: { display: i === 0, color: gridColor, tickBorderDash: [3, 3], drawTicks: false },
        border: { display: false, dash: [3, 3] },
        ticks: {
          color: text,
          font: { size: 11 },
          padding: 6,
          callback: (v) => formatAxis(v, hass, y.decimals),
        },
        // Even tick spacing (apexTicks) only makes sense on a linear axis; a log axis keeps
        // Chart.js' decade ticks.
        afterBuildTicks: y.logarithmic ? undefined : (scale) => apexTicks(scale),
      };
    });

    const datasets = c.series
      .filter((s) => s.show.in_chart)
      .map((s) => this._dataset(s));

    const options = mergeDeep(
      {
        animation: false,
        responsive: true,
        maintainAspectRatio: !c.section_mode && !this._fixedHeight,
        aspectRatio: 1.55,
        parsing: false,
        normalized: true,
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        layout: { padding: { top: 6, right: 8 } },
        scales,
        plugins: {
          legend: {
            display: c.series.some((s) => s.show.in_chart && s.show.in_legend),
            position: 'bottom',
            labels: {
              color: text,
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 8,
              boxHeight: 8,
              font: { size: 12 },
              sort: (a, b) => a.datasetIndex - b.datasetIndex,
              filter: (item) => c.series.filter((s) => s.show.in_chart)[item.datasetIndex]?.show.in_legend !== false,
              generateLabels: (chart) => {
                const items = Chart.defaults.plugins.legend.labels.generateLabels(chart);
                const inChart = c.series.filter((s) => s.show.in_chart);
                return items.map((it) => {
                  const s = inChart[it.datasetIndex];
                  if (s?.show.legend_value) {
                    const v = this._headerState[s.index];
                    it.text = `${it.text}: ${v === null || v === undefined ? 'N/A' : formatNumber(v, hass, s.float_precision)} ${this._uom(s.index)}`.trim();
                  }
                  it.fillStyle = toRgba(s.color, this);
                  it.strokeStyle = it.fillStyle;
                  it.fontColor = text;
                  return it;
                });
              },
            },
          },
          tooltip: {
            backgroundColor: toRgba('var(--card-background-color)', this) || '#222',
            titleColor: text,
            bodyColor: text,
            borderColor: gridColor,
            borderWidth: 1,
            usePointStyle: true,
            callbacks: {
              title: (items) =>
                items.length
                  ? new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: h12 }).format(new Date(items[0].parsed.x))
                  : '',
              label: (ctx) => {
                const s = c.series.filter((x) => x.show.in_chart)[ctx.datasetIndex];
                const v = ctx.parsed.y;
                return ` ${this._name(s.index)}: ${v === null ? 'N/A' : formatNumber(s.invert ? -v : v, hass, s.float_precision)} ${this._uom(s.index)}`;
              },
              labelColor: (ctx) => {
                const col = toRgba(c.series.filter((x) => x.show.in_chart)[ctx.datasetIndex].color, this);
                return { borderColor: col, backgroundColor: col };
              },
            },
          },
          zoom: this._zoomOptions(),
          cgcNow: {
            show: !!c.now?.show,
            label: c.now?.label,
            color: toRgba(c.now?.color || 'var(--primary-color)', this),
            textColor: contrastText(toRgba(c.now?.color || 'var(--primary-color)', this)),
          },
          cgcExtremas: { points: [] },
          cgcBand: { series: [] },
          cgcAnno: { items: [] },
          decimation: this._decimationOptions(),
          datalabels: { display: false },
        },
      },
      apexOpts,
      c.chartjs_options || {},
    );
    if (this._fixedHeight) this.shadowRoot.getElementById('graph').style.height = this._fixedHeight;
    this._chart = new Chart(canvas, { type: 'line', data: { datasets }, options, plugins: [nowPlugin, extremasPlugin, bandPlugin, annoPlugin] });
    if (this._hasBrush) this._initBrush();
    this._scheduleUpdate(0, true);
  }

  // ----- brush: a mini overview chart with a draggable selection window -----
  _initBrush() {
    const bc = this.shadowRoot.querySelector('#brush canvas');
    if (!bc) return;
    const c = this._config;
    const inBrush = c.series.filter((s) => s.show.in_brush);
    const datasets = inBrush.map((s) => {
      const color = toRgba(s.color, this);
      return {
        label: this._name(s.index),
        data: [],
        type: s.type === 'column' ? 'bar' : 'line',
        borderColor: color,
        backgroundColor: s.type === 'area' ? toRgba(color, this, 0.4) : color,
        fill: s.type === 'area' ? 'origin' : false,
        borderWidth: 1.5,
        pointRadius: 0,
        tension: 0.3,
        barPercentage: 1,
        categoryPercentage: 1,
        grouped: false,
      };
    });
    const options = {
      animation: false,
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,
      normalized: true,
      events: [],
      layout: { padding: { top: 2, bottom: 0, left: 0, right: 8 } },
      scales: { x: { type: 'time', display: false, grid: { display: false } }, y: { display: false, grid: { display: false } } },
      plugins: { legend: { display: false }, tooltip: { enabled: false }, cgcBrushSel: { color: toRgba('var(--primary-color)', this) } },
    };
    this._brushChart = new Chart(bc, { type: 'line', data: { datasets }, options, plugins: [brushSelectPlugin] });
    this._attachBrushHandlers(bc);
  }

  _attachBrushHandlers(canvas) {
    const EDGE = 8;
    let mode = null; // 'move' | 'left' | 'right' | 'new'
    let grabOff = 0;
    const xScale = () => this._brushChart.scales.x;
    const cssX = (clientX) => clientX - canvas.getBoundingClientRect().left;
    const valAt = (clientX) => xScale().getValueForPixel(cssX(clientX));
    const down = (e) => {
      if (!this._brushSel || !this._brushBounds) return;
      const px = cssX(e.clientX);
      const x1 = xScale().getPixelForValue(this._brushSel.min);
      const x2 = xScale().getPixelForValue(this._brushSel.max);
      if (Math.abs(px - x1) <= EDGE) mode = 'left';
      else if (Math.abs(px - x2) <= EDGE) mode = 'right';
      else if (px > x1 && px < x2) { mode = 'move'; grabOff = valAt(e.clientX) - this._brushSel.min; }
      else { mode = 'new'; const v = valAt(e.clientX); this._brushSel = { min: v, max: v }; }
      canvas.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    };
    const move = (e) => {
      if (!mode || !this._brushBounds) return;
      const { start, end } = this._brushBounds;
      const minW = 15 * 60 * 1000;
      let v = Math.max(start, Math.min(end, valAt(e.clientX)));
      let sel = this._brushSel;
      if (mode === 'left') sel = { min: Math.min(v, sel.max - minW), max: sel.max };
      else if (mode === 'right' || mode === 'new') sel = { min: sel.min, max: Math.max(v, sel.min + minW) };
      else if (mode === 'move') {
        let w = sel.max - sel.min;
        let nmin = Math.max(start, Math.min(end - w, v - grabOff));
        sel = { min: nmin, max: nmin + w };
      }
      this._brushSel = { min: Math.max(start, sel.min), max: Math.min(end, sel.max) };
      this._brushAtEnd = end - this._brushSel.max < 1000;
      this._applyBrush();
    };
    const up = (e) => { mode = null; canvas.releasePointerCapture?.(e.pointerId); };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    this._brushCleanup = () => { canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }

  // Apply the current brush selection to the main chart's x-range.
  _applyBrush() {
    if (!this._chart || !this._brushSel) return;
    this._chart.options.scales.x.min = this._brushSel.min;
    this._chart.options.scales.x.max = this._brushSel.max;
    this._chart.update('none');
    if (this._brushChart) {
      this._brushChart.options.plugins.cgcBrushSel.min = this._brushSel.min;
      this._brushChart.options.plugins.cgcBrushSel.max = this._brushSel.max;
      this._brushChart.update('none');
    }
  }

  // chartjs-plugin-datalabels config for a series (opt-in via show.datalabels).
  _datalabels(s) {
    if (!s.show?.datalabels) return { display: false };
    const hass = this._hass;
    return {
      display: 'auto',
      clamp: true,
      anchor: 'end',
      align: s.type === 'column' ? 'end' : 'top',
      offset: 2,
      color: toRgba('var(--primary-text-color)', this),
      font: { size: 10, weight: 500 },
      formatter: (value) => {
        const v = value && typeof value === 'object' ? value.y : value;
        if (v === null || v === undefined) return '';
        return formatNumber(s.invert ? -v : v, hass, s.float_precision);
      },
    };
  }

  // ----- pie / donut / radialBar -----
  _initCircular(canvas) {
    const c = this._config;
    const hass = this._hass;
    const text = toRgba('var(--primary-text-color)', this) || '#ddd';
    const bg = toRgba('var(--card-background-color)', this) || '#222';
    const grid = toRgba('var(--divider-color)', this, 1) || 'rgba(127,127,127,0.3)';
    const inChart = c.series.filter((s) => s.show.in_chart);
    const labels = inChart.map((s) => this._name(s.index));
    const colors = inChart.map((s) => toRgba(s.color, this));
    const radial = c.chart_type === 'radialBar';
    const isRadar = c.chart_type === 'radar';
    const isPolar = c.chart_type === 'polarArea';
    const hasRScale = isRadar || isPolar;
    const type = c.chart_type === 'pie' ? 'pie' : isRadar ? 'radar' : isPolar ? 'polarArea' : 'doughnut';
    const track = 'rgba(128,128,128,0.2)';
    let datasets;
    if (radial) {
      datasets = inChart.map((s, i) => ({ data: [0, 100], backgroundColor: [colors[i], track], borderWidth: 0, circumference: 360, rotation: 0 }));
    } else if (isRadar) {
      // one polygon over all series as vertices; fill in the first series' colour
      const fill = toRgba(inChart[0]?.color || 'var(--primary-color)', this, 0.25);
      datasets = [{ data: inChart.map(() => 0), backgroundColor: fill, borderColor: colors[0], borderWidth: 2, pointBackgroundColor: colors, pointBorderColor: colors, pointRadius: 3 }];
    } else {
      datasets = [{ data: inChart.map(() => 0), backgroundColor: isPolar ? inChart.map((s) => toRgba(s.color, this, 0.6)) : colors, borderColor: isPolar ? colors : bg, borderWidth: 2 }];
    }

    const options = mergeDeep(
      {
        animation: false,
        responsive: true,
        maintainAspectRatio: !c.section_mode,
        aspectRatio: 1.6,
        cutout: c.chart_type === 'donut' ? '62%' : radial ? '30%' : 0,
        layout: { padding: 8 },
        scales: hasRScale
          ? { r: { grid: { color: grid }, angleLines: { color: grid }, pointLabels: { color: text, font: { size: 11 } }, ticks: { color: text, backdropColor: 'transparent', font: { size: 10 }, callback: (v) => formatAxis(v, hass, this._yaxis[0]?.decimals) }, beginAtZero: true } }
          : undefined,
        plugins: {
          legend: {
            display: inChart.some((s) => s.show.in_legend),
            position: 'bottom',
            labels: {
              color: text,
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 8,
              boxHeight: 8,
              font: { size: 12 },
              generateLabels: () =>
                inChart.map((s, i) => ({
                  text: s.show.legend_value
                    ? `${labels[i]}: ${this._circularLegendValue(i)}`
                    : labels[i],
                  fillStyle: colors[i],
                  strokeStyle: colors[i],
                  fontColor: text,
                  hidden: false,
                  index: i,
                })),
            },
            onClick: () => {},
          },
          tooltip: {
            backgroundColor: bg,
            titleColor: text,
            bodyColor: text,
            borderColor: grid,
            borderWidth: 1,
            callbacks: {
              label: (ctx) => {
                const i = radial ? ctx.datasetIndex : ctx.dataIndex;
                const s = inChart[i];
                const v = this._headerState[s.index];
                return ` ${labels[i]}: ${v === null || v === undefined ? 'N/A' : formatNumber(v, hass, s.float_precision)} ${radial ? '%' : this._uom(s.index)}`;
              },
              title: (items) => (radial ? '' : items.length ? labels[items[0].dataIndex] : ''),
            },
          },
          datalabels: {
            display: (ctx) => {
              const i = radial ? ctx.datasetIndex : ctx.dataIndex;
              return inChart[i]?.show.datalabels !== false && (radial ? ctx.dataIndex === 0 : true);
            },
            color: (ctx) => contrastText(radial ? colors[ctx.datasetIndex] : colors[ctx.dataIndex]),
            font: { size: 11, weight: 500 },
            formatter: (value, ctx) => {
              const i = radial ? ctx.datasetIndex : ctx.dataIndex;
              const s = inChart[i];
              const dl = s.show.datalabels;
              if (dl === 'percent') {
                const tot = this._chart?.data?.datasets?.[0]?.data?.reduce((a, b) => a + (b || 0), 0) || 0;
                return tot ? `${Math.round((value / tot) * 100)}%` : '';
              }
              const v = this._headerState[s.index];
              return `${formatNumber(v, hass, s.float_precision) ?? ''}${radial ? '%' : ''}`;
            },
          },
          zoom: { zoom: { wheel: { enabled: false }, pinch: { enabled: false }, drag: { enabled: false } }, pan: { enabled: false } },
        },
      },
      this._translateApex(c.apex_config),
      c.chartjs_options || {},
    );
    this._chart = new Chart(canvas, { type, data: { labels, datasets }, options });
    this._scheduleUpdate(0, true);
  }

  _circularLegendValue(i) {
    const s = this._config.series.filter((x) => x.show.in_chart)[i];
    const v = this._headerState[s.index];
    const uom = this._config.chart_type === 'radialBar' ? '%' : this._uom(s.index);
    return `${v === null || v === undefined ? 'N/A' : formatNumber(v, this._hass, s.float_precision)} ${uom}`.trim();
  }

  _updateCircular(start, end) {
    const c = this._config;
    const inChart = c.series.filter((s) => s.show.in_chart);
    const radial = c.chart_type === 'radialBar';
    // header/legend values = last state (radialBar: percentage of the y-axis range)
    inChart.forEach((s) => {
      const g = this._series[s.index];
      let v = g ? g.lastState : null;
      if (v !== null && s.invert) v = -v;
      if (radial && v !== null) {
        const y = this._yaxis[0] || {};
        const lo = y.minType === 'fixed' ? y.min : 0;
        const hi = y.maxType === 'fixed' ? y.max : 100;
        v = Math.round(((v - lo) * 100) / (hi - lo));
      }
      this._headerState[s.index] = v;
    });
    if (radial) {
      inChart.forEach((s, di) => {
        const pct = Math.max(0, Math.min(100, this._headerState[s.index] ?? 0));
        this._chart.data.datasets[di].data = [pct, 100 - pct];
      });
    } else {
      this._chart.data.datasets[0].data = inChart.map((s) => {
        const v = this._headerState[s.index];
        return v === null || v === undefined ? 0 : Math.abs(v);
      });
      this._chart.data.labels = inChart.map((s) => this._name(s.index));
    }
    this._chart.update('none');
    this._renderStates();
  }

  _dataset(s) {
    const color = toRgba(s.color, this);
    const opacity = s.opacity !== undefined ? s.opacity : s.type === 'area' ? DEFAULT_AREA_OPACITY : 1;
    const yIdx = s.yaxis_id ? this._yaxis.findIndex((y) => y.id === s.yaxis_id) : 0;
    const base = {
      label: this._name(s.index),
      data: [],
      yAxisID: this._yaxis[Math.max(yIdx, 0)].key,
      hidden: !!s.show.hidden_by_default,
      order: s.type === 'column' ? 2 : 1,
    };
    const th = s._thresholds;
    const stacked = !!this._config.stacked;
    if (s.type === 'scatter') {
      const r = s.stroke_width ?? 3;
      return {
        ...base,
        type: 'line',
        showLine: false,
        borderColor: color,
        backgroundColor: color,
        pointRadius: r,
        pointHoverRadius: r + 2,
        pointHitRadius: 6,
        pointBackgroundColor: th ? (ctx) => toRgba(colorAt(th, ctxY(ctx), s.color), this, opacity) : toRgba(color, this, opacity),
        pointBorderColor: th ? (ctx) => toRgba(colorAt(th, ctxY(ctx), s.color), this) : color,
        datalabels: this._datalabels(s),
      };
    }
    if (s.type === 'column') {
      return {
        ...base,
        type: 'bar',
        backgroundColor: th
          ? (ctx) => toRgba(colorAt(th, ctxY(ctx), s.color), this, opacity)
          : toRgba(color, this, opacity),
        borderColor: th ? (ctx) => toRgba(colorAt(th, ctxY(ctx), s.color), this) : color,
        borderWidth: s.stroke_width ?? 0,
        borderSkipped: 'bottom',
        barPercentage: 1,
        categoryPercentage: 0.8,
        grouped: stacked,
        stack: stacked ? s.stack_group || 'bars' : undefined,
        datalabels: this._datalabels(s),
      };
    }
    const curve = s.curve || 'smooth';
    // Gradient area fill (native extra): fade the fill from the series colour at the line down to
    // transparent at the baseline. Needs chartArea, so it is scriptable. Falls back to a flat fill
    // before the first layout and when a color_threshold already drives the fill per segment.
    const flatBg = toRgba(color, this, opacity);
    const areaBg = s.gradient && !th
      ? (gctx) => {
          const area = gctx.chart.chartArea;
          if (!area) return flatBg;
          const g = gctx.chart.ctx.createLinearGradient(0, area.bottom, 0, area.top);
          g.addColorStop(0, toRgba(color, this, 0));
          g.addColorStop(1, toRgba(color, this, opacity));
          return g;
        }
      : flatBg;
    return {
      ...base,
      type: 'line',
      borderColor: color,
      backgroundColor: s.type === 'area' ? areaBg : color,
      fill: s.type === 'area' ? 'origin' : false,
      borderWidth: s.stroke_width ?? 5,
      borderDash: s.stroke_dash ? [].concat(s.stroke_dash, s.stroke_dash).slice(0, 2) : undefined,
      pointRadius: 0,
      pointHoverRadius: 4,
      pointHitRadius: 6,
      spanGaps: false,
      stepped: curve === 'stepline' ? 'before' : false,
      tension: curve === 'smooth' ? 0.4 : 0,
      cubicInterpolationMode: curve === 'monotoneCubic' ? 'monotone' : 'default',
      stack: stacked ? `line${s.index}` : undefined,
      datalabels: this._datalabels(s),
      segment: th
        ? {
            borderColor: (ctx) => toRgba(colorAt(th, ctxY(ctx.p1), s.color), this),
            backgroundColor:
              s.type === 'area'
                ? (ctx) => toRgba(colorAt(th, ctxY(ctx.p1), s.color), this, opacity)
                : undefined,
          }
        : undefined,
    };
  }

  // Zoom/pan on the time axis (native extra, not in apexcharts-card).
  // Mouse: drag a range to zoom, ctrl+wheel to zoom, shift+drag to pan. Touch: pinch to zoom,
  // two-finger pan. Double-click/tap or the reset button returns to the configured span.
  // Disable with `zoom: false`.
  _zoomOptions() {
    const c = this._config;
    if (c.zoom === false || this._hasBrush) return { zoom: { wheel: { enabled: false }, pinch: { enabled: false }, drag: { enabled: false } }, pan: { enabled: false } };
    const fine = window.matchMedia?.('(pointer: fine)').matches;
    const accent = toRgba('var(--primary-color)', this);
    const done = () => this._setZoomed(true);
    return mergeDeep(
      {
        limits: { x: { minRange: 15 * 60 * 1000 } },
        zoom: {
          mode: 'x',
          wheel: { enabled: !!fine, modifierKey: 'ctrl' },
          pinch: { enabled: true },
          drag: { enabled: !!fine, backgroundColor: toRgba(accent, this, 0.15), borderColor: accent, borderWidth: 1 },
          onZoomComplete: done,
        },
        pan: { enabled: true, mode: 'x', modifierKey: fine ? 'shift' : undefined, onPanComplete: done },
      },
      isObj(c.zoom) ? c.zoom : {},
    );
  }

  // Data decimation (native Chart.js extra, not in apexcharts-card): downsample large raw-history
  // line series before drawing. Off by default (keeps 1:1 rendering); opt in with `decimation: true`
  // or `decimation: { algorithm: 'lttb' | 'min-max', samples: N }`.
  // See https://www.chartjs.org/docs/latest/configuration/decimation.html
  _decimationOptions() {
    const d = this._config.decimation;
    if (!d) return { enabled: false };
    const o = { enabled: true, algorithm: 'lttb' };
    if (isObj(d)) Object.assign(o, d);
    return o;
  }

  // Threshold lines / shaded zones (native extra). `annotations[]` entries:
  //   { y: 25 }                     horizontal line at a value
  //   { x: <ts | ISO string> }      vertical line at a time
  //   { y_min: 18, y_max: 22 }      horizontal zone
  //   { x_min, x_max }              vertical (time) zone
  // optional: color, label, dash (true | [on,off]), width, yaxis_id. x values are shifted into the
  // display frame (server-tz aware), y values map to the configured y-axis.
  _resolveAnnotations(S) {
    const list = this._config.annotations;
    if (!Array.isArray(list) || !list.length) return [];
    const xv = (v) => (typeof v === 'number' ? v : new Date(v).getTime()) + S;
    const items = [];
    list.forEach((a) => {
      const base = toRgba(a.color || 'var(--primary-color)', this);
      const dash = a.dash === true ? [6, 4] : Array.isArray(a.dash) ? a.dash : [];
      const yKey = a.yaxis_id ? (this._yaxis.find((y) => y.id === a.yaxis_id)?.key || 'y') : 'y';
      if (a.y !== undefined) {
        items.push({ kind: 'line', axis: yKey, v: a.y, color: base, textColor: contrastText(base), label: a.label, dash, width: a.width });
      } else if (a.x !== undefined) {
        items.push({ kind: 'line', axis: 'x', v: xv(a.x), color: base, textColor: contrastText(base), label: a.label, dash, width: a.width });
      } else if (a.y_min !== undefined || a.y_max !== undefined) {
        items.push({ kind: 'box', axis: yKey, from: a.y_min, to: a.y_max, color: toRgba(a.color || 'var(--primary-color)', this, a.opacity ?? 0.12) });
      } else if (a.x_min !== undefined || a.x_max !== undefined) {
        items.push({ kind: 'box', axis: 'x', from: xv(a.x_min), to: xv(a.x_max), color: toRgba(a.color || 'var(--primary-color)', this, a.opacity ?? 0.12) });
      }
    });
    return items;
  }

  _setZoomed(z) {
    this._zoomed = z;
    const b = this.shadowRoot.getElementById('reset');
    if (b) b.style.display = z ? 'block' : 'none';
  }

  _resetZoom() {
    if (!this._chart) return;
    this._chart.resetZoom('none');
    this._setZoomed(false);
    this._scheduleUpdate(0);
  }

  _scheduleUpdate(delay, force) {
    if (force) this._forceNext = true;
    clearTimeout(this._debounce);
    this._debounce = setTimeout(() => this._update(), delay);
  }

  async _update() {
    if (!this._chart || !this._hass || !this._series) return;
    if (this._updating) {
      this._pending = true;
      return;
    }
    this._updating = true;
    this._setLoading(true);
    const force = !!this._forceNext;
    this._forceNext = false;
    const c = this._config;
    this._tzShift = serverTzShift(this._hass);
    const S = this._tzShift;
    const { start, end } = this._spanDates();
    const now = Date.now();
    try {
      await Promise.all(
        this._series.map((g, i) => {
          if (!g) return undefined;
          const off = c.series[i]._offset;
          return g.update(this._hass, new Date(start.getTime() + off), new Date(end.getTime() + off), force);
        }),
      );
      if (this._circular) {
        this._updateCircular(start, end);
      } else {
      const inChart = c.series.filter((s) => s.show.in_chart);
      inChart.forEach((s, di) => {
        const g = this._series[s.index];
        const shift = s._offset - s._timeDelta - S;
        let data = g.points.map(([t, v]) => [t - shift, v]);
        if (s.type !== 'column' && s.type !== 'scatter' && s.extend_to && data.length) {
          const last = data[data.length - 1];
          if (s.extend_to === 'end' && last[0] < end.getTime() + S) data.push([end.getTime() + S, last[1]]);
          else if (s.extend_to === 'now' && last[0] < now + S) data.push([now + S, last[1]]);
        }
        if (s.invert) data = data.map(([t, v]) => [t, v === null ? null : -v]);
        const ds = this._chart.data.datasets[di];
        ds.data = data.map(([x, y]) => ({ x, y }));
        ds.label = this._name(s.index);
      });
      c.series.forEach((s, i) => {
        const g = this._series[i];
        if (!g) return;
        const ih = s.show.in_header;
        if (ih && ih !== 'raw') {
          if (ih === 'before_now' || ih === 'after_now') this._headerState[i] = g.nowValue(now + s._offset, ih === 'before_now');
          else this._headerState[i] = g.lastState;
        }
      });
      // x range (display space: real timestamps + server-tz shift S)
      let endX = end.getTime();
      const onlyGrouped = inChart.length > 0 && inChart.every((s) => s.group_by.func !== 'raw');
      if (onlyGrouped) endX -= Math.min(...inChart.map((s) => duration(s.group_by.duration, 'group_by.duration')));
      endX += S;
      if (this._hasBrush && this._brushChart) {
        const bStart = start.getTime() + S;
        this._brushBounds = { start: bStart, end: endX };
        const inBrush = c.series.filter((s) => s.show.in_brush);
        inBrush.forEach((s, di) => {
          const g = this._series[s.index];
          if (!g) return;
          const shift = s._offset - s._timeDelta - S;
          let data = g.points.map(([t, v]) => [t - shift, v]);
          if (s.invert) data = data.map(([t, v]) => [t, v === null ? null : -v]);
          const ds = this._brushChart.data.datasets[di];
          if (ds) ds.data = data.map(([x, y]) => ({ x, y }));
        });
        this._brushChart.options.scales.x.min = bStart;
        this._brushChart.options.scales.x.max = endX;
        const defW = this._brushSpan || (endX - bStart) / 4;
        if (!this._brushSel) this._brushSel = { min: Math.max(bStart, endX - defW), max: endX };
        else if (this._brushAtEnd) {
          const w = this._brushSel.max - this._brushSel.min;
          this._brushSel = { min: Math.max(bStart, endX - w), max: endX };
        } else this._brushSel = { min: Math.max(bStart, this._brushSel.min), max: Math.min(endX, this._brushSel.max) };
        this._chart.options.scales.x.min = this._brushSel.min;
        this._chart.options.scales.x.max = this._brushSel.max;
        this._brushChart.options.plugins.cgcBrushSel.min = this._brushSel.min;
        this._brushChart.options.plugins.cgcBrushSel.max = this._brushSel.max;
        this._brushChart.update('none');
      } else if (!this._zoomed) {
        this._chart.options.scales.x.min = start.getTime() + S;
        this._chart.options.scales.x.max = endX;
      }
      // y ranges
      this._yaxis.forEach((y) => {
        const sc = this._chart.options.scales[y.key];
        const ids = c.series.filter((s) => s.show.in_chart && ((s.yaxis_id && s.yaxis_id === y.id) || (!s.yaxis_id && y.key === 'y'))).map((s) => s.index);
        let mn = null;
        let mx = null;
        ids.forEach((id) => {
          const off = c.series[id]._offset;
          const m = this._series[id]?.minMax(start.getTime() + off, end.getTime() + off);
          if (!m) return;
          let { min, max } = m;
          if (c.series[id].invert) [min, max] = [max === null ? null : -max, min === null ? null : -min];
          if (min !== null && (mn === null || min < mn)) mn = min;
          if (max !== null && (mx === null || max > mx)) mx = max;
          // include the min/max band's extremes so it is not clipped
          if (c.series[id].show.band && this._series[id]?.band) {
            const lo = start.getTime() + off;
            const hi = end.getTime() + off;
            this._series[id].band.forEach(([t, bmn, bmx]) => {
              if (t < lo || t > hi || bmn === null || bmx === null) return;
              let [lmn, lmx] = c.series[id].invert ? [-bmx, -bmn] : [bmn, bmx];
              if (mn === null || lmn < mn) mn = lmn;
              if (mx === null || lmx > mx) mx = lmx;
            });
          }
        });
        if (y.align_to !== undefined) {
          if (mn !== null && y.minType !== 'fixed' && mn % y.align_to !== 0) mn = mn >= 0 ? mn - (mn % y.align_to) : -(y.align_to + (mn % y.align_to) - mn);
          if (mx !== null && y.maxType !== 'fixed' && mx % y.align_to !== 0) mx = mx >= 0 ? y.align_to - (mx % y.align_to) + mx : (mx % y.align_to) - mx;
        }
        // An auto axis normally lets Chart.js scale to the datasets; but the band is plugin-drawn
        // (not a dataset), so for an auto axis carrying a band we must set the range explicitly.
        const hasBand = ids.some((id) => c.series[id].show.band && this._series[id]?.band);
        const pad = mn !== null && mx !== null ? (mx - mn) * 0.05 || 1 : 0;
        sc.min = y.minType === 'fixed' ? y.min
          : y.minType === 'auto' ? (hasBand && mn !== null ? mn - pad : undefined)
            : mn === null ? undefined : applyMinMax(true, mn, y.min, y.minType);
        sc.max = y.maxType === 'fixed' ? y.max
          : y.maxType === 'auto' ? (hasBand && mx !== null ? mx + pad : undefined)
            : mx === null ? undefined : applyMinMax(false, mx, y.max, y.maxType);
      });
      // extremas (min/max markers per series)
      const exPts = [];
      if (inChart.some((s) => s.show.extremas)) {
        const h12 = use12h(this._hass, c);
        const lang = getLang(this._hass, c);
        const fmtTime = (t) => new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit', hour12: h12 }).format(new Date(t));
        inChart.forEach((s) => {
          const ex = s.show.extremas;
          if (!ex) return;
          const g = this._series[s.index];
          if (!g) return;
          const off = s._offset;
          const shift = s._offset - s._timeDelta - S;
          const mm = g.minMaxWithTimestamp(start.getTime() + off, end.getTime() + off);
          const yIdx = s.yaxis_id ? this._yaxis.findIndex((y) => y.id === s.yaxis_id) : 0;
          const yKey = this._yaxis[Math.max(yIdx, 0)].key;
          const col = toRgba(s.color, this);
          const tcol = contrastText(col);
          const withTime = ex === 'time' || ex === 'min+time' || ex === 'max+time';
          const mk = (pt, isMax) => ({
            x: pt[0] - shift,
            y: s.invert ? -pt[1] : pt[1],
            yKey, color: col, textColor: tcol, isMax,
            text: formatNumber(s.invert ? -pt[1] : pt[1], this._hass, s.float_precision) + (withTime ? ` · ${fmtTime(pt[0] + S)}` : ''),
          });
          if (['min', 'min+time', true, 'time'].includes(ex) && mm.min[1] !== null) exPts.push(mk(mm.min, false));
          if (['max', 'max+time', true, 'time'].includes(ex) && mm.max[1] !== null) exPts.push(mk(mm.max, true));
        });
      }
      this._chart.options.plugins.cgcExtremas.points = exPts;
      // statistics min/max band (show.band)
      const bandSeries = [];
      inChart.forEach((s) => {
        if (!s.show.band) return;
        const g = this._series[s.index];
        if (!g || !g.band) return;
        const shift = s._offset - s._timeDelta - S;
        const yIdx = s.yaxis_id ? this._yaxis.findIndex((y) => y.id === s.yaxis_id) : 0;
        const yKey = this._yaxis[Math.max(yIdx, 0)].key;
        const pts = g.band
          .filter((p) => p[1] !== null && p[2] !== null)
          .map(([t, mn, mx]) => (s.invert ? [t - shift, -mx, -mn] : [t - shift, mn, mx]));
        if (pts.length > 1) bandSeries.push({ yKey, color: toRgba(s.color, this, 0.15), points: pts });
      });
      this._chart.options.plugins.cgcBand.series = bandSeries;
      this._chart.options.plugins.cgcAnno.items = this._resolveAnnotations(S);
      if (this._chart.options.plugins.cgcNow) this._chart.options.plugins.cgcNow.shift = S;
      this._chart.update('none');
      this._renderStates();
      }
      this._setLastUpdated();
    } catch (e) {
      console.error(`${CARD}:`, e);
      this._showError(e.message);
    }
    this._setLoading(false);
    this._updating = false;
    if (this._pending) {
      this._pending = false;
      this._scheduleUpdate(this._delay);
    }
  }

  _showError(msg) {
    let el = this.shadowRoot.getElementById('err');
    if (!el) {
      el = document.createElement('div');
      el.id = 'err';
      el.style.cssText = 'padding:4px 16px;color:var(--error-color,#db4437);font-size:12px';
      this.shadowRoot.querySelector('ha-card')?.appendChild(el);
    }
    el.textContent = msg;
  }

  _destroyChart() {
    if (this._chart) {
      this._chart.destroy();
      this._chart = undefined;
    }
    if (this._brushChart) {
      this._brushCleanup?.();
      this._brushCleanup = undefined;
      this._brushChart.destroy();
      this._brushChart = undefined;
    }
  }
}

if (!customElements.get(CARD)) customElements.define(CARD, ChartjsGraphCard);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === CARD)) {
  window.customCards.push({
    type: CARD,
    name: 'Chart.js Graph Card',
    description: 'Time-series graphs on Chart.js (MIT). Drop-in alternative to apexcharts-card.',
    preview: false,
  });
}
console.info(`%c ${CARD} %c v${VERSION} `, 'color:#fff;background:#03b2cb;font-weight:700', 'color:#03b2cb');
