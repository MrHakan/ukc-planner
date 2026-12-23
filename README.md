# UKC Planner

A browser-based planning and training tool for Dynamic Under Keel Clearance (UKC), ship squat, tidal windows and bridge air clearance, for deck officers and maritime students.

[![Live demo](https://img.shields.io/badge/live%20demo-mrhakan.github.io%2Fukc--planner-22c55e?style=for-the-badge&logo=githubpages&logoColor=white)](https://mrhakan.github.io/ukc-planner/)
![JavaScript](https://img.shields.io/badge/javascript-vanilla-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue?style=for-the-badge)](LICENSE)

![UKC Planner showing the result, a scale section of the ship under a bridge and an enlarged view of the water under the keel](docs/screenshot.webp)

> **Planning and training aid only.** This is not an ECDIS, an approved UKC management
> system or a navigational instrument. See the [safety note](#safety-note).

## Features

**Under keel clearance and squat**

- Static and dynamic UKC breakdown from the deepest draft (forward or aft); mean draft is used only for the block coefficient and blockage
- Density (dock-water) draft correction using the FWA
- Block coefficient from LBP, beam, draft and displacement, or a manual Cb override
- Three squat models: Barrass empirical blockage model, a simple confined-water estimate and a simple open-water estimate
- Barrass width of influence and sectional blockage factor; a channel wider than that is treated as open water
- Allowances for heel/list, waves, survey accuracy (CATZOC A1-C, or a manual value) and others
- UKC policy as a fixed value and/or a percentage of draft

**Speed advisor**

- Maximum safe speed that still meets every enabled clearance requirement
- Squat and UKC against speed, with the highest speed within limits marked
- Depth x speed squat table that includes the exact depth and speed of the passage

**Bridge / overhead clearance**

- Current bridge clearance from the charted vertical clearance and a user-defined reference tide, so no chart-datum convention is assumed
- Effective air draft with vertical-motion and survey allowances; optional squat credit (off by default, to stay conservative)
- Physical gap and margin against your required air clearance

**Tidal window planner**

- Enter official high and low water predictions; the tool interpolates between them (cosine curve) and checks every minute against the UKC and bridge requirements
- Reports the safe windows, the limiting constraint, the worst margin in each window and the speed ceiling at that point

**Workflow**

- Formula trace for every key calculation
- Scale section of the bridge, ship and seabed, and an enlarged view of what uses up the water under the keel
- Scenario comparison, save/load in the browser and a printable report
- Day and night palettes, phone layout and keyboard-readable charts
- Runs entirely in the browser and loads nothing from other sites

## Formulas used for bridge clearance

```text
current bridge clearance = charted vertical clearance + charted-clearance reference tide - current tide
effective air draft      = vessel air draft + vertical-motion allowance + bridge/survey allowance - optional squat credit
physical gap             = current bridge clearance - effective air draft
air-clearance margin     = physical gap - required air-clearance margin
```

## Usage

Open the [live app](https://mrhakan.github.io/ukc-planner/), enter the vessel particulars,
waterway data and allowances, and read the UKC and air-clearance results. Use
**Save passage** to keep a scenario in the browser and **Print** for a paper copy.

Run it locally (no build step, no dependencies):

```bash
git clone https://github.com/MrHakan/ukc-planner.git
cd ukc-planner
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Tests

`calc-engine.js` has no UI dependencies and runs under Node.js:

```bash
node tests/calculation.mjs
```

The GitHub Pages workflow runs these regression tests and a syntax check before every deployment.

## Project structure

| File | Purpose |
| --- | --- |
| `index.html`, `styles.css` | UI |
| `calc-engine.js` | UKC, squat, bridge-clearance and tidal-window calculations |
| `visuals.js` | Scale drawings and charts (SVG, no library) |
| `app.js` | Form handling, results, tables, scenarios and report |
| `fonts/` | B612 and Saira Semi Condensed, under the SIL Open Font License |
| `tests/calculation.mjs` | Regression tests for the calculation engine |

## Safety note

This project is an educational and passage-planning sandbox, not an ECDIS, approved UKC
management system, hydrographic product, bridge-clearance authority or navigational
instrument. Do not use it as the only basis for a navigation decision.

Verify vessel particulars, drafts, air draft, official tide predictions, bathymetry, charted
vertical clearance and its reference level, bridge notes, CATZOC/survey uncertainty, the squat
method, environmental allowances, company SMS requirements and all safety margins against
approved procedures and official publications.

The tidal interpolation is an approximation for planning; official tide predictions remain
the authoritative source. CATZOC D and U intentionally do not get a numeric accuracy value;
the tool asks for a manual allowance that is at least the CATZOC C value.

## License

GPL-3.0. See [LICENSE](LICENSE).
