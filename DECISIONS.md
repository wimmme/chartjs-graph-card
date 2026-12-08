# Decisions

Numbered decisions for `chartjs-card` (newest first within each phase).

## Fase C — plotly / statistics-graph-card evaluation (2026-12-08)

Goal of Fase C (roadmap §5): adopt the *useful* extras from `plotly-graph-card` and
`statistics-graph-card`, and explicitly decide value vs. scope-creep.

Status of the candidate features:

| Candidate (source) | Status in chartjs-card | Decision |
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
- **D-3 (min HA version):** not yet pinned; decide when writing `hacs.json` in Fase E.
- **D-4 (apex_config passthrough):** translate only the common keys
  (`legend`/`tooltip`/`grid`/`axis`/`height`); everything else goes through
  `chartjs_options`. Full ApexCharts-option emulation is out of scope.

## Config-compatibility (2026-12-08)

Audited every `apexcharts-card` config key against `chartjs-card` (see `FEATURE_PARITY.md`):
no `setConfig` crash on any valid apex config; the only non-matching keys are cosmetic
(`show.loading` / `show.last_updated` / `show.version`, top-level `locale`). A user can copy
an existing apexcharts-card config and only change `type: custom:apexcharts-card` →
`type: custom:chartjs-card`.
