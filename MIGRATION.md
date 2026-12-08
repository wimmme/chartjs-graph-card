# Migrating from apexcharts-card

`chartjs-graph-card` reads the same configuration schema as
[`apexcharts-card`](https://github.com/RomRider/apexcharts-card), so migrating is, in almost
every case, a one-line change.

## The one change you must make

```yaml
# before
type: custom:apexcharts-card
# after
type: custom:chartjs-graph-card
```

Everything else in your card config — `series`, `graph_span`, `span`, `group_by`, `yaxis`,
`header`, `now`, `brush`, `color_threshold`, `transform`, `data_generator`, `statistics`,
`config_templates`, `all_series_config`, … — keeps the same keys and behaviour.

## Install it first

1. Add `chartjs-graph-card` through HACS / the Marketplace (or copy
   `dist/chartjs-graph-card.js` to `config/www/chartjs-graph-card/` and register it as a
   `JavaScript Module` dashboard resource at `/local/chartjs-graph-card/chartjs-graph-card.js`).
2. Swap the `type:` on each card.
3. You can keep `apexcharts-card` installed side by side during the switch — the two cards use
   different element names and do not collide.

## Two details worth knowing

- **config_templates store key.** If you use `config_templates`, the Lovelace store key is
  `chartjs_graph_card_templates`. For a smooth migration the old `apexcharts_card_templates`
  key is still read as a fallback, so existing templates keep working untouched.
- **Cosmetic-only differences.** A handful of apexcharts-card keys are purely cosmetic and were
  matched 1:1 (`show.loading`, `show.last_updated`, `show.version`, top-level `locale`). Number
  formatting follows your Home Assistant `number_format`, exactly as before. See
  [`FEATURE_PARITY.md`](FEATURE_PARITY.md) for the full key-by-key status.

## Nothing to change in your data

History, statistics and `data_generator` all work the same way. The card fetches incrementally
and (with `cache`, on by default) persists history so a reload paints quickly — no config needed.

## Once you're migrated, there's more

`chartjs-graph-card` adds opt-in extras that Chart.js makes possible and apexcharts-card did not:
`decimation`, `annotations` (threshold lines + zones), logarithmic y-axes, gradient area fills,
and the `radar` / `polarArea` chart types. They are all off until you add them, so your migrated
config is unaffected. See the [README](README.md).
