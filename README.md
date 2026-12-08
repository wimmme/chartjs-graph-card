# chartjs-card

A [Home Assistant](https://www.home-assistant.io/) Lovelace custom card for graphing
entity history, built on **[Chart.js 4](https://www.chartjs.org/)** (MIT).

It is designed as a **1:1 drop-in successor to
[`apexcharts-card`](https://github.com/RomRider/apexcharts-card)** (now archived): the
configuration schema is the same, so in most cases you only change the card type.

```yaml
# before
type: custom:apexcharts-card
# after
type: custom:chartjs-card
```

Everything else about your existing `apexcharts-card` configuration keeps working. See
[`FEATURE_PARITY.md`](FEATURE_PARITY.md) for the full key-by-key status and the few
cosmetic exceptions.

## Why

`apexcharts-card` was archived by its author. This card re-implements its behaviour on
the actively maintained, MIT-licensed Chart.js, so existing dashboards keep working
without migrating to a different chart config.

## Features

- Chart types: `line`, `area`, `column`, `scatter`, `pie`, `donut`, `radialBar`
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

## Installation (manual)

1. Copy `dist/chartjs-card.js` to `config/www/chartjs-card/chartjs-card.js`.
2. Add a dashboard resource (Settings → Dashboards → ⋮ → Resources):
   - URL: `/local/chartjs-card/chartjs-card.js`
   - Type: JavaScript Module
3. Add a card with `type: custom:chartjs-card`.

(HACS / Marketplace distribution is planned for a later release.)

## Example

```yaml
type: custom:chartjs-card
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
npm run build      # bundles src/card.js -> dist/chartjs-card.js (esbuild)
```

Open `test/index.html` (served over http) for a standalone render harness with mock
Home Assistant data.

## Credits

Configuration design and behaviour follow
[`apexcharts-card`](https://github.com/RomRider/apexcharts-card) by RomRider (MIT).
This is an independent re-implementation on Chart.js, not a fork of its source.

## License

[MIT](LICENSE)
