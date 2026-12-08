# Decisions

Numbered decisions for `chartjs-graph-card` (newest first within each phase).

## Fase C — plotly / statistics-graph-card evaluation (2026-12-08)

Goal of Fase C (roadmap §5): adopt the *useful* extras from `plotly-graph-card` and
`statistics-graph-card`, and explicitly decide value vs. scope-creep.

Status of the candidate features:

| Candidate (source) | Status in chartjs-graph-card | Decision |
|---|---|---|
| Range-slider / overview selector (plotly) | Done — implemented as `brush` (v0.6.0) | Covered, no action |
| Multiple y-axes, free scale (plotly) | Done — `yaxis[]` with per-axis min/max/decimals/opposite/id | Covered, no action |
| Unified hover tooltip (plotly) | Done — Chart.js `interaction.mode: index` shows all series | Covered, no action |
| Dynamic x-window / pan (plotly) | Done — `chartjs-plugin-zoom` (wheel/pinch/drag + pan) | Covered, no action |
| Long-term statistics as a data source (statistics-graph) | Done — `series[].statistics` (`statistics_during_period`, period/type/align) | Covered, no action |
| **Min/max band around a mean line** (statistics-graph) | **Not implemented** | **Candidate — the one genuinely new feature** |
| Period chips / UI period switcher (statistics-graph) | Not implemented | Low value — `graph_span`/`group_by` already cover it; adds UI surface. Defer |

### D-C1: min/max band — DONE (v0.10.0)
`statistics-graph-card`'s signature feature is drawing the `mean` as a line with the
`min`..`max` range shaded behind it (one statistic entity, three values). apexcharts-card
has no equivalent. Implemented as opt-in `series[].show.band` (plugin-drawn so the 1:1
dataset↔series mapping stays intact; an auto y-axis is widened to fit the band). User
approved building it; the period-switcher UI was declined as scope-creep.

## Project decisions (from roadmap §9)

- **D-1 (version):** continued on the existing `v0.3.x` line rather than resetting to
  `v0.1.0` for the rename — history is internal and continuous; now at `v0.9.0`.
- **D-2 (radialBar):** implemented (v0.5.0). Cheap on Chart.js (concentric doughnuts) and
  part of a credible 1:1 claim, so kept despite being rarely used.
- **D-3 (min HA version):** left unconstrained in `hacs.json` (no `homeassistant` floor). The card
  uses long-stable front-end APIs (`history/history_during_period`, `recorder/statistics_during_period`
  with `min`/`max`/`mean` types, `sections` dashboards), available since ~2023; an artificial floor
  would only block users without benefit. Revisit only if a version-specific bug surfaces.
- **D-4 (apex_config passthrough):** translate only the common keys
  (`legend`/`tooltip`/`grid`/`axis`/`height`); everything else goes through
  `chartjs_options`. Full ApexCharts-option emulation is out of scope.

## Config-compatibility (2026-12-08)

Audited every `apexcharts-card` config key against `chartjs-graph-card` (see `FEATURE_PARITY.md`):
no `setConfig` crash on any valid apex config. A user can copy an existing apexcharts-card
config and only change `type: custom:apexcharts-card` → `type: custom:chartjs-graph-card`.

### D-5: close the last cosmetic gaps (v0.11.0)
The audit left four keys unmatched (cosmetic only): `show.loading` / `show.last_updated` /
`show.version` and top-level `locale`, plus `cache` (deferred as low-value). User asked to build
them anyway for true 1:1 parity ("ikzelf zou er niet over vallen, anderen wss wel"). All five now
implemented:
- `cache` mirrors apex's model (persist state history, prime + delta-fetch on reload; statistics /
  `data_generator` excluded) by reusing the existing incremental `canAppend` path — `force` now
  only bypasses the refetch throttle instead of forcing a full refetch (a full refetch is still
  triggered by resetting `lastFetch = 0`, as the theme-change path does). Best-effort, default on.
- cosmetic keys are card chrome drawn in `_renderShell` (spinner / last_updated / version); the
  spinner toggles its `.on` class around each fetch.
- `locale` routes through a new `getLang(hass, config)` helper (`config.locale || hass language`).
  It overrides the date-label language only; number formatting still follows HA `number_format`,
  exactly as apexcharts-card does.

### D-6: native Chart.js extras (v0.12.0)
With the 1:1 goal met, added features Chart.js offers that none of apexcharts-card / plotly /
statistics-graph had, as extra motivators to choose this card. All opt-in (a copied apex config is
unchanged): `decimation` (built-in LTTB/min-max plugin), `annotations[]` (threshold lines + shaded
zones, own `annoPlugin`, server-tz aware), `yaxis[].logarithmic` (LogarithmicScale), `series[].gradient`
(canvas gradient area fill), and `chart_type: radar` / `polarArea` (reuse the circular render path +
a radial scale). **`bubble` deliberately skipped** — its size dimension has no clean mapping onto a
time series; `scatter` covers the 2-D case. Bundle grew ~9 KB (extra controllers/scales). Documented
in README with links to the Chart.js docs for each.

### D-7: public name + release (v1.0.0, Fase E)
Before publishing, a name check found `chartjs-card` is already taken by `plckr/chartjs-card` (active
HACS card) which registers the exact same custom element — a hard collision (two `customElements.define`
with the same tag cannot coexist). `apexcharts-card-ng` is also taken (a still-on-ApexCharts fork).
Renamed to **`chartjs-graph-card`** (repo + element + `dist/chartjs-graph-card.js`), which is free and
was the project's original working name — i.e. this reverts the earlier chartjs-graph-card→chartjs-card
rename. Production migrated in step (file path, resource URL, the 7 cards' `type:`). Tagged **v1.0.0**
for the public debut: full 1:1 parity + native extras, verified on a live HA install. The
`config_templates` store key became `chartjs_graph_card_templates` (keeps the `apexcharts_card_templates`
fallback). Added `hacs.json` + `MIGRATION.md`.
