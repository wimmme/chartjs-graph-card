# Changelog

All notable changes to `chartjs-graph-card` are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/), and the project
adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.5] - 2026-12-28

### Changed
- Updated `chart.js` from 4.6.3 to 4.6.4.

## [1.0.4] - 2026-12-21

### Changed
- Updated `parse-duration` from 2.1.11 to 2.2.0.

## [1.0.3] - 2026-12-14

### Fixed
- History cache: cards and series showing the same entity over a different time range
  (`graph_span`, `span` or series `offset`) shared one cache entry, which could leave most of the
  graph or a comparison line empty after a reload. The range is now part of the cache key, and
  cached data is only used when it also covers the start of the requested range.
- Cards whose span ends in the future (for example `span: {start: day}`) stopped receiving new
  history after the first load.
- States that the recorder wrote just after a refresh could be missing from the graph.
- The series or threshold colour in the header is no longer inserted as HTML.

### Changed
- Added the copyright notice and license of apexcharts-card, from which parts of the code are
  derived, in `NOTICE` and in the released file.
- README: removed the incorrect statement that apexcharts-card is archived, and clarified which
  parts are derived from it.

## [1.0.2] - 2026-12-14

### Changed
- Updated `chart.js` from 4.6.2 to 4.6.3.

## [1.0.1] - 2026-12-08

### Fixed
- A `data_generator` series whose entity is temporarily `unavailable`/`unknown` (e.g. its
  integration is reloading or offline) no longer replaces the chart with a red error. The
  attributes are gone during such a gap, so a generator reading them throws; this is now
  treated as a transient data gap — the last data is kept and the chart renders on. A
  generator that throws while its entity *is* available is still reported as an error, so
  genuinely broken generators stay debuggable.

## [1.0.0] - 2026-12-08

First public release.

### Changed
- **Renamed the card to `chartjs-graph-card`** (custom element `custom:chartjs-graph-card`,
  build `dist/chartjs-graph-card.js`). The short name `chartjs-card` is already taken by an
  existing Home Assistant card, which would collide on the custom-element name; `chartjs-graph-card`
  was this project's original working name. **Migration:** change
  `type: custom:chartjs-card` → `type: custom:chartjs-graph-card` and point the dashboard resource
  at the new file. The Lovelace `config_templates` store key is now
  `chartjs_graph_card_templates` (the `apexcharts_card_templates` fallback still works).
- Tagged `1.0.0`: full 1:1 apexcharts-card parity plus the native Chart.js extras, verified against
  real apex configs on a live Home Assistant install.

## [0.12.0] - 2026-12-08

Native Chart.js extras — features Chart.js offers that apexcharts-card (and the other cards) did
not. All opt-in, so a copied apexcharts-card config still renders identically. Each links to the
relevant Chart.js docs in README.md.

