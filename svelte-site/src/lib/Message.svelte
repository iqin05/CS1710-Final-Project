<script>
	import * as d3 from 'd3';
	import { ALL, f$, fK, fPct, fSav, REGIONS, leftOverRow, fLeftMonth, metrosInField } from '#lib/data.js';
	import { axis, gridAxis } from '#lib/axis.js';
	import { showTip, hideTip } from '#lib/tooltip.svelte.js';
	import { corr } from '#lib/story.js';
	import { slide } from 'svelte/transition';
	import { untrack } from 'svelte';
	import BudgetBreakdown from '#lib/BudgetBreakdown.svelte';

	// MAIN MESSAGE visual: compare cities by what you can save, not what you earn. The salary-vs-
	// savings scatter of all 40 metros; the words for this stage are in the story steps (story.js).
	// mode, set by the story step:
	//   'focus'   the two offers ringed and labeled, the gap between them drawn, other metros dimmed
	//             ("Why What's Left Over?" step)
	//   'savings' all metros at full strength, the offers still ringed and labeled, and the savings
	//             axis emphasized ("The pattern holds" step)
	//             A region filter appears here: the chosen region's metros stay in full color, the
	//             rest fade (axes stay fixed so regions compare fairly), a dashed least-squares line
	//             runs through the shown metros, and a readout gives that region's correlations.
	//             Linked views: dragging a box on the scatter (a D3 brush) selects metros, and the
	//             budget breakdown below (BudgetBreakdown.svelte) adds a bar for just those metros,
	//             beside the bar for every metro shown. The region filter drives both views, and the
	//             brush clears when the region changes.
	//   'all'     the default chart: all 40 metros equal, nothing emphasized (currently unused)
	// Every point is the same size in every mode: size encodes nothing here.
	let { data, offers, mode = 'focus' } = $props();

	// Every metro on its typical entry-level (25th-percentile) salary in the offers' field, so the
	// two offers sit at exactly the salaries the rest of the story uses.
	let field = $derived(offers.A.field);
	let metros = $derived(metrosInField(data, field));
	const fieldLabel = (f) => (f === ALL ? 'all fields' : f);

	// ---------- region filter ('savings' mode only) ----------
	const ALL_REGIONS = 'National (All regions)';
	let region = $state(ALL_REGIONS);
	let filtering = $derived(mode === 'savings');
	let activeRegion = $derived(filtering ? region : ALL_REGIONS);
	const inRegion = (d) => activeRegion === ALL_REGIONS || d.region === activeRegion;
	let shown = $derived(metros.filter(inRegion));
	// How strongly two things move together, in words, from a correlation r.
	const strength = (r) => {
		const a = Math.abs(r);
		return a >= 0.7 ? 'strongly' : a >= 0.4 ? 'moderately' : a >= 0.2 ? 'weakly' : 'barely';
	};
	const fR = (r) => (r < 0 ? '−' : '') + Math.abs(r).toFixed(2);
	let readout = $derived.by(() => {
		if (shown.length < 3) return null;
		const s = shown.map((d) => d.salary);
		const rExp = corr(s, shown.map((d) => d.expenses));
		const rSav = corr(s, shown.map((d) => d.savings));
		if (!isFinite(rExp) || !isFinite(rSav)) return null;
		return {
			where: activeRegion === ALL_REGIONS ? 'Across all regions' : `In the ${activeRegion}`,
			n: shown.length,
			exp: `budget costs ${rExp >= 0 ? 'rise' : 'fall'} ${strength(rExp)} with salary`,
			// "but" when left-over tracks salary much less than costs do (the usual pattern), else "and".
			join: Math.abs(rSav) < Math.abs(rExp) - 0.2 ? 'but' : 'and',
			sav: `what’s left over ${Math.abs(rSav) < 0.2 ? 'barely changes' : (rSav >= 0 ? 'rises ' : 'falls ') + strength(rSav)} (correlation = ${fR(rSav)})`
		};
	});
	// Least-squares line of what's left over on salary, through the shown metros.
	let trend = $derived.by(() => {
		if (shown.length < 3) return null;
		const mx = d3.mean(shown, (d) => d.salary);
		const my = d3.mean(shown, (d) => d.savings);
		const sxx = d3.sum(shown, (d) => (d.salary - mx) ** 2);
		if (!sxx) return null;
		const b = d3.sum(shown, (d) => (d.salary - mx) * (d.savings - my)) / sxx;
		const [x0, x1] = d3.extent(shown, (d) => d.salary);
		return { x1: x(x0), y1: y(my + b * (x0 - mx)), x2: x(x1), y2: y(my + b * (x1 - mx)) };
	});

	const W = 900;
	const H = 420;
	const M = { l: 60, r: 20, t: 14, b: 40 };
	// Domains fit the field's metros; the savings axis always includes $0, so a shortfall reads as
	// below the line.
	let x = $derived(
		d3
			.scaleLinear()
			.domain(d3.extent(metros, (d) => d.salary))
			.nice()
			.range([M.l, W - M.r])
	);
	// What's left over, in $200 steps: from the step below the biggest shortfall (e.g. −$400), up
	// through $0 to the step above the most left over. $0 gets its own solid line, so metros that
	// run short sit visibly below it.
	const Y_STEP = 200;
	let yLo = $derived(Math.min(0, Math.floor(d3.min(metros, (d) => d.savings) / Y_STEP) * Y_STEP));
	let yHi = $derived(Math.ceil(d3.max(metros, (d) => d.savings) / Y_STEP) * Y_STEP);
	let y = $derived(d3.scaleLinear().domain([yLo, yHi]).range([H - M.b, M.t]));
	let xAxis = $derived(
		gridAxis(
			d3
				.axisBottom(x)
				.ticks(8)
				.tickFormat((v) => '$' + v / 1000 + 'k'),
			H - M.b - M.t
		)
	);
	let yAxis = $derived(
		gridAxis(
			d3
				.axisLeft(y)
				.tickValues(d3.range(yLo, yHi + 1, Y_STEP))
				.tickFormat((v) => (v < 0 ? '−$' : '$') + d3.format(',')(Math.abs(v))),
			W - M.l - M.r
		)
	);
	// Regions get their own four hues, chosen to stay clear of the story's reserved colors (offer pink
	// #8e2955 and blue #296bc2, shortfall red, money green), so pink and blue keep meaning Offer A / B
	// here too. The two offers wear their own region's color, marked out by a dark ring and a label.
	// Region hues (OKLCH C ~0.13): teal, olive, violet, ochre, at four different lightnesses
	// (L 0.64 / 0.72 / 0.48 / 0.56) so they separate for color-blind readers by lightness as well as
	// hue. Checked with the dataviz skill's validator on this surface (--pairs all): CVD separation
	// ΔE 15.7, normal-vision floor 18.3; olive is 2.4:1 on white, so the legend, tooltips and the
	// region filter name every region (secondary encoding). Violet sits closest to the offer colors
	// (ΔE ~12.5 from each), so it goes to the South, the region with neither default offer; New
	// York's Northeast is teal and Detroit's Midwest olive, both far from their offer's color.
	const REGION_COLOR = { Northeast: '#079db6', Midwest: '#9ab04b', South: '#6f4797', West: '#996a03' };


	// ---------- brush ('savings' mode only) ----------
	// The brushed box in chart units ([[x0, y0], [x1, y1]]), or null. The brushed metros are the shown
	// metros (region filter applied) whose dots fall inside it.
	let brushSel = $state(null);
	let clearBrush = null;
	const inBox = (d) => {
		if (!brushSel) return true;
		const [[x0, y0], [x1, y1]] = brushSel;
		const [px, py] = [x(d.salary), y(d.savings)];
		return px >= x0 && px <= x1 && py >= y0 && py <= y1;
	};
	let picked = $derived(brushSel ? shown.filter(inBox) : null);
	// D3 handles only the brush's own <g> (the project's rule for D3 selections).
	const brushAttach = (node) => {
		const b = d3
			.brush()
			.extent([
				[M.l, M.t],
				[W - M.r, H - M.b]
			])
			.on('brush end', (e) => (brushSel = e.selection));
		const g = d3.select(node).call(b);
		clearBrush = () => g.call(b.move, null);
		return () => {
			clearBrush = null;
			brushSel = null;
		};
	};
	// A new region (or leaving the step) starts the selection over.
	$effect(() => {
		activeRegion;
		untrack(() => clearBrush?.());
	});
	let breakdownGroups = $derived.by(() => {
		const allLabel = activeRegion === ALL_REGIONS ? 'All metros' : `All ${activeRegion}`;
		const all = { key: 'all', label: allLabel, metros: shown };
		if (!picked) return [all];
		return [{ key: 'picked', label: 'Selected metros', metros: picked }, all];
	});

	// The two offer cities stand out (full color, larger, ringed, labeled); every other metro is dimmed
	// for context. A dashed line joins the two offers, labeled with the gap in pay and in savings.
	let offerSet = $derived(new Set([offers.A.city, offers.B.city]));
	let others = $derived(metros.filter((d) => !offerSet.has(d.city)));
	let offerPts = $derived(
		['A', 'B']
			.map((k) => ({ k, c: metros.find((d) => d.city === offers[k].city) }))
			.filter((o, i, arr) => o.c && arr.findIndex((p) => p.c === o.c) === i)
	);
	let gap = $derived.by(() => {
		if (offerPts.length < 2) return null;
		const [a, b] = offerPts.map((o) => o.c);
		const [hi, lo] = a.salary >= b.salary ? [a, b] : [b, a];
		const [x1, y1, x2, y2] = [x(a.salary), y(a.savings), x(b.salary), y(b.savings)];
		const moreSave = lo.savings > hi.savings;
		// The label sits just off the middle of the line, on its upper side, so it never crosses it.
		const len = Math.hypot(x2 - x1, y2 - y1) || 1;
		let [nx, ny] = [(y2 - y1) / len, -(x2 - x1) / len];
		if (ny > 0) [nx, ny] = [-nx, -ny];
		const off = 16 + Math.abs(ny) * 12;
		return {
			x1,
			y1,
			x2,
			y2,
			lx: (x1 + x2) / 2 + nx * off,
			ly: (y1 + y2) / 2 + ny * off,
			anchor: nx < -0.25 ? 'end' : nx > 0.25 ? 'start' : 'middle',
			// Mostly-upward offsets stack both lines above the point; sideways ones center on it.
			dy1: ny < -0.6 ? '-1.45em' : '-0.3em',
			pay: `${hi.city} pays ${fK(hi.salary - lo.salary)} more a year`,
			keep: moreSave
				? `${lo.city} has ${f$(lo.savings - hi.savings)} more left over a month`
				: `and has ${f$(hi.savings - lo.savings)} more left over a month`
		};
	});
	const tip = (e, d) =>
		showTip(e, {
			title: `${d.city}, ${d.state}`,
			meta: d.region,
			rows: [
				[f$(d.salary), 'entry salary'],
				leftOverRow(d.savings),
				[fPct(d.rentShare), 'rent share of take-home']
			]
		});
