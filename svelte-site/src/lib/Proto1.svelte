<script>
	import * as d3 from 'd3';
	import { ALL, f$, fN, fJobs, fieldRow, REGIONS } from '#lib/data.js';
	import { axis, gridAxis } from '#lib/axis.js';
	import { showTip, hideTip } from '#lib/tooltip.svelte.js';
	import { untrack } from 'svelte';

	// Visual: job opportunities, two linked charts side by side, pinned while the story's text steps
	// scroll: the top 15 cities by entry-level openings (bars) and opportunity vs. pay (scatter).
	// Both always show the same jobs measure: the bars rank cities by it and the scatter places them
	// by it left to right (pay up the side). `view`, set by the step, picks the measure:
	//   'total'  total openings      'per'  openings per 1,000 local jobs      'pay'  total openings
	// so when step 2 adjusts for city size the bars re-sort and the dots slide together.
	// Linked views: dragging down the bar list (a D3 brush) selects a run of the ranking, e.g. the top
	// 5, and clicking bars adds or removes single cities (any mix, adjacent or not); the scatter keeps
	// the selected cities in color, fades the rest, and draws their average salary beside the
	// average for all metros: do the cities with the most openings pay more?
	// The reader can still switch the measure and the industry (either clears the selection).
	// Clicking a dot rings that city in both charts. The two offer cities are marked throughout.
	let { data, offers, view = 'total' } = $props();

	// Follow Offer A until the reader picks something here.
	let field = $derived(offers.A.field);
	// A city the reader clicked (ringed); none to start, since the two offers are already marked.
	let sel = $state(null);
	let per1000 = $state(false);
	// Each step sets the measure it talks about; the toggle still works within a step.
	$effect(() => {
		per1000 = view === 'per';
	});

	// Region filter: the bars rank only the chosen region's metros; the scatter keeps every metro on
	// fixed axes and fades the ones outside the region.
	const NATIONAL = 'National (All regions)';
	let region = $state(NATIONAL);
	const inRegion = (d) => region === NATIONAL || d.region === region;

	let rows = $derived(
		data.cities
			.map((c) => {
				const f = fieldRow(data, c.city, field);
				return f ? { ...c, fjobs: f.jobs, fsal: f.salary, fsav: f.savings, per: (f.jobs / c.totalJobs) * 1000 } : null;
			})
			.filter(Boolean)
	);
	let regionRows = $derived(rows.filter(inRegion));
	let metric = $derived(per1000 ? (d) => d.per : (d) => d.fjobs);
	let marks = $derived(new Set([offers.A.city, offers.B.city]));
	const fieldLabel = (f) => (f === ALL ? 'all fields' : f);

	// Bars
	const BW = 420;
	const BM = { l: 104, r: 52, t: 4, b: 4 };
	const BH_ROW = 20;
	let ranked = $derived([...regionRows].sort((a, b) => metric(b) - metric(a)).map((d, i) => ({ ...d, rank: i + 1 })));
	// The top 15, then (after a "⋯" row) any offer city ranked below them, so both offers stay on the chart.
	let extra = $derived(ranked.slice(15).filter((d) => marks.has(d.city)));
	let top = $derived([...ranked.slice(0, 15), ...extra]);
	const slot = (i) => (i < 15 ? i : i + 1);
	let bh = $derived(BM.t + (top.length + (extra.length ? 1 : 0)) * BH_ROW + BM.b);
	let bx = $derived(d3.scaleLinear().domain([0, d3.max(top, metric)]).range([0, BW - BM.l - BM.r]));

	// ---------- brush on the bars ----------
	// Cities in the brushed run of rows (null = no selection).
	let picked = $state(null);
	let clearBarBrush = null;
	const rowY = (i) => BM.t + slot(i) * BH_ROW;
	// Two ways to select, sharing one set of cities:
	//   drag down the list   selects that run of rows (replacing the selection)
	//   click a bar          adds or removes that one city, so non-adjacent cities can be picked
	// A finished drag turns into a plain set of picked rows and the band is cleared, so every later
	// click lands on a bar (not inside a leftover band, which D3 would treat as moving it).
	const rowAt = (py) => top.find((d, k) => py >= rowY(k) && py < rowY(k) + BH_ROW);
	function toggle(city) {
		const next = new Set(picked ?? []);
		next.has(city) ? next.delete(city) : next.add(city);
		picked = next.size ? next : null;
	}
	const barBrush = (node) => {
		let g, b;
		b = d3
			.brushY()
			.extent([
				[0, BM.t],
				[BW, bh - BM.b]
			])
			.on('brush end', (e) => {
				// Programmatic clears (no pointer event) change nothing here.
				if (!e.sourceEvent) return;
				if (!e.selection) {
					// A click without a drag: toggle the bar under the pointer.
					if (e.type === 'end') {
						const d = rowAt(d3.pointer(e.sourceEvent, node)[1]);
						if (d) toggle(d.city);
					}
					return;
				}
				const [y0, y1] = e.selection;
				const hit = top.filter((d, i) => {
					const c = rowY(i) + BH_ROW / 2;
					return c >= y0 && c <= y1;
				});
				picked = hit.length ? new Set(hit.map((d) => d.city)) : null;
				if (e.type === 'end') g.call(b.move, null);
			});
		g = d3.select(node).call(b);
		clearBarBrush = () => g.call(b.move, null);
		return () => (clearBarBrush = null);
	};
	// The ranking changes with the measure or the industry, so a selection of rows starts over.
	$effect(() => {
		per1000;
		field;
		region;
		untrack(() => {
			clearBarBrush?.();
			picked = null;
		});
	});
	// The brush covers the bars, so the bar tooltips are driven from it: the row under the pointer.
	function barTip(e) {
		const [, py] = d3.pointer(e, e.currentTarget.ownerSVGElement);
		const i = top.findIndex((d, k) => py >= rowY(k) && py < rowY(k) + BH_ROW);
		if (i < 0) return hideTip();
		tipFor(e, top[i]);
	}
	const isPicked = (d) => !picked || picked.has(d.city);
	// Scatter dots fade when outside the region or the bar selection.
	const isShown = (d) => inRegion(d) && isPicked(d);

	// Scatter
	const SW = 420;
	const SH = 380;
	const SM = { l: 52, r: 16, t: 26, b: 36 }; // top room for the y-axis title
	let sx = $derived(
		d3
			.scaleLog()
			.domain(d3.extent(rows, metric).map((v, i) => (i ? v * 1.6 : v / 1.4)))
			.range([SM.l, SW - SM.r])
	);
	let sy = $derived(
		d3
			.scaleLinear()
			.domain([d3.min(rows, (d) => d.fsal) * 0.92, d3.max(rows, (d) => d.fsal) * 1.05])
			.nice()
			.range([SH - SM.b, SM.t])
	);
	let xAxis = $derived(gridAxis(d3.axisBottom(sx).ticks(5, '~s'), SH - SM.b - SM.t));
	let yAxis = $derived(
		gridAxis(
			d3
				.axisLeft(sy)
				.ticks(6)
				.tickFormat((v) => '$' + d3.format('.0f')(v / 1000) + 'k'),
			SW - SM.l - SM.r
		)
	);
	// Average salary of the brushed cities and of all metros, as horizontal reference lines.
	let avgLines = $derived.by(() => {
		if (!picked) return null;
		const sel = rows.filter((d) => picked.has(d.city));
		const all = d3.mean(rows, (d) => d.fsal);
		const mine = d3.mean(sel, (d) => d.fsal);
		const fK = (v) => '$' + d3.format('.0f')(v / 1000) + 'K';
		// The higher line's label sits above it, the lower one's below, so they never overlap.
		const hiMine = mine >= all;
		return [
			{ key: 'sel', y: sy(mine), label: `Selected (${sel.length}): avg ${fK(mine)}`, above: hiMine },
			{ key: 'all', y: sy(all), label: `All metros: avg ${fK(all)}`, above: !hiMine }
		];
	});
	// Selected and offer cities draw last so they sit on top.
	let dots = $derived(
		[...rows].sort((a, b) => (a.city === sel || marks.has(a.city)) - (b.city === sel || marks.has(b.city)))
	);

	function tipFor(e, d) {
		showTip(e, {
			title: `${d.city}, ${d.state}`,
			meta: `${d.region} · ${fieldLabel(field)}`,
			rows: [
				[fN(d.fjobs), 'entry-level jobs'],
				[d3.format('.0f')(d.per), 'per 1,000 local jobs'],
				[f$(d.fsal), '25th-pct salary']
			]
		});
	}
	// Offer cities in their offer colors (A pink, B blue, as everywhere in the story); a clicked city
	// gets a dark ring.
	const markClass = (d) =>
		[d.city === offers.A.city ? 'oa' : d.city === offers.B.city ? 'ob' : '', d.city === sel ? 'picked' : ''].join(' ');

