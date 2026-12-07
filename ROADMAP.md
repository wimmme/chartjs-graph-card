# chartjs-card — Roadmap & releaseplan

> Een open-source Home Assistant Lovelace-kaart op **Chart.js 4** (MIT), bedoeld als
> **1-op-1 opvolger van `apexcharts-card`** nadat ApexCharts een (OEM-)licentie begon te
> vragen aan de card-developer. Werknaam tot nu toe `chartjs-graph-card`; de publieke naam
> wordt **`chartjs-card`** (custom element `custom:chartjs-card`).

Status: intern in ontwikkeling. Nog **niet** publiek. Werkwijze gemodelleerd op
`shellylanman` / `shellylanman-ha`.

---

## 0. Uitgangspunten

- **Licentie:** MIT. Alle runtime-deps MIT (chart.js, chartjs-adapter-moment, moment,
  parse-duration, chartjs-plugin-zoom, later chartjs-plugin-datalabels / -annotation).
- **Geïnspireerd op** apexcharts-card (ook MIT) — expliciet als opvolger, met zoveel mogelijk
  configuratie-compatibiliteit zodat bestaande apex-config grotendeels enkel `type` hoeft te
  wijzigen.
- **Intern eerst (Gitea), dan pas GitHub + HACS** — pas publiek "als we ver genoeg staan".
- **Geen AI-attributie** in commits/README/issues (Gitea én GitHub).
- **Testen op ha-test**, niet op productie. Dummy-data + een subset echte sensoren;
  test-dashboards mogen op ha-test aangemaakt worden.

## 1. Werkwijze (naar het model van shellylanman)

| Aspect | Afspraak |
|---|---|
| Versies | SemVer; git-tags `vX.Y.Z`; commits `release: vX.Y.Z` |
| Changelog | `CHANGELOG.md`, Keep-a-Changelog (`## [Unreleased]` + gedateerde secties, Added/Changed/Fixed) |
| Parity-tracking | `FEATURE_PARITY.md` — matrix vs apexcharts-card; ✅ enkel als geïmplementeerd **én** getest |
| Beslissingen | `DECISIONS.md` — genummerde beslissingen/fases |
| Docs | `README.md`, `ROADMAP.md`, `SECURITY.md`, `THIRD_PARTY_NOTICES.md`, `CONTRIBUTING.md`, `LICENSE` |
| CI/CD | `.github/workflows/test.yml` (lint/build/test) + `publish.yml` (build → release-asset `chartjs-card.js`) |
| HACS | `hacs.json` (`name`, `filename: chartjs-card.js`, `render_readme: true`) |
| Build | esbuild → `dist/chartjs-card.js` (ESM, minified, legal-comments eof) |

## 2. Hernoemen naar `chartjs-card` (eerst)

- [ ] Map/repo `chartcard` → interne repo-naam `chartjs-card`.
- [ ] Custom element + `customCards`-registratie: `chartjs-graph-card` → **`chartjs-card`**.
- [ ] Build-output `dist/chartjs-graph-card.js` → `dist/chartjs-card.js`; `package.json` name.
- [ ] Deploy-pad op HA `/config/www/chartjs-card/`; Lovelace-resource bijwerken (nieuwe URL,
      oude resource opruimen na migratie).
- [ ] Dashboards: `custom:chartjs-graph-card` → `custom:chartjs-card`.
- **Klaar wanneer:** de 2 bestaande chartjs-kaarten op de Graphs-tab renderen onder de
  nieuwe naam op ha-test.

## 3. Fase A — Eigen dashboards 100% op chartjs (dan apex weg)

Inventaris productie (9 apex-kaarten): WimDash Home (2), WimDash Graphs-referentie (2),
WimDash Zwembad (1), EnergieWim EnergieFlow (4). De **enige ontbrekende feature in eigen
gebruik** is `color_threshold` (NordPool-kaart in EnergieWim); `group_by` nog verifiëren.

- [ ] **`color_threshold`** implementeren (Chart.js `segment`-kleuring of per-punt kleuren).
- [ ] **`group_by`** (func + duration) verifiëren/afwerken tegen de Zonnepanelen-kaart.
- [ ] Alle 9 configs 1:1 overzetten en visueel vergelijken op **ha-test** (dummy + echte sensoren).
- [ ] Na akkoord: dezelfde wijziging op **productie** (Home, Zwembad, EnergieWim).
- [ ] **apexcharts-card** HACS-module verwijderen + resource opruimen.
- **Klaar wanneer:** geen `custom:apexcharts-card` meer in `.storage`, alles rendert op chartjs.

