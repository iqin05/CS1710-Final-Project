# Post-grad city dataset: 40 metros · 447 city × field rows · 4,538 city × occupation rows · 680 city × year rows

Cleaned, merged data for 40 U.S. metro areas covering entry-level jobs and pay, cost of living, rent, commuting, demographics, and change over time. It feeds the data story *Beyond the First Paycheck*, which compares two job offers by what's left over each month rather than by salary.
for t
This README covers how the data is built (the cleaning script), what is in it (files, columns, sources), the numbers the site actually uses, and the data's known quirks. SvelteKit serves everything in this folder from the site root, so the site loads the CSVs with `d3.csv`.

## How the data is built

All four CSVs are written by one script, `data_cleaning/build.py`. To rebuild them, run from the `data_cleaning/` folder (needs pandas + openpyxl):

```sh
python3 build.py ../svelte-site/static
```

The argument is the output folder. The script reads the raw downloads from `data_cleaning/raw/`, which is **not in the repo**; get them from the links under [Sources](#sources) first.

What the script does, in order:

1. **Picks the 40 metros.** A hand-made list gives each city its state, region, CBSA code (the Census metro ID used by BLS, ACS and BEA), its matching EPI area name, and map coordinates. The CBSA code is the key every other source is joined on.
2. **Cost of living (EPI).** Keeps the single-adult, no-children budget rows, divides each annual category by 12 for monthly costs, and computes an effective tax rate (taxes ÷ total budget). It stops with an error if any city's EPI area isn't found.
3. **Defines an "entry-level grad job" (BLS EP Table 5.4).** Keeps the 132 occupations that typically need a bachelor's degree and no work experience.
4. **Jobs and pay (BLS OEWS).** Keeps those occupations in the 40 metros. Wages BLS marks as `#` (above its $239,200 top code) are set to $239,200; suppressed values (`*`, `**`) become blank. Each occupation is grouped into a career field by the first two digits of its code (e.g. `13-` → Business & Finance). Per city it sums entry-level jobs and takes job-weighted averages of the 10th-percentile, 25th-percentile and median wages, skipping occupations with no wage.
5. **People, commute and rent (Census ACS).** Keeps metro-level rows and computes population aged 20–29, mean commute time (total travel minutes ÷ workers who don't work from home), commute-mode shares, rent by bedroom count, education and household income.
6. **Price levels, unemployment and gas.** Joins BEA regional price parities (2024), BLS LAUS unemployment (2025 average), and AAA state gas prices (matched by state).
7. **Derived budget columns,** all at the 25th-percentile entry salary:
   - take-home = salary × (1 − effective tax rate) ÷ 12
   - what's left over (`est_monthly_savings`) = take-home − the EPI budget excluding taxes
   - months to save $10,000 = 10,000 ÷ what's left over (blank when it's $0 or less)
   - rent share = EPI studio rent ÷ take-home; "can afford a studio alone" = rent share ≤ 30%
   - cost-of-living-adjusted salary = salary ÷ (price parity ÷ 100)
8. **Writes `cities.csv`**, then repeats the job and budget math per city × field for `city_by_field.csv`, saves the occupation-level rows as `city_occupations.csv`, and builds `city_trends.csv` (yearly BEA price levels and per-capita income, with county data summed up to metros, plus ACS income and rent for 2021–2024).
9. **Prints a check:** any columns with missing values, and the row counts of each file.

## Files

| File | Rows | Size | One row is | Used by the site? |
| --- | --: | --: | --- | --- |
| `cities.csv` | 40 | 15 KB | a metro (54 columns) | **Yes** |
| `city_by_field.csv` | 447 | 40 KB | a metro × career field | **Yes** |
| `city_occupations.csv` | 4,538 | 491 KB | a metro × occupation | No |
| `city_trends.csv` | 680 | 47 KB | a metro × year, 2008–2024 | No |

From `cities.csv` the site loads each metro's name, state, region and coordinates; its EPI budget (rent, food, transportation, healthcare, other necessities, the total excluding taxes) and effective tax rate; entry-level and total jobs; and commute time and commute-mode shares. From `city_by_field.csv` it loads each metro's entry-level jobs and 25th-percentile salary per field.

## Sources

| Source | What we used | Vintage |
|---|---|---|
| [EPI Family Budget Calculator](https://www.epi.org/resources/budget/) | Monthly "modest but adequate" budget, **1 adult, 0 children**: housing, food, transportation, healthcare, other necessities, taxes | 2026 edition (2025 $) |
| [BLS OEWS](https://www.bls.gov/oes/tables.htm) | Employment & wage percentiles per occupation per metro | May 2025 |
| [BLS Employment Projections, Table 5.4](https://www.bls.gov/emp/tables/education-and-training-by-occupation.htm) | Occupations typically requiring a **bachelor's degree, no prior experience** (132 occs) = our "entry-level grad job" | 2025 |
| [BLS LAUS](https://www.bls.gov/lau/) (public API) | Metro unemployment rate | 2025 annual avg |
| [Census ACS 1-year](https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/) | Age structure (B01001), commute (B08013/B08301), rent by bedrooms (B25031), education (B15003), household income (B19013), gross rent (B25064) | 2024 (trends: 2021–24) |
| [BEA Regional Price Parities](https://www.bea.gov/data/prices-inflation/regional-price-parities-state-and-metro-area) (MARPP/MAIRPD) | Cost-of-living index (all items, goods, housing, utilities, other services) + metro price deflator | 2008–2024 |
| [BEA CAINC1](https://apps.bea.gov/regional/downloadzip.htm) + [Census CBSA delineation](https://www.census.gov/geographies/reference-files/time-series/demo/metro-micro/delineation-files.html) | Per-capita personal income per metro (county data aggregated to CBSAs) | 2008–2024 |
| [AAA](https://gasprices.aaa.com/state-gas-price-averages/) | State average gas prices | snapshot, Oct 2026 |

## Verification (done 2026-10-04)

- **EPI**: Chicago 1p0c compared against epi.org's own calculator → exact match on all 6 categories (±$4 monthly-rounding).
- **OEWS**: Denver Accountants (13-2011) compared against the BLS public API → exact (22,720 jobs; $100,020 median).
- **ACS**: NYC metro rents/population compared against Census Reporter → consistent (theirs is the 5-yr release; ours the newer 1-yr).
- **Per-capita income**: Denver & Atlanta compared against BEA's published MSA series (via FRED) → within 0.3%.
- **Internal**: budget components sum to totals; occupation and field files re-aggregate exactly to city totals; all derived columns recompute; percentile ordering holds everywhere; zero missing values in `cities.csv`.

## `cities.csv` columns

**ID / map**: `city`, `state`, `region` (`Northeast`, `Midwest`, `South`, `West`), `cbsa_code`, `lat`, `lon`

**Cost of living (EPI, single adult; monthly $)**
- `epi_monthly_housing` (HUD Fair Market Rent for a **studio**), `epi_monthly_food`, `epi_monthly_transportation`, `epi_monthly_healthcare`, `epi_monthly_other_necessities`, `epi_monthly_taxes`, `epi_monthly_total`; `epi_annual_total`
- `epi_monthly_expenses_excl_taxes`; `epi_effective_tax_rate` (federal + state + payroll ÷ budget income)

**Cost-of-living index (BEA RPP, 2024; US = 100)**
- `rpp_all_items`, `rpp_goods`, `rpp_housing`, `rpp_utilities`, `rpp_other_services`

**Jobs & salary (BLS)**
- `total_jobs`, `median_salary_all_workers`, `unemployment_rate` (2025 avg, %)
- `entry_level_jobs`, `entry_jobs_per_1000`, `num_occupations`
- `entry_salary_p10`, `entry_salary_p25`, `entry_salary_median`: employment-weighted percentile wages across the 132 grad-entry occupations

**People, education & commute (ACS 2024)**
- `population`, `pop_age_20_29`, `share_age_20_29`, `pct_bachelors_plus` (age 25+), `median_household_income`
- `mean_commute_min`, `pct_commute_transit`, `pct_commute_walk`, `pct_commute_drive_alone`, `pct_work_from_home`
- `median_gross_rent_all`, `rent_studio`, `rent_1br`, `rent_2br`, `rent_3br`, `rent_per_person_2br_shared`, `rent_per_person_3br_shared`

**Other**: `gas_regular` (state avg $/gal)

**Derived (ours, at `entry_salary_p25`)**
- `est_monthly_take_home`, `est_monthly_savings`, `rent_share_of_take_home`, `months_to_save_10k`, `can_afford_studio_alone`
- `salary_col_adjusted` = `entry_salary_p25` ÷ (`rpp_all_items`/100)

## `city_by_field.csv` columns (per city × career field)

- `city`, `state`, `cbsa_code`
- `field`: one of 11 career fields (Arts, Design & Media; Business & Finance; Community & Social Service; Computer & Math; Education; Engineering & Architecture; Healthcare; Management; Office & Admin; Sales; Science) or `Other`. The site shows "&" as "and".
- `entry_level_jobs`, `num_occupations`: entry-level jobs and occupations in that field
- `entry_salary_p10`, `entry_salary_p25`, `entry_salary_median`: job-weighted percentile wages across the field's entry-level occupations
- `est_monthly_take_home`, `est_monthly_savings`, `months_to_save_10k`: same formulas as in `cities.csv`, at the field's 25th-percentile salary

## `city_occupations.csv` columns (per city × occupation)

- `city`, `state`, `cbsa_code`, `field`, `occ_code`, `occupation`
- `jobs`, `salary_p10`, `salary_p25`, `salary_median`: BLS OEWS values for that occupation in that metro

## `city_trends.csv` columns (per city × year, 2008–2024)

- `city`, `state`, `region`, `cbsa_code`, `year`
- `rpp_all_items`, `rpp_housing`: relative price level vs US=100 that year
- `price_deflator`: metro's own price level over time (2017=100) — inflation within the city
- `per_capita_income`: BEA, nominal $
- `median_household_income`, `median_gross_rent`, `rent_share_of_income`: ACS, 2021–2024 only

## What's actually in the file

These are the figures the site shows, computed the way the site computes them (see the first wrinkle below). The story's two offers are entry-level **Business and Finance** jobs in **New York** (Offer A) and **Detroit** (Offer B), each at that metro's 25th-percentile salary for the field. Every metro has Business and Finance data, so every comparison covers all 40.

**Metros by region.** Northeast 4 · Midwest 10 · South 15 · West 11.

**The two offers.**

| | New York | Detroit |
| --- | --: | --: |
| Salary (Business and Finance, 25th pct.) | $83,265 (3rd of 40) | $64,802 (22nd) |
| Business and Finance entry-level jobs | 582,770 (1st) | 103,000 (16th) |
| …per 1,000 local jobs | 61 (14th) | 54 (25th) |
| Field's share of the city's entry-level jobs | 34% (the #1 field) | 29% (the #1 field) |
| Studio rent (EPI, monthly) | $2,406 | $991 |
| Rent share of take-home | 47% | 22% |
| Average one-way commute | 37 min | 26 min |
| **What's left over each month** | **$1 (36th of 40)** | **$1,359 (1st)** |
| Time to save $10,000 | over a century | 7.4 months |
| A year's pay split into taxes · rent · everyday costs | $21,432 · $28,872 · $32,952 | $11,321 · $11,892 · $25,284 |

New York pays $18,463 more a year; Detroit leaves $1,358 more each month.

**Across all 40 metros (Business and Finance).**
- Salary: $56,430 to $93,138, median $65,188. Highest: San Jose ($93,138), San Francisco ($85,733), New York ($83,265).
- What's left over: −$241 to $1,359 a month, median $559. Most left over: Detroit ($1,359), Minneapolis ($1,215), Milwaukee ($1,190).
- **4 metros run short every month** and never reach $10,000: Boston, Atlanta, Orlando, San Diego.
- Rent share of take-home: 21% to 47%.
- Monthly budget excluding taxes: $3,048 to $5,603. Effective tax rate: 15.7% to 26.4%.
- Studio rent: $881 to $2,608, median $1,531. Commute: 23 to 37 minutes, median 28.
- New York has the largest car-free share (33% transit or walking); 76% of Detroit commuters drive alone.
- Business and Finance is the top entry-level field nationally. Detroit's standout is Engineering and Architecture, at 2.4× its national share of entry-level jobs.

**The main message, in two numbers.** Across the 40 metros, salary tracks the cost of living closely (correlation 0.82) but tracks what's left over weakly and in the *opposite* direction (correlation −0.34). By region:

| Region | Metros | Correlation, salary vs. what's left over |
| --- | --: | --: |
| Northeast | 4 | −0.94 |
| Midwest | 10 | −0.17 |
| South | 15 | +0.25 |
| West | 11 | −0.31 |
| All regions | 40 | −0.34 |

## Story angles

The site tells one story: **recent graduates should compare cities by what's left over each month, not by salary.** It follows a new grad holding two offers, New York at $83,265 and Detroit at $64,802, through the questions they'd ask:

1. **The hook.** Two offer emails arrive; the bigger salary looks like the obvious pick, but the grad has never lived in either city.
2. **Is there work in my field?** New York has 5.7× Detroit's Business and Finance openings, but adjusted for city size the gap mostly closes (61 vs. 54 per 1,000 local jobs). More openings don't reliably mean better pay.
3. **What do these cities hire for?** Business and Finance leads in both; Detroit also stands out for engineering.
4. **Where will I live?** New York's studio costs $1,415 more a month and takes 47% of take-home pay, against 22% in Detroit.
5. **How will I get to work?** New York's commute is longer but a third of it is car-free; Detroit is a driving city.
6. **What's left over?** Everything combined: Detroit saves $10,000 in 7.4 months; New York, on $18,463 more a year, has about $1 a month left.
7. **The pattern holds nationally.** Higher-paying metros also cost more, so pay and what's left over are barely, and slightly negatively, related (−0.34), with the region filter showing where it holds most.
8. **Your turn.** The reader can change either offer's city, field or salary and watch the monthly waterfall of pay, taxes, rent and everyday costs update.

## Known data wrinkles

1. **The site recomputes the budget columns.** `est_monthly_take_home` and `est_monthly_savings` are rounded to whole dollars in the CSVs. Near $0 left over, that rounding swings time-to-save by centuries, so the site recomputes take-home and what's left over from the unrounded tax rate and the salary instead of reading those columns. New York's Business and Finance offer is the extreme case: about $0.72 a month left over, so roughly 1,160 years to save $10,000.
2. **Not every metro has every field.** BLS suppresses small counts, so 24 of the 40 metros are missing at least one field in `city_by_field.csv`: Office & Admin is missing in 21, Management in Miami and Salt Lake City, and `Other` in several. Business and Finance is present in all 40. The site leaves a metro out of a field's charts when it has no data for that field.
3. **Legal never appears.** The script defines 12 fields, but no Legal occupation typically needs only a bachelor's degree with no experience, so the data has 11 fields plus `Other`.
4. **"Entry-level salary" is an estimate.** OEWS covers all workers in an occupation, not just new hires; we use the 25th percentile of bachelor's-entry occupations (≈ NACE's ~$68.7k class-of-2025 average). `entry_salary_p10` is a more conservative bound.
5. **Wages are capped and sometimes missing.** Wages above BLS's $239,200 top code are set to $239,200, and suppressed wages are left out of the averages.
6. **`months_to_save_10k` is blank when there's nothing left over.** A blank means the goal is never reached, not missing data. The site shows these as "never gets there".
7. **Tax rate is approximate** — EPI's effective rate at budget income applied to our salary; slightly understates taxes at high salaries and misses some city income taxes (NYC, Philadelphia).
8. **EPI budget is "modest but adequate,"** assumes car ownership everywhere (even NYC) and full health-insurance costs; car-free grads in transit cities spend less.
9. **Two rent concepts on purpose**: `epi_monthly_housing`/`rpp_housing` ≈ what a new mover pays; ACS `rent_*`/`median_gross_rent` = what all current renters pay (lower in rent-regulated/long-tenure markets like NYC). The site uses the EPI studio rent.
10. **Metro areas, not city limits.** Each row is the whole CBSA (EPI uses the closely-matching HUD FMR area).
11. **Mixed vintages**: EPI 2026 edition (2025 $), OEWS May 2025, ACS 2024, RPP 2024, unemployment 2025, gas Oct 2026 snapshot. Fine for cross-city comparison; flag when mixing in one chart.
12. **Gas prices are state-level** (AAA doesn't publish metro averages on that page) and a single-day snapshot.
13. **ACS trend columns only start in 2021** (table-based files begin there; 2020 1-yr ACS was not released). BEA series cover 2008–2024.
14. **Not included**: walkability scores (Walk Score isn't freely downloadable; commute-mode shares are the proxy), weather/climate, metro-level gas, actual graduate outcomes by school (Census PSEO).