</script>

<div class="viz">
		<div class="filters">
			<!-- Measure toggle, then Industry beside it with Region underneath; the two dropdowns line up. -->
			<div class="stack">
				<div class="seg">
					<button type="button" aria-pressed={!per1000} onclick={() => (per1000 = false)}>Total jobs</button>
					<button type="button" aria-pressed={per1000} onclick={() => (per1000 = true)}>Per 1,000 local jobs</button>
				</div>
				<div class="dd">
					<label>
						<span>Industry</span>
						<select bind:value={field}>
							{#each [ALL, ...data.fields] as f (f)}<option value={f}>{f}</option>{/each}
						</select>
					</label>
					<label>
						<span>Region</span>
						<select bind:value={region}>
							{#each [NATIONAL, ...REGIONS] as r (r)}<option value={r}>{r}</option>{/each}
						</select>
					</label>
				</div>
			</div>
		</div>
		<div class="pair">
			<div class="card">
				<h3>{region === NATIONAL ? 'Top 15 cities' : 'Top cities'} by opportunity</h3>
				<p class="sub">{per1000 ? 'Entry-level jobs per 1,000 local jobs' : 'Entry-level jobs'}, {fieldLabel(field)}{region === NATIONAL ? '' : `, ${region}`}</p>
				<svg class="hbar" viewBox="0 0 {BW} {bh}" role="img" aria-label="Top 15 metros by entry-level jobs">
					{#each top as d, i (d.city)}
						<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
						<g
							class="row"
							style:transform="translate(0px, {BM.t + slot(i) * BH_ROW}px)"
							class:faded={!isPicked(d)}
						>
							<rect class={markClass(d)} x={BM.l} y="2" height={BH_ROW - 4} rx="3" style:width="{bx(metric(d))}px" />
							<text class="name" class:sel={d.city === sel || marks.has(d.city)} x={BM.l - 8} y={BH_ROW / 2} dy="0.34em" text-anchor="end"
								>{d.city}{marks.has(d.city) ? ' ●' : ''}</text
							>
							<text class="v" x={BM.l + bx(metric(d)) + 6} y={BH_ROW / 2} dy="0.34em"
								>{per1000 ? d3.format('.0f')(d.per) : fJobs(d.fjobs)}{d.rank > 15 ? ` (#${d.rank})` : ''}</text
							>
						</g>
					{/each}
					{#if extra.length}
						<text class="gap" x={BM.l - 8} y={BM.t + 15 * BH_ROW + BH_ROW / 2} dy="0.34em" text-anchor="end">⋯</text>
					{/if}
					<!-- The brush, over the rows: drag down the list to select a run of cities. Re-made
					     when the list's height changes, so its extent always matches the rows. -->
					{#key bh}
						<!-- svelte-ignore a11y_no_static_element_interactions -->
						<g class="brush" {@attach barBrush} onpointermove={barTip} onpointerleave={hideTip}></g>
					{/key}
				</svg>
				<p class="hint">
					{#if picked}
						{picked.size} selected · click bars to add or remove ·
						<button type="button" class="clear" onclick={() => (picked = null)}>Clear</button>
					{:else}
						Drag down the list, or click bars, to select cities
					{/if}
				</p>
			</div>
			<div class="card">
				<h3>Opportunity vs. pay</h3>
				<p class="sub">Each dot is a U.S. metro.</p>
				<svg viewBox="0 0 {SW} {SH}" role="img" aria-label="Scatterplot of entry-level jobs against salary">
					<g class="axis" transform="translate(0,{SH - SM.b})" {@attach axis(xAxis)}></g>
					<g class="axis" transform="translate({SM.l},0)" {@attach axis(yAxis)}></g>
					<!-- y-axis title, at the top of the axis. -->
					<text class="axis-label" x={SM.l - 8} y={SM.t - 12} text-anchor="end">Pay</text>
					<text class="axis-label" x={(SW + SM.l) / 2} y={SH - 4} text-anchor="middle"
						>{per1000 ? 'entry-level jobs per 1,000 local jobs (log scale)' : 'entry-level jobs (log scale)'}</text
					>
					<!-- Average salary: the brushed cities against all metros. -->
					{#if avgLines}
						{#each avgLines as l (l.key)}
							<line class="avg {l.key}" x1={SM.l} x2={SW - SM.r} y1={l.y} y2={l.y} />
							<text class="avg-lbl {l.key}" x={SW - SM.r} y={l.y + (l.above ? -5 : 13)} text-anchor="end">{l.label}</text>
						{/each}
					{/if}
					{#each dots as d (d.city)}
						<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
						<circle
							class:faded={!isShown(d)}
							class="dot moving {markClass(d)}"
							r={d.city === sel ? 7 : 5}
							style:transform="translate({sx(metric(d))}px, {sy(d.fsal)}px)"
							onclick={() => (sel = d.city)}
							onpointermove={(e) => tipFor(e, d)}
							onpointerleave={hideTip}
						/>
					{/each}
					{#each rows.filter((d) => d.city === sel || marks.has(d.city)) as d (d.city)}
						<text class="dotlbl" class:sel={marks.has(d.city)} x={sx(metric(d)) + 9} y={sy(d.fsal) - 8}>{d.city}</text>
					{/each}
				</svg>
			</div>
		</div>
</div>

<style>
	/* Measure toggle on the left; beside it Industry, with Region below it, both left-aligned to
	   where Industry starts. The labels and dropdowns share a two-column grid so they line up. */
	.stack {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 14px 18px;
	}
	.dd {
		display: grid;
		grid-template-columns: auto auto;
		gap: 14px 8px;
		align-items: center;
		justify-items: start;
	}
	.dd label {
		display: contents;
	}
	/* The two charts side by side; stacked on narrow screens. */
	.pair {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 12px;
		align-items: start;
	}
	@media (max-width: 1100px) {
		.pair {
			grid-template-columns: 1fr;
		}
	}
	/* Outside the brushed run: faded in both charts. */
	.row.faded,
	.dot.faded {
		opacity: 0.2;
	}
	.row,
	.dot {
		transition: opacity 250ms;
	}
	/* The brush's own rectangles must not pick up the bar styles (app.css .hbar rect): the
	   overlay and handles stay invisible. */
	.brush :global(.overlay),
	.brush :global(.handle) {
		fill: none;
	}
	/* The brush's selection band: a quiet outline over the chosen rows. */
	.brush :global(.selection) {
		fill: var(--ink);
		fill-opacity: 0.05;
		stroke: var(--ink-2);
		stroke-dasharray: 4 3;
	}
	.hint {
		margin: 4px 0 0;
		font-size: 12px;
		color: var(--muted);
	}
	.hint .clear {
		font: inherit;
		font-weight: 600;
		color: var(--ink);
		background: none;
		border: 0;
		padding: 0;
		text-decoration: underline;
		cursor: pointer;
	}
	.avg {
		stroke-width: 1.5;
		stroke-dasharray: 5 4;
	}
	.avg.sel {
		stroke: var(--ink);
	}
	.avg.all {
		stroke: var(--muted);
	}
	.avg-lbl {
		font-size: 11px;
		font-weight: 600;
		paint-order: stroke;
		stroke: var(--surface);
		stroke-width: 3px;
	}
	.avg-lbl.sel {
		fill: var(--ink);
	}
	.avg-lbl.all {
		fill: var(--ink-2);
	}
	.hbar rect.oa,
	.dot.oa {
		fill: var(--a);
		fill-opacity: 1;
	}
	.hbar rect.ob,
	.dot.ob {
		fill: var(--b);
		fill-opacity: 1;
	}
	/* Offer and clicked cities' names in ink, bold: their bars carry the color. */
	.hbar text.name.sel {
		fill: var(--ink);
	}
	.hbar rect.picked,
	.dot.picked {
		stroke: var(--ink);
		stroke-width: 2;
	}
	.row {
		transition: transform 300ms;
	}
	/* The "⋯" between the top 15 and an offer city ranked below them. */
	.hbar text.gap {
		font-size: 16px;
		fill: var(--muted);
	}
	.moving {
		transition: transform 300ms;
	}
</style>