## 4. Fase B — Feature-parity met apexcharts-card (voor andere gebruikers)

Doel: een geloofwaardige 1:1 vervanger. Bijwerken in `FEATURE_PARITY.md`.
Nog te bouwen t.o.v. v0.2.2 (werklijst):

- [ ] `color_threshold` (zie Fase A) — ook de header-variant `header_color_threshold`.
- [ ] Charttypes: `pie`, `donut`, `radialBar` (Chart.js doughnut/pie; radialBar = doughnut+cutout).
- [ ] `stacked` (Chart.js gestapelde schalen).
- [ ] `datalabels` (chartjs-plugin-datalabels, MIT).
- [ ] `now`-lijn + annotaties (chartjs-plugin-annotation, MIT) — vervangt de huidige ad-hoc nu-lijn.
- [ ] `extremas` (min/max-markers per serie).
- [ ] `brush` (tweede mini-chart met selectie die de hoofd-chart stuurt).
- [ ] `config_templates` (herbruikbare config-blokken).
- [ ] `header` volledig (show_states, colorize_states, standard_format, acties).
- [ ] `cache` + server-timezone-afhandeling.
- [ ] Volledige `series.show.*` set + `all_series_config`.
- **Klaar wanneer:** de parity-matrix groen is voor de courante apex-configuraties, met tests.

## 5. Fase C — Beste features van plotly & statistics-graph-card

Na parity, de nuttigste extra's overwegen (apart blok in `FEATURE_PARITY.md`):

- [ ] **statistics-graph (ingebouwd/cataseven):** HA long-term statistics (uur/dag/maand,
      mean/min/max/sum) als databron naast `history`.
- [ ] **plotly:** range-slider, meerdere y-assen met vrije schaal, hover-unified tooltips,
      eenvoudige dynamische x-vensters.
- [ ] Beslissen wat waarde toevoegt vs. scope-creep (in `DECISIONS.md`).

## 6. Fase D — Interne release in Gitea

- [ ] Repo `wimmme/chartjs-card` op Gitea aanmaken; `gitea` remote toevoegen, push.
- [ ] Docs compleet (zie §1); `THIRD_PARTY_NOTICES.md` met alle MIT-deps.
- [ ] `.github/workflows` (draait ook op Gitea Actions indien beschikbaar; anders lokaal build).
- [ ] Interne versietag (bv. `v0.3.0`) + CHANGELOG-sectie.
- **Klaar wanneer:** bron + build reproduceerbaar in Gitea, intern bruikbaar.

## 7. Fase E — Publiek: GitHub + HACS

- [ ] `wimmme/chartjs-card` op GitHub (publiek), README met screenshots + migratiegids
      vanaf apexcharts-card.
- [ ] `hacs.json`, release met asset `chartjs-card.js`, semver-tag.
- [ ] (Optioneel) aanmelden bij HACS default; tot dan: custom repository.
- [ ] Geen AI-attributie; geschreven als wimmme.
- **Klaar wanneer:** installeerbaar via HACS als 1:1 apex-vervanger.

## 8. Opruimen (hoort bij Fase A)

Beslist: weg = **ja**. Grafana `ha-graphs` **blijft** (anonieme viewer niet terugdraaien).

- [ ] WimDash **Graphs-vergelijkingstab** volledig verwijderen (incl. apex-referentie, plotly,
      cataseven, echarts, en de chartjs-vergelijkingskaarten).
- [ ] HACS-modules deïnstalleren: `plotly-graph`, `statistics-graph-chart-card`,
      `echarts-raw-card` (+ custom-repo entry echarts).
- [ ] Helper-sensors/package van de experimenten (`packages/graphs_entso.yaml`:
      `elektriciteit_inkoop_nu`, `_verkoop_nu`, `prijsslot_nu`, `grafiek_zon_venster`)
      **pas verwijderen na** een usage-check (geen andere kaart/automatisatie die ze gebruikt).
- [ ] Lovelace-resources opruimen die niemand meer laadt.

## 9. Open vragen / nog te beslissen

- D-1: Interne Gitea-versiesprong — doorgaan op `v0.3.0` of fris `v0.1.0` voor de nieuwe naam?
- D-2: radialBar echt nodig voor parity, of "deviation" (zelden gebruikt)?
- D-3: Minimale HA-versie (`hacs.json` `homeassistant`).
- D-4: Hoe ver gaan met `apex_config`-passthrough-vertaling vs. enkel `chartjs_options`.
