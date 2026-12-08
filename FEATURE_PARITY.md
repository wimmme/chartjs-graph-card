# Feature parity vs apexcharts-card

Matrix of `apexcharts-card` configuration keys and their status in `chartjs-graph-card`.
A feature is ✅ only when implemented **and** verified (local render harness or ha-test).

Legend: ✅ done · 🟡 partial · ⏸️ deferred (low priority) · ⬜ not yet · ➖ n/a (apex/ApexCharts-specific, no 1:1 need)

## Core / data

| Key | Status | Notes |
|---|---|---|
| `series[].entity` | ✅ | |
| `series[].attribute` | ✅ | |
| `series[].data_generator` | ✅ | `entity, start, end, hass, moment` in scope |
| `series[].transform` | ✅ | `x, hass, entity` in scope |
| `series[].statistics` | ✅ | `recorder/statistics_during_period`, period/type/align |
| `group_by` (duration/func/fill/start_with_last) | ✅ | funcs: raw/avg/min/max/last/first/median/sum/delta/diff |
| `graph_span` | ✅ | |
| `span` (start/end/offset) | ✅ | |
| `series[].offset` / `time_delta` | ✅ | |
| `series[].extend_to` (end/now) | ✅ | |
| `series[].fill_raw` | ✅ | |
| `update_interval` / `update_delay` | ✅ | |
| `all_series_config` | ✅ | |
| `config_templates` | 🟡 | implemented (`chartjs_graph_card_templates` or `apexcharts_card_templates` in Lovelace config); verify on ha-test |
| `cache` | ✅ | default on (apex parity); state history persisted to `localStorage`, primes on reload + delta-fetches. Statistics / `data_generator` never cached (apex scope). Best-effort; `cache: false` disables |
| server timezone | ✅ | honours HA profile "server time" (`hass.locale.time_zone==='server'`): shifts axis/tooltip/now/extremas/data to the server's wall-clock via Intl (no moment-timezone dep) |

## Chart types

| Type | Status | Notes |
|---|---|---|
| `line` | ✅ | |
| `area` | ✅ | |
| `column` | ✅ | |
| `scatter` | ✅ | points only (no line); per-point `color_threshold` |
| `pie` / `donut` | ✅ | one slice per series (value = last state); value/`percent` datalabels |
| `radialBar` | ✅ | concentric rings; value as % of y-axis min/max |

## Styling / display

| Key | Status | Notes |
|---|---|---|
| `series[].color` / `color_list` | ✅ | CSS vars resolved |
| `series[].type` curve (smooth/straight/stepline/monotoneCubic) | ✅ | |
| `series[].stroke_width` / `stroke_dash` | ✅ | |
| `series[].opacity` | ✅ | |
| `series[].invert` | ✅ | |
| `color_threshold` (line/area/column) | ✅ | below-lowest → lowest colour (apex behaviour) |
| `header_color_threshold` | ✅ | stepped (column) / interpolated (line) |
| `stacked` | ✅ | columns share a stack; lines independent |
| `series[].show.datalabels` | ✅ | value labels (chartjs-plugin-datalabels); `percent` on pie/donut; `total` basic |
| `series[].show.extremas` (true/time/min/max/min+time/max+time) | ✅ | markers + value (+time) labels |
| `yaxis` (multiple, min/max, decimals, align_to, opposite, id) | ✅ | min/max: number / `~soft` / `\|abs\|` / auto |
| `now` line (show/label/color) | ✅ | custom plugin |

## Header

| Key | Status | Notes |
|---|---|---|
| `header.show` / `title` | ✅ | |
| `header.show_states` | ✅ | |
| `header.colorize_states` | ✅ | + `header_color_threshold` |
| `header.standard_format` | ✅ | |
| `header.floating` | ✅ | |
| `series[].show.in_header` (true/raw/before_now/after_now) | ✅ | |
| `series[].show.name_in_header` / `null_in_header` / `zero_in_header` | ✅ | |
| `series[].show.as_duration` | ✅ | header value pretty-printed as a duration |
| `series[].header_actions` / `header.title_actions` | ✅ | tap/hold/double_tap → more-info/navigate/url/toggle/call-service/fire-dom-event; `header.disable_actions` honoured |
| `experimental.hidden_by_default` | ✅ | global default for `series[].show.hidden_by_default` |
| `show.loading` | ✅ | loading spinner (top-right) while a fetch is in flight |
| `show.last_updated` | ✅ | "last updated at …" timestamp (bottom-right) |
| `show.version` | ✅ | card version (bottom-left) |
| top-level `locale` | ✅ | overrides the date-label / tooltip / extremas / last_updated language (number format still follows HA `number_format`, as in apex) |

## Interaction / extras

| Key | Status | Notes |
|---|---|---|
| zoom / pan | ✅ | chartjs-plugin-zoom (native extra, not in apex) |
| `brush` (overview selector chart) | ✅ | `brush.selection_span` + `show.in_brush`; draggable/resizable window drives main x-range, follows new data at end |
| `apex_config` passthrough | 🟡 | common keys translated (legend/tooltip/grid/axis/height); rest ignored |
| `chartjs_options` | ✅ | native Chart.js options deep-merged |
| generic `apex_config.annotations` | ➖ | ApexCharts-specific; use `now` / `color_threshold` |

## Beyond apexcharts-card (Fase C — plotly / statistics-graph-card)

| Feature (source) | Status | Notes |
|---|---|---|
| statistics min/max band (statistics-graph-card) | ✅ | `series[].show.band` on a `statistics` series: shaded min/max envelope behind the mean line (opt-in; auto y-axis widened to fit) |

## Native Chart.js extras (not in apexcharts-card, plotly or statistics-graph-card)

All opt-in; a copied apex config renders identically. Each links to Chart.js docs in README.md.

| Feature | Status | Notes |
|---|---|---|
| `decimation` (LTTB / min-max) | ✅ | downsample dense raw-history line series; Chart.js built-in decimation plugin |
| `annotations[]` (threshold lines + zones) | ✅ | horizontal/vertical lines and shaded boxes with labels; own plugin, server-tz aware |
| `yaxis[].logarithmic` | ✅ | logarithmic y-axis (Chart.js `LogarithmicScale`) |
| `series[].gradient` | ✅ | gradient `area` fill fading to transparent at the baseline |
| `chart_type: radar` / `polarArea` | ✅ | two more Chart.js chart types (one value per series) |
| `chart_type: bubble` | ➖ | no clean size dimension for a time series — use `scatter` |

## Not planned (ApexCharts-specific)

- Raw `apex_config` features with no Chart.js equivalent (sparkline chrome, specific toolbar).