</script>

<div class="viz">
		<div class="card">
			<h3>Salary vs. What’s Left Over</h3>
			<p class="sub">Each dot is a U.S. metro.</p>
			<!-- Only in 'savings'; it slides open and closed so the chart eases rather than jumps. -->
			{#if filtering}
			<div class="filterbox" transition:slide={{ duration: 350 }}>
				<div class="filters" role="group" aria-label="Filter by region">
					<div class="seg" role="group" aria-label="Region">
						{#each [ALL_REGIONS, ...REGIONS] as r (r)}
							<button type="button" aria-pressed={r === region} onclick={() => (region = r)}>{r}</button>
						{/each}
					</div>
				</div>
				<p class="readout" aria-live="polite">
					{#if readout}
						<strong>{readout.where}</strong> ({readout.n} metros): {readout.exp}, {readout.join} {readout.sav}.
					{:else}
						Too few metros in this region to measure a pattern.
					{/if}
				</p>
			</div>
			{/if}
			<div class="legend" aria-hidden="true">
				{#each REGIONS as r (r)}
					<span>
						<svg viewBox="-6 -6 12 12" width="12" height="12"><circle r="5" fill={REGION_COLOR[r]} /></svg>{r}
					</span>
				{/each}
				{#each offerPts as o (o.k)}
					<span class="offers-key" class:shown={mode !== 'all'}>
						<svg viewBox="-9 -9 18 18" width="16" height="16"
							><circle r="5.5" fill={REGION_COLOR[o.c.region]} stroke="var(--ink)" stroke-width="2" /></svg
						>Offer: {o.c.city}
					</span>
				{/each}
			</div>
			<svg viewBox="0 0 {W} {H}" role="img" aria-label="Scatterplot of {fieldLabel(field)} entry salary against what’s left over each month across major U.S. metros, colored by region">
				<g class="axis" transform="translate(0,{H - M.b})" {@attach axis(xAxis)}></g>
				<g class="axis" transform="translate({M.l},0)" {@attach axis(yAxis)}></g>
				<text class="axis-label" x={(W + M.l) / 2} y={H - 6} text-anchor="middle"
					>typical entry-level salary (25th percentile, {fieldLabel(field)})</text
				>
				<text
					class="axis-label ylab"
					class:em={mode === 'savings'}
					transform="translate(14,{(H - M.b + M.t) / 2}) rotate(-90)"
					text-anchor="middle">What’s Left Over each month (est.)</text
				>
				<!-- $0: break even. Above it is money left over; below it, a monthly shortfall. -->
				<line class="zero-line" x1={M.l} x2={W - M.r} y1={y(0)} y2={y(0)} />
				<!-- Trend through the shown metros ('savings' only). -->
				{#if trend}
					<line class="trend" class:shown={filtering} x1={trend.x1} y1={trend.y1} x2={trend.x2} y2={trend.y2} />
				{/if}
				<!-- The brush ('savings' only), under the dots: drag on empty space to select metros. -->
				{#if filtering}
					<g class="brush" {@attach brushAttach}></g>
				{/if}
				<!-- Other metros: dimmed in 'focus', faded when outside the chosen region or the brushed box. -->
				{#each others as d (d.city)}
					<circle
						class="pt"
						class:dim={mode === 'focus'}
						class:out={!inRegion(d) || !inBox(d)}
						cx={x(d.salary)}
						cy={y(d.savings)}
						r="5"
						fill={REGION_COLOR[d.region]}
						role="img"
						aria-label="{d.city} ({d.region}): {f$(d.salary)} salary, {fLeftMonth(d.savings)}"
						onpointermove={(e) => tip(e, d)}
						onpointerleave={hideTip}
					/>
				{/each}
				<!-- The distance between the two offers ('focus' only). -->
				{#if gap}
					<g class="gapg" class:shown={mode === 'focus'} aria-hidden={mode !== 'focus'}>
						<line class="gap" x1={gap.x1} y1={gap.y1} x2={gap.x2} y2={gap.y2} />
						<text class="gap-lbl" x={gap.lx} y={gap.ly} text-anchor={gap.anchor}>
							<tspan x={gap.lx} dy={gap.dy1}>{gap.pay}</tspan>
							<tspan x={gap.lx} dy="1.25em">{gap.keep}</tspan>
						</text>
					</g>
				{/if}
				<!-- The two offers, drawn last: ringed and labeled except in 'all'. Same size as every point. -->
				{#each offerPts as o (o.k)}
					<circle
						class="pt"
						class:offer={mode !== 'all'}
						class:out={!inRegion(o.c) || !inBox(o.c)}
						cx={x(o.c.salary)}
						cy={y(o.c.savings)}
						r="5"
						fill={REGION_COLOR[o.c.region]}
						role="img"
						aria-label="Offer {o.k}, {o.c.city} ({o.c.region}): {f$(o.c.salary)} salary, {fLeftMonth(o.c.savings)}"
						onpointermove={(e) => tip(e, o.c)}
						onpointerleave={hideTip}
					/>
					<text class="offer-lbl" class:shown={mode !== 'all'} x={x(o.c.salary) + 11} y={y(o.c.savings)} dy="0.34em"
						>Offer: {o.c.city}</text
					>
				{/each}
			</svg>
			{#if filtering}
				<div transition:slide={{ duration: 350 }}>
					<BudgetBreakdown
						groups={breakdownGroups}
						hint={picked
							? picked.length
								? 'Drag again to change the selection, or click empty space to clear it.'
								: 'No metros in the box. Drag over some dots, or click empty space to clear it.'
							: 'Drag a box across the chart to select metros and compare where their pay goes.'}
					/>
				</div>
			{/if}
			</div>
</div>

<style>
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 16px;
		margin: 0 0 6px;
		font-size: 12px;
		color: var(--ink-2);
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.legend svg {
		overflow: visible;
	}
	/* Region marks: a surface ring keeps overlapping marks apart. */
	.pt {
		stroke: var(--surface);
		stroke-width: 1.5;
		cursor: default;
	}
	/* Modes change by transition, so moving between story steps eases rather than jumps. */
	.pt {
		transition:
			fill-opacity 400ms,
			stroke 400ms,
			stroke-width 400ms;
	}
	/* Context metros recede in 'focus'; the offers get a dark ring. */
	.pt.dim {
		fill-opacity: 0.28;
	}
	.pt.dim:hover {
		fill-opacity: 0.8;
	}
	.pt.offer {
		stroke: var(--ink);
		stroke-width: 2.5;
	}
	/* Outside the chosen region: faded, still hoverable. Offers keep their ring and label. */
	.pt.out {
		fill-opacity: 0.12;
	}
	.pt.out:hover {
		fill-opacity: 0.7;
	}
	/* The brush's selection box: a quiet outline, so the dots inside stay readable. */
	.brush :global(.selection) {
		fill: var(--ink);
		fill-opacity: 0.05;
		stroke: var(--ink-2);
		stroke-dasharray: 4 3;
	}
	.zero-line {
		stroke: var(--axis);
		stroke-width: 1;
		shape-rendering: crispEdges;
	}
	.trend {
		stroke: var(--ink-2);
		stroke-width: 2;
		stroke-dasharray: 6 5;
		pointer-events: none;
		opacity: 0;
		transition: opacity 400ms;
	}
	.trend.shown {
		opacity: 0.8;
	}
	.filterbox {
		padding-top: 12px; /* space between the chart title and the controls */
	}
	.readout {
		min-height: 2.6em;
		margin: 0 0 6px;
		font-size: 13px;
		color: var(--ink-2);
	}
	.readout strong {
		color: var(--ink);
	}
	.offer-lbl,
	.offers-key,
	.gapg {
		opacity: 0;
		transition: opacity 400ms;
	}
	.offer-lbl.shown,
	.offers-key.shown,
	.gapg.shown {
		opacity: 1;
	}
	/* 'savings': the savings axis title steps forward. */
	.ylab {
		transition:
			fill 400ms,
			font-size 400ms;
	}
	.ylab.em {
		fill: var(--ink);
		font-weight: 700;
		font-size: 13px;
	}
	.offer-lbl {
		font-size: 14px;
		font-weight: 700;
		fill: var(--ink);
		paint-order: stroke;
		stroke: var(--surface);
		stroke-width: 4px;
		pointer-events: none;
	}
	/* The line between the offers and its label. */
	.gap {
		stroke: var(--ink);
		stroke-width: 1.5;
		stroke-dasharray: 5 4;
		pointer-events: none;
	}
	.gap-lbl {
		font-size: 13px;
		font-weight: 600;
		fill: var(--ink-2);
		paint-order: stroke;
		stroke: var(--surface);
		stroke-width: 4px;
		pointer-events: none;
	}
</style>
