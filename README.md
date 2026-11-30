# Beyond the First Paycheck

**Recent graduates should compare cities by what's left over each month, not just what they earn.**

A scrollytelling data story for CS 1710 that follows a new grad weighing two entry-level job offers across 40 U.S. metros.

- **Live site:** <https://iqin05.github.io/CS1710-Final-Project/>
- **Code (GitHub):** <https://github.com/iqin05/CS1710-Final-Project>

Every push to the `main` branch rebuilds and republishes the live site automatically (see [Deploying](#deploying)).

## What the story shows

The reader holds two Business and Finance offers: **New York at $83,265** and **Detroit at $64,802**. New York pays $18,463 more a year. The story follows the questions a new grad would ask, one section at a time:

1. **Title screen.** Each offer is a pile of cash that flies off into taxes, rent and everyday costs.
2. **The hook.** Both offer emails arrive on "your computer," and a map shows two cities the reader has never lived in.
3. **Jobs.** How many openings each city has, adjusted for city size, and whether more openings mean better pay. The reader can filter by industry and region and select cities across two linked charts.
4. **Rising insights.** What each city hires new grads for, what rent costs and how much of take-home pay it takes, and how people get to work. Then everything combined: what's left over each month and how long it takes to save $10,000.
5. **Main message.** Salary against what's left over for all 40 metros. Pay rises with the cost of living, so a bigger salary rarely means more left over (correlation −0.34). The reader can filter by region and brush metros to see where their pay goes.
6. **Next steps.** A month of each offer as a waterfall of pay, taxes, rent and everyday costs. In the last step the reader can try other cities, fields and salaries.

The punchline: Detroit saves $10,000 in 7.4 months, while New York, despite the higher salary, has about $1 a month left over.

## Requirements

To run and edit the site:

- **[Git](https://git-scm.com/downloads)**, to download the code.
- **[Node.js](https://nodejs.org/) 22 or newer**, which includes **npm**. The live site is built with Node 22. Check yours with `node --version`.
- **A modern browser** (Chrome, Firefox, Safari or Edge).
- **A code editor.** Optional, but [VS Code](https://code.visualstudio.com/) with the official **Svelte for VS Code** extension gives syntax highlighting and error checking for `.svelte` files.

Only to rebuild the data (not needed to work on the site, since the cleaned CSVs are already in the repo):

- **Python 3** with **pandas**, **numpy** and **openpyxl** (`pip install pandas numpy openpyxl`).
- The raw source files. They aren't in the repo; see [Rebuilding the data](#rebuilding-the-data).

## Getting started

1. **Download the code** and move into the site folder:

   ```sh
   git clone https://github.com/iqin05/CS1710-Final-Project.git
   cd CS1710-Final-Project/svelte-site
   ```

   All `npm` commands run from inside `svelte-site/`. The top-level folder has no `package.json`.

2. **Install the libraries** (one time, and again whenever `package.json` changes):

   ```sh
   npm install
   ```

3. **Start the development server:**

   ```sh
   npm run dev
   # or start it and open the site in a new browser tab
   npm run dev -- --open
   ```

   The site runs at <http://localhost:5173>. Saving a file reloads the page automatically. Stop the server with `Ctrl+C`.

## Building

To make the production version of the site:

```sh
npm run build      # writes the finished static site to build/
npm run preview    # serves build/ at http://localhost:4173 to check it
```

`build/` is generated and ignored by Git, so never edit it; change the files in `src/` and `static/` and rebuild. The project uses [`@sveltejs/adapter-static`](https://svelte.dev/docs/kit/adapter-static), which prerenders the whole story into one static page that any file host can serve.

## Deploying

The live site is hosted on **GitHub Pages** and deployed by GitHub Actions (`.github/workflows/pages.yml`):

1. Push (or merge a pull request) to `main`.
2. The workflow installs the libraries with Node 22, runs `npm run build` in `svelte-site/`, and publishes `build/`.
3. About a minute later the live site updates. Progress and any errors show in the repo's **Actions** tab.

On GitHub Pages the site lives under `/CS1710-Final-Project/`, not at the root, so the workflow builds with `BASE_PATH=/CS1710-Final-Project`. Locally you don't set it and the site runs at the root. To link to a file in `static/` from code, use SvelteKit's `asset()` (from `$app/paths`) so the link works in both places.

If you don't have push access, fork the repo and open a pull request. To host your own copy from a fork, go to the fork's **Settings → Pages**, set **Source** to **GitHub Actions**, and change `BASE_PATH` in the workflow to your fork's repo name.

## Working on the project

### Where to start

- **Change the story's words or the order of sections:** `svelte-site/src/routes/+page.svelte`. Text that depends on the data (rankings, dollar amounts) is computed in `svelte-site/src/lib/story.js`.
- **Change a chart:** each chart is its own component in `svelte-site/src/lib/` (see [Site code](#site-code) for which file is which).
- **Change colors, fonts or the style of filters and buttons:** `svelte-site/src/app.css`.
- **Change how the data is read or the savings formula:** `svelte-site/src/lib/data.js`.

### Conventions

- **Plain JavaScript, no TypeScript.** Svelte 5 runes throughout (`$state`, `$derived`, `$effect`, `$props`); no `export let`, `$:` or `<slot>`.
- **Svelte draws the data marks** (bars, dots, lines) with `{#each}`. D3 computes scales, formats, and correlations, and is allowed to touch the page only inside a dedicated axis or brush `<g>` element. Never add marks with `d3.select().append()`.
- **Import shared code with `#lib/...`** (e.g. `import { f$ } from '#lib/data.js'`), set up in `package.json` under `imports`.
- **One component per `.svelte` file** in `src/lib/`. The page (`+page.svelte`) owns the shared state, such as the two offers, and passes it to components as props.
- **Every CSV value loads as a string.** `data.js` converts the columns to numbers once, on load; reuse its helpers rather than re-parsing.

### Checking your work

There are no automated tests. A change is done when:

1. `npm run dev` shows no errors in the terminal or in the browser's developer console, including while you scroll the whole story and use the filters, brushes and offer editor; and
2. `npm run build` finishes without errors (this is what the deploy runs).

## Repo layout

| Folder | What's in it |
| --- | --- |
| `svelte-site/` | The site: a SvelteKit app. All `npm` commands run here. |
| `svelte-site/src/` | The site's code (see [Site code](#site-code)). |
| `svelte-site/static/` | Files served as-is: the cleaned CSVs the site loads, plus [`data_README.md`](https://github.com/iqin05/CS1710-Final-Project/blob/main/svelte-site/static/data_README.md), which documents them. |
| `data_cleaning/` | `build.py`, the Python script that cleans and merges the raw sources into the CSVs. |
| `brainstorm/` | Design work: `sketches/`, `color_palettes/`, `prototypes/` (screenshots of earlier prototypes) and `resources/` (the storyboard and the FT Visual Vocabulary). |
| `.github/workflows/` | `pages.yml`, which builds and deploys the site on every push to `main`. |

### Site code

Paths below are inside `svelte-site/`. The page is one prerendered static page: a title screen, the hook, then four stages. Each stage is a `StepStory`, with text cards on the left and a pinned visual on the right.

| File | What it does |
| --- | --- |
| **Page** | |
| `src/routes/+page.svelte` | Section order, each stage's text and visuals, footer, and the two offers every section shares |
| `src/routes/+page.server.js` | Works out the default offers at build time, so the title screen draws in the first paint |
| `src/routes/+layout.svelte`, `+layout.js` | Fonts, the shared hand-drawn SVG filter, prerender setting |
| `src/lib/Scrolly.svelte` | Scroll index (Scrollama): tracks the active scene, previous / next step buttons |
| `src/lib/StepStory.svelte` | One stage: text steps left, pinned visual right, cross-fades between visuals |
| `src/lib/story.js` | Step text computed from the data and the reader's two offers |
| **Title screen** | |
| `src/lib/TitleScreen.svelte` | Two piles of cash (Offer A and B) that fly off into taxes, rent and everyday costs |
| **Hook** | |
| `src/lib/Hook.svelte` | "Your computer": the inbox with both offer emails, then a zoomable U.S. map of the two cities |
| `src/lib/Inbox.svelte` | The mail client the hook opens on |
| `src/lib/Taskbar.svelte` | The taskbar along the bottom of the hook |
| **Jobs** | |
| `src/lib/Proto1.svelte` | Top cities by opportunity (bars, with industry and region filters) linked to opportunity vs. pay (scatter) |
| **Rising insights** (the two offer cities highlighted among all 40 metros) | |
| `src/lib/Industries.svelte` | What each offer city hires new grads for, by field |
| `src/lib/Rent.svelte` | Studio rent vs. rent share of take-home pay |
| `src/lib/Commute.svelte` | Commute time vs. share commuting without a car |
| `src/lib/Timeline.svelte` | What's left over each month and months to a savings goal |
| **Main message** | |
| `src/lib/Message.svelte` | Salary vs. what's left over, colored by region, with a region filter and a brush |
| `src/lib/BudgetBreakdown.svelte` | Linked to the scatter: where a month's pay goes for the shown and brushed metros |
| **Next steps** | |
| `src/lib/Waterfall.svelte` | One month of each offer as a waterfall; editable in the "try other offers" step |
| `src/lib/OfferEditor.svelte` | The editable offer letter used by the waterfall |
| **Shared** | |
| `src/lib/data.js` | CSV loading, formatters, the savings formula, field rankings |
| `src/lib/geo.js` | U.S. state shapes, projection, label spots |
| `src/lib/axis.js` | Axis helper (D3 draws only inside axis `<g>` elements) |
| `src/lib/tooltip.svelte.js`, `Tooltip.svelte` | The one shared tooltip |
| `src/lib/SketchBox.svelte` | Hand-drawn box behind narration and text cards |
| `src/app.css` | Colors, type and shared control styles (filters, dropdowns, toggles) |
| `vite.config.js` | Build settings: static adapter, `BASE_PATH`, Svelte 5 runes mode |

## Rebuilding the data

You only need this to change the data itself. The site reads the cleaned CSVs already in `svelte-site/static/`.

```sh
cd data_cleaning
python3 build.py ../svelte-site/static
```

`build.py` reads the raw downloads from `data_cleaning/raw/`, which is **not in the repo**. Download them from the sources listed in [`data_README.md`](https://github.com/iqin05/CS1710-Final-Project/blob/main/svelte-site/static/data_README.md) into that folder first. That README also explains each cleaning step, every column, and the data's known quirks.

## Libraries and credits

All JavaScript libraries install with `npm install`; versions are pinned in `svelte-site/package.json`.

| Library | Version | What it's used for |
| --- | --- | --- |
| [Svelte](https://svelte.dev/) | 5.57 | Components and every chart's marks |
| [SvelteKit](https://svelte.dev/docs/kit) | 3.0 | The app framework: routing, build-time prerendering |
| [@sveltejs/adapter-static](https://svelte.dev/docs/kit/adapter-static) | 4.0 | Builds the site as static files for GitHub Pages |
| [Vite](https://vite.dev/) (+ `@sveltejs/vite-plugin-svelte`) | 8.3 (7.2) | Dev server and build tool |
| [D3](https://d3js.org/) | 7.9 | Scales, axes, number formats, CSV loading, brushes, map projection |
| [Scrollama](https://github.com/russellsamora/scrollama) | 3.2 | Detects which story step is on screen as the reader scrolls |
| [TopoJSON Client](https://github.com/topojson/topojson-client) | 3.1 | Turns the compact map data into U.S. state shapes |
| [U.S. Atlas](https://github.com/topojson/us-atlas) | 3.0 | U.S. state boundaries (from the Census Bureau) for the hook's map |
| [Google Fonts](https://fonts.google.com/): [Figtree](https://fonts.google.com/specimen/Figtree), [Comic Relief](https://fonts.google.com/specimen/Comic+Relief) | — | Body text, and the hand-drawn narration labels (loaded from Google's servers in `+layout.svelte`) |

Data cleaning uses [pandas](https://pandas.pydata.org/), [NumPy](https://numpy.org/) and [openpyxl](https://openpyxl.readthedocs.io/).

Chart types follow the [FT Visual Vocabulary](https://github.com/Financial-Times/chart-doctor/tree/main/visual-vocabulary).

### Data sources

The site uses two CSVs, `cities.csv` and `city_by_field.csv`, built from:

- **[EPI Family Budget Calculator](https://www.epi.org/resources/budget/)** (2026 edition): monthly budget for one adult — rent, food, transportation, healthcare, other necessities, taxes
- **[BLS Occupational Employment and Wage Statistics](https://www.bls.gov/oes/tables.htm)** (May 2025): entry-level jobs and wages by metro
- **[BLS Employment Projections, Table 5.4](https://www.bls.gov/emp/tables/education-and-training-by-occupation.htm)** (2025): which occupations count as entry-level for new grads
- **[Census American Community Survey](https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/)** 1-year (2024): commuting

How the data was cleaned, every column, the full source list, and the data's known quirks are in [`svelte-site/static/data_README.md`](https://github.com/iqin05/CS1710-Final-Project/blob/main/svelte-site/static/data_README.md).