### Added
- `decimation` (off by default): downsample large raw-history line series before drawing, via
  Chart.js' built-in decimation plugin. `decimation: true` or
  `decimation: { algorithm: 'lttb' | 'min-max', samples: N }`.
  (https://www.chartjs.org/docs/latest/configuration/decimation.html)
- `annotations[]`: threshold lines and shaded zones drawn over the chart —
  `{ y: 25 }` (horizontal line), `{ x: <ts|ISO> }` (vertical line),
  `{ y_min, y_max }` (horizontal zone), `{ x_min, x_max }` (time zone); each takes
  `color`, `label`, `dash`, `opacity`, `yaxis_id`. x values are server-tz aware. Own lightweight
  plugin — no extra dependency.
- `yaxis[].logarithmic`: render a y-axis on a logarithmic scale (Chart.js `LogarithmicScale`).
- `series[].gradient`: fade an `area` fill from the series colour at the line down to transparent
  at the baseline (canvas gradient).
- `chart_type: radar` and `chart_type: polarArea`: two more Chart.js chart types (one value per
  series, like pie), on a radial scale.

### Notes
- `bubble` was intentionally not added: it needs a size dimension that does not map cleanly onto a
  time series — use `scatter`.

## [0.11.0] - 2026-12-08

Full 1:1 config parity — the last cosmetic apexcharts-card keys and the history cache.

### Added
- `cache` (default on, as in apexcharts-card): a series' fetched state history is persisted to
  the browser's `localStorage`, so after a page reload the card primes from cache and only
  fetches the delta since the last point instead of the whole span. Best-effort — any storage
  error (unavailable, quota) is swallowed and the card keeps working from memory. Matches
  apexcharts-card scope: statistics and `data_generator` series are never cached. Set
  `cache: false` to disable.
- `show.loading`: a loading spinner (top-right) while a fetch is in flight.
- `show.last_updated`: a "last updated at …" timestamp (bottom-right).
- `show.version`: the card version (bottom-left).
- Top-level `locale`: overrides the language of the date labels, tooltip date, extremas times
  and `last_updated` (number formatting still follows the HA `number_format`, as in apexcharts-card).

### Notes
- These were the only apexcharts-card keys not yet matched; a copied apex config is now a true
  1:1 drop-in. See FEATURE_PARITY.md.

## [0.10.0] - 2026-12-08

Fase C — adopt the one genuinely new feature from statistics-graph-card.

### Added
- `series[].show.band`: for a series backed by `statistics`, draw the `min`..`max` range as a
  shaded envelope behind the mean line (statistics-graph-card's signature feature; no
  apexcharts-card equivalent). Opt-in, so it never changes an existing apex config. An auto
  y-axis is widened to include the band so it is never clipped.

## [0.9.0] - 2026-12-08

Config-compatibility audit vs apexcharts-card — closing the remaining 1:1 gaps.

### Added
- `series[].header_actions` and `header.title_actions`: tap / hold / double_tap actions
  (`more-info`, `navigate`, `url`, `toggle`, `call-service`, `fire-dom-event`), with
  `header.disable_actions` honoured. Tapping a header state still defaults to `more-info`.
- `series[].show.as_duration`: header value pretty-printed as a duration (e.g. `20h`, `1d 2h 30m`).
- `experimental.hidden_by_default`: global default for `series[].show.hidden_by_default`.

### Notes
- Audit result: no `setConfig` crash on any valid apexcharts-card config (all duration strings
  and y-axis `min`/`max` forms parse; unknown keys are ignored). Remaining non-matches are
  cosmetic only: `show.loading` / `show.last_updated` / `show.version` and the top-level `locale`
  override (date labels follow the HA language). See FEATURE_PARITY.md.

## [0.8.0] - 2026-12-08

### Added
- Server-timezone support: when the user's HA profile uses "server time"
  (`hass.locale.time_zone === 'server'`), all times (axis ticks, tooltips, the now-line,
  extremas labels, data points and `span` boundaries) are rendered in the HA server's
  wall-clock timezone instead of the browser's. Computed via `Intl` — no `moment-timezone`
  dependency. No effect when the browser and server share a timezone (the common case).

## [0.7.0] - 2026-12-08

Feature-parity batch 4 vs apexcharts-card (scatter) + housekeeping.

### Added
- `chart_type`/series `type: scatter`: points only (no connecting line), with per-point `color_threshold`.

### Notes
- `cache` and server-timezone handling are deferred (low priority) — see FEATURE_PARITY.md.

## [0.6.0] - 2026-12-08

Feature-parity batch 3 vs apexcharts-card (brush).

### Added
- `brush` with `selection_span` + `series[].show.in_brush`: a mini overview chart under the main chart with a draggable/resizable selection window that drives the main chart's x-range. The selection follows new data while parked at the end; the main chart's own zoom is disabled while a brush is active.

## [0.5.0] - 2026-12-08

Feature-parity batch 2 vs apexcharts-card (chart types).

### Added
- `chart_type: pie` / `donut`: one slice per series (value = last state), per-series colours, value or `percent` datalabels.
- `chart_type: radialBar`: concentric rings, each series' value shown as a percentage of its y-axis `min`/`max` (default 0–100), with a track background.
- Circular charts get their own legend/tooltip (per-series) and honour `show.in_legend` / `show.legend_value` / `show.datalabels`.

## [0.4.0] - 2026-12-08

Feature-parity batch 1 vs apexcharts-card (time-series features).

### Added
- `stacked`: columns share a stack (per `stack_group`); line/area series stay independent.
- `series[].show.datalabels`: value labels on points/bars (chartjs-plugin-datalabels, MIT; opt-in, off by default).
- `series[].show.extremas` (`true`/`time`/`min`/`max`/`min+time`/`max+time`): min/max markers with value (and optional time) labels.
- `header_color_threshold`: header state colour follows `color_threshold` — stepped for columns, interpolated for lines.
- `config_templates`: reusable config blocks from `chartjs_card_templates` (or `apexcharts_card_templates`) in the Lovelace config.

### Changed
- Registered Chart.js doughnut/pie controllers + arc element (groundwork for pie/donut in a later batch).

## [0.3.0] - 2026-12-08

### Added
- `color_threshold` for line, area and column series (below the lowest threshold keeps the lowest colour, matching apexcharts-card).

### Changed
- Renamed from `chartjs-graph-card` to **`chartjs-card`** (custom element `custom:chartjs-card`, build `dist/chartjs-card.js`).

## [0.2.2] - 2026-12-05

### Fixed
- Re-initialise the chart when Home Assistant switches between light and dark theme.

## [0.2.1] - 2026-12-05

### Changed
- Rounded time-axis ticks (15 min / 30 min / 1 h / … / 1 day) instead of Chart.js' skipped minute ticks.

## [0.2.0] - 2026-12-05

### Added
- Zoom and pan on the time axis (chartjs-plugin-zoom): drag-select, ctrl+wheel, pinch, shift+drag; reset button and double-click.

## [0.1.1] - 2026-12-05

### Added
- Initial apexcharts-card-compatible time-series card on Chart.js 4.
