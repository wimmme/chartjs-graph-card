# chartjs-graph-card

A [Home Assistant](https://www.home-assistant.io/) Lovelace custom card for graphing
entity history, built on **[Chart.js 4](https://www.chartjs.org/)** (MIT).

It is designed as a **drop-in alternative to
[`apexcharts-card`](https://github.com/RomRider/apexcharts-card)**: it uses the configuration
schema of apexcharts-card v2.2.3, so in most cases you only change the card type.

```yaml
# before
type: custom:apexcharts-card
# after
type: custom:chartjs-graph-card
```

Everything else about your existing `apexcharts-card` configuration keeps working. See
[`FEATURE_PARITY.md`](FEATURE_PARITY.md) for the full key-by-key status and the few
cosmetic exceptions.

![chartjs-graph-card examples (dark)](docs/screenshot-dark.png)

<details>
<summary>Light theme</summary>

![chartjs-graph-card examples (light)](docs/screenshot-light.png)

</details>

Charts build in on load:

![build-up animation](docs/demo.gif)

## Why

This card is for people who like the `apexcharts-card` configuration but prefer charts drawn
by the MIT-licensed Chart.js, or who want one of the [extras](#native-chartjs-extras-beyond-apexcharts-card)
below. Existing dashboards can switch without learning a different chart config.

`apexcharts-card` itself is actively maintained. If it works well for you, there is no need to
switch. Features added to it in v3 and later are not automatically available here.

## Features

- Chart types: `line`, `area`, `column`, `scatter`, `pie`, `donut`, `radialBar`, `radar`, `polarArea`
- `graph_span`, `span` (start/end/offset), `update_interval`, `update_delay`
- Data: `data_generator`, `transform`, `statistics`, `group_by` (all funcs), `offset`,
  `time_delta`, `extend_to`, `fill_raw`
- Styling: per-series `color`/`color_list`, curves, `stroke_width`/`stroke_dash`,
  `opacity`, `invert`, `color_threshold`, `stacked`, datalabels, extremas
- Multiple y-axes (`min`/`max` as number / `~soft` / `|abs|` / `auto`, `decimals`,
  `align_to`, `opposite`, `id`)
- Header with states, `colorize_states`, `header_color_threshold`, `as_duration`,
  and tap/hold/double-tap `header_actions` / `title_actions`
- `now` line, `brush` overview selector, zoom/pan
- `config_templates`, `all_series_config`
- Server-timezone rendering when the HA profile uses "server time"
- `cache` (default on): state history persisted to the browser so a reload paints fast
- Cosmetic card chrome: `show.loading`, `show.last_updated`, `show.version`, top-level `locale`

### Native Chart.js extras (beyond apexcharts-card)

These are features Chart.js offers that the original cards did not. All are **opt-in**, so a
copied `apexcharts-card` config renders identically until you add them.

- **`decimation`** — downsample dense raw-history line series before drawing, for smoother,
  lighter long spans. `decimation: true` or
  `decimation: {algorithm: lttb|min-max, samples: N}`.
  ([Chart.js docs](https://www.chartjs.org/docs/latest/configuration/decimation.html))
- **`annotations`** — threshold lines and shaded zones over the chart:
  `{y: 25}` (horizontal line), `{x: <ts>}` (vertical line), `{y_min, y_max}` (zone),
  `{x_min, x_max}` (time zone); each with `color`, `label`, `dash`, `opacity`.
  (inspired by [chartjs-plugin-annotation](https://www.chartjs.org/chartjs-plugin-annotation/latest/))
- **`yaxis[].logarithmic: true`** — logarithmic y-axis.
  ([Chart.js docs](https://www.chartjs.org/docs/latest/axes/cartesian/logarithmic.html))
- **`series[].gradient: true`** — gradient `area` fill fading to transparent at the baseline.
- **`chart_type: radar` / `polarArea`** — two more Chart.js chart types.
  ([Chart.js docs](https://www.chartjs.org/docs/latest/charts/area.html))

## Installation

### Marketplace / HACS (recommended)

[![Open this repository in your Home Assistant Marketplace / HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=wimmme&repository=chartjs-graph-card&category=plugin)

Click the button above to open it directly in your instance, or:

1. Open **Settings → Marketplace** (HA 2026.11+) or **HACS** (2026.10 and older).
2. Until this card is in the default catalog, add it as a **custom repository**:
   `wimmme/chartjs-graph-card`, category **Dashboard / Plugin**. (The button above does this for you.)
3. Install it, then add a card with `type: custom:chartjs-graph-card`.

### Manual

1. Download `chartjs-graph-card.js` from the [latest release](https://github.com/wimmme/chartjs-graph-card/releases/latest).
2. Copy it to `config/www/chartjs-graph-card/chartjs-graph-card.js`.
3. Add a dashboard resource (Settings → Dashboards → ⋮ → Resources):
   - URL: `/local/chartjs-graph-card/chartjs-graph-card.js`
   - Type: JavaScript Module
4. Add a card with `type: custom:chartjs-graph-card`.

## Example

```yaml
type: custom:chartjs-graph-card
header:
  show: true
  title: Electricity price
graph_span: 48h
span:
  start: day
series:
  - entity: sensor.electricity_price
    type: column
    color_threshold:
      - value: 0.10
        color: '#2ecc71'
      - value: 0.30
        color: '#e74c3c'
now:
  show: true
  label: Now
```

## Development

```bash
npm install
npm run build      # bundles src/card.js -> dist/chartjs-graph-card.js (esbuild)
npm test           # renders the test pages in headless Chrome and checks every card
```

Open `test/index.html` (served over http) for a standalone render harness with mock
Home Assistant data.

## Credits & inspiration

- **[`apexcharts-card`](https://github.com/RomRider/apexcharts-card)** by RomRider (MIT) — the
  configuration design and behaviour this card follows. The rendering is written for Chart.js,
  but parts of the code, such as the config templates, history bucketing, aggregation and
  y-axis alignment, are derived from the apexcharts-card v2.2.3 source. Its copyright notice
  and license are in [`NOTICE`](NOTICE). All credit for the original config language and ideas
  goes to its author.
- **[plotly-graph-card](https://github.com/dbuezas/lovelace-plotly-graph-card)** and
  **[statistics-graph-card / HA core statistics-graph]** — inspiration for a few extras:
  the brush/range selector, long-term statistics as a source, and the statistics min/max band.
- **[Chart.js](https://www.chartjs.org/)** (MIT) — the rendering engine, and the source of the
  native extras (decimation, logarithmic scale, radar/polarArea, gradient fills).

### Tested & compared against

Verified by copying real `apexcharts-card` configurations unchanged (only the `type` line
swapped) and checking they render identically, on a live Home Assistant 2026.12 install with
production dashboards (electricity-price bar/line cards, NordPool, PV/solar, statistics).
Behaviour was cross-checked key-by-key against the `apexcharts-card` source, and the extra
ideas against `plotly-graph-card` and the statistics-graph card. See
[`FEATURE_PARITY.md`](FEATURE_PARITY.md) and [`DECISIONS.md`](DECISIONS.md).

## License

[MIT](LICENSE). Parts derived from apexcharts-card: MIT, see [`NOTICE`](NOTICE).
