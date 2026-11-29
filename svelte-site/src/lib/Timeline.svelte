<script>
	import * as d3 from 'd3';
	import { ALL, f$, fPct, fMo, fSav, monthsToSave, UNREACHABLE, leftOverRow } from '#lib/data.js';
	import { showTip, hideTip } from '#lib/tooltip.svelte.js';

	// RISING INSIGHTS 5, the main insight: what's left each month, and how long to a savings goal.
	// One lane per metro; the two offer cities' lanes are highlighted, and the cards above give each
	// offer's own numbers at its offered salary. Changing the field or region "races" every marker
	// from the start line; moving the goal slider glides them to their new spots.
	// By default only four lanes show: the two offer cities and the national benchmarks (the fastest
	// and slowest metros in the selected field), so readers aren't hit with 40 rows at once. A toggle
	// expands to every metro and unlocks the region filter.
	// laneH: row height, so all 40 metros fit the pinned panel (the page sizes it to the screen).
	let { data, offers, laneH = 22 } = $props();

	const offerKey = (city) => (city === offers.A.city ? 'a' : city === offers.B.city ? 'b' : '');

	const REGIONS = ['All regions', 'Northeast', 'Midwest', 'South', 'West'];
	const M = { top: 26, right: 118, bottom: 6, left: 148 };
	const FOCUS_LANE = 40; // taller lanes in the four-lane view, with room for a benchmark label
	const RACE_MS = 1500;

	let field = $derived(offers.A.field);
	let region = $state('All regions');
	const DEFAULT_GOAL = 10000;
	let goal = $state(DEFAULT_GOAL);
	let tableView = $state(false);
	let showAll = $state(false);
	let chartW = $state(0);

	// ---------- data ----------
	// The region filter applies only in the all-metros view; benchmarks are always national.
	let activeRegion = $derived(showAll ? region : 'All regions');
	// Every metro in the field (and region), sorted. `rows` below is what the chart draws.
	let all = $derived.by(() => {
		const out = [];
		for (const c of data.cities) {
			const f = field === ALL ? { salary: c.salary, take: c.take, savings: c.savings, jobs: c.jobs } : data.byField[c.city]?.[field];
			if (!f) continue;
			if (activeRegion !== 'All regions' && c.region !== activeRegion) continue;
			// Field rows carry their own salary and take-home, so rent share is recomputed from them.
			out.push({ ...c, ...f, rentShare: c.housing / f.take, months: monthsToSave(f.savings, goal) });
		}
		// Fastest first; metros that never get there go last, least-bad shortfall first.
		return out.sort((a, b) =>
			isFinite(a.months) && isFinite(b.months)
				? a.months - b.months
				: isFinite(a.months)
					? -1
					: isFinite(b.months)
						? 1
						: b.savings - a.savings
		);
	});
	// National benchmarks: first and last of the sorted list (fastest; slowest or worst shortfall).
	let best = $derived(all[0]?.city);
	let worst = $derived(all[all.length - 1]?.city);
	const benchKey = (city) => (city === best ? 'best' : city === worst ? 'worst' : '');
	let rows = $derived(showAll ? all : all.filter((d) => offerKey(d.city) || d.city === best || d.city === worst));
	let finite = $derived(rows.filter((d) => isFinite(d.months)));

	// ---------- layout ----------
	let width = $derived(Math.max(560, chartW || 800));
	let innerW = $derived(width - M.left - M.right);
	// Axis runs to the slowest finite metro, rounded up to 6 months, between 6 months and 5 years.
	let cap = $derived(
		finite.length ? Math.min(60, Math.max(6, Math.ceil((d3.max(finite, (d) => d.months) || 0) / 6) * 6)) : 12
	);
	let x = $derived(d3.scaleLinear().domain([0, cap]).range([0, innerW]));
	let ticks = $derived(d3.range(0, cap + 0.1, cap <= 12 ? 3 : cap <= 24 ? 6 : 12));
	let LANE = $derived(showAll ? laneH : FOCUS_LANE);
	let height = $derived(M.top + rows.length * LANE + M.bottom);
	let yOf = $derived(
		new Map(rows.map((d, i) => [d.city, M.top + i * LANE]))
	);
	const tickLabel = (d) => (d === 0 ? 'start' : d % 12 === 0 ? d / 12 + (d === 12 ? ' yr' : ' yrs') : d + ' mo');
	// Marker distance from the start line (the "never" group sits at the far end).
	const endX = (d) => (isFinite(d.months) ? x(Math.min(d.months, cap)) : innerW);

	// ---------- motion ----------
	// phase 'start' parks every marker on the start line with no transition; 'run' sends them out.
	const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	let phase = $state('start');
	let mode = $state('race');
	// The race waits for the reader: it starts when the chart scrolls into view (as they move from
	// the commute step to "All together") and is re-armed once the chart has left the screen, so it
	// builds again on the next visit.
	let rootEl = $state(null);
	let inView = $state(false);
	$effect(() => {
		if (!rootEl) return;
		const io = new IntersectionObserver(
			([e]) => {
				if (e.intersectionRatio >= 0.35) inView = true;
				else if (!e.isIntersecting) inView = false;
			},
			{ threshold: [0, 0.35] }
		);
		io.observe(rootEl);
		return () => io.disconnect();
	});
	$effect(() => {
		field;
		region;
		showAll; // re-race whenever the field, region or view changes
		mode = 'race';
		phase = 'start';
		if (!inView) return; // parked on the start line until the reader arrives
		let id2;
		const id1 = requestAnimationFrame(() => (id2 = requestAnimationFrame(() => (phase = 'run'))));
		return () => {
			cancelAnimationFrame(id1);
			cancelAnimationFrame(id2);
		};
	});
	const raceDur = (d) => (isFinite(d.months) ? Math.min(d.months, cap) * (RACE_MS / cap) : RACE_MS);
	function markStyle(d) {
		if (phase === 'start' || reduceMotion) return 'none';
		return mode === 'race' ? `transform ${raceDur(d)}ms linear` : 'transform 250ms cubic-bezier(0.33, 1, 0.68, 1)';
	}
	function valStyle(d) {
		if (phase === 'start' || reduceMotion) return 'none';
		return mode === 'race'
			? `opacity 200ms linear ${raceDur(d)}ms`
			: 'transform 250ms cubic-bezier(0.33, 1, 0.68, 1)';
	}
	const markX = (d) => (phase === 'start' && isFinite(d.months) ? 0 : endX(d));
	const stemScale = (d) => (!isFinite(d.months) ? 1 : phase === 'start' ? 0 : endX(d) / innerW);

	// ---------- interaction ----------
	function laneTip(e, d) {
		showTip(e, {
			title: `${d.city}, ${d.state}`,
			meta: `${d.region} · ${field === ALL ? 'all fields' : field}`,
			big: isFinite(d.months) ? `${fMo(d.months)} to ${f$(goal)}` : UNREACHABLE,
			rows: [
				[f$(d.salary), 'entry salary (25th pct)'],
				[f$(d.take) + '/mo', 'est. take-home'],
				[f$(d.expenses) + '/mo', 'budget excl. taxes'],
				leftOverRow(d.savings),
				[fPct(d.rentShare), 'rent share of take-home']
			]
		});
	}
	function focusTip(e, d) {
		const b = e.currentTarget.getBoundingClientRect();
		laneTip({ clientX: b.left + M.left + 40, clientY: b.top }, d);
	}
	function pickField(f) {
		field = f;
	}
</script>

<div class="viz tl" bind:this={rootEl}>
		<div class="filters" role="group" aria-label="Filters">
			<label>
				Industry
				<select value={field} onchange={(e) => pickField(e.currentTarget.value)}>
					{#each [ALL, ...data.fields] as f (f)}<option value={f}>{f}</option>{/each}
				</select>
			</label>
			<button class="ghost" aria-pressed={showAll} onclick={() => (showAll = !showAll)}
				>{showAll ? 'Show my offers only' : 'Show all metros'}</button
			>
			{#if showAll}
				<div class="seg" role="group" aria-label="Region">
					{#each REGIONS as r (r)}
						<button type="button" aria-pressed={r === region} onclick={() => (region = r)}>{r}</button>
					{/each}
				</div>
			{/if}
			<label class="goal">
				Goal
				<input
					type="range"
					min="1000"
					max="50000"
					step="500"
					aria-label="Savings goal in dollars"
					value={goal}
					oninput={(e) => {
						mode = 'glide';
						goal = +e.currentTarget.value;
					}}
				/>
				<output>{f$(goal)}</output>
			</label>
			{#if goal !== DEFAULT_GOAL}
				<button
					type="button"
					class="ghost reset"
					onclick={() => {
						mode = 'glide';
						goal = DEFAULT_GOAL;
					}}>Reset to {f$(DEFAULT_GOAL)}</button
				>
			{/if}
			<button class="ghost" aria-pressed={tableView} onclick={() => (tableView = !tableView)}>Table view</button>
		</div>
		<p class="insight">
			The chart puts your two offers next to the nation's fastest and slowest metros, on their typical entry salaries. Show
			all metros to see where every metro lands, or change the industry or goal to explore.
		</p>
		<section class="card">
			<div class="title-row">
				<h3>Months to save {f$(goal)} from What’s Left Over</h3>
			</div>
			<div class="legend" aria-hidden="true">
				<span><i class="oa"></i>Offer: {offers.A.city}</span>
				<span><i class="ob"></i>Offer: {offers.B.city}</span>
				{#if !showAll}
					<span><i class="bench"></i>National Benchmark</span>
				{/if}
				<span><i class="never"></i>Unreachable: Budget Exceeds Take-home Pay</span>
			</div>
			<div bind:clientWidth={chartW} hidden={tableView}>
				{#if rows.length}
					<svg
						viewBox="0 0 {width} {height}"
						{width}
						{height}
						role="img"
						aria-label="Sorted lanes of metros with a marker at the month each saves {f$(goal)} from what’s left over"
					>
						<g class="grid">
							{#each ticks as t (t)}
								<g transform="translate({M.left + x(t)},0)">
									{#if t === 0}<line class:zero={t === 0} y1={M.top - 4} y2={height - M.bottom} />{/if}<!-- only the start line; no gridlines -->
									<text text-anchor="middle" y={M.top - 10}>{tickLabel(t)}</text>
								</g>
							{/each}
						</g>
						{#each rows as d (d.city)}
							<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
							<g
								class="lane {offerKey(d.city) ? 'offer offer-' + offerKey(d.city) : ''}"
								class:never={!isFinite(d.months)}
								class:bench={!showAll && benchKey(d.city) && !offerKey(d.city)}
								style:transform="translate(0px, {yOf.get(d.city)}px)"
								tabindex="0"
								role="img"
								aria-label="{d.city}, {d.state}{!showAll && benchKey(d.city)
									? `, national ${benchKey(d.city) === 'best' ? 'fastest' : 'slowest'}`
									: ''}: {fMo(d.months)}"
								onpointermove={(e) => laneTip(e, d)}
								onpointerleave={hideTip}
								onfocus={(e) => focusTip(e, d)}
								onblur={hideTip}
							>
								<rect class="hit" {width} height={LANE} rx="4" />
								<text
									class="name"
									x={M.left - 10}
									y={LANE / 2 - (!showAll && benchKey(d.city) ? 6 : 0)}
									dy="0.34em"
									text-anchor="end">{d.city}<tspan class="st">{' ' + d.state}</tspan></text
								>
								{#if !showAll && benchKey(d.city)}
									<text class="tag" x={M.left - 10} y={LANE / 2 + 9} dy="0.34em" text-anchor="end"
										>{benchKey(d.city) === 'best' ? 'fastest' : 'slowest'}</text
									>
								{/if}
								{#if isFinite(d.months)}
									<rect
										class="stem"
										x={M.left}
										y={LANE / 2 - 1}
										width={innerW}
										height="2"
										rx="1"
										style:transform="scaleX({stemScale(d)})"
										style:transition={markStyle(d)}
									/>
									<circle
										class="dot"
										r="5"
										cx={M.left}
										cy={LANE / 2}
										style:transform="translateX({markX(d)}px)"
										style:transition={markStyle(d)}
									/>
									<text
										class="val"
										x={M.left + 10}
										y={LANE / 2}
										dy="0.34em"
										style:transform="translateX({endX(d)}px)"
										style:opacity={phase === 'start' && mode === 'race' ? 0 : 1}
										style:transition={valStyle(d)}
										>{fMo(d.months) + (d.months > cap ? ' ›' : '')}</text
									>
								{:else}
									<!-- Unreachable: a red dotted trail across the whole lane (an ellipsis that never
									     arrives) and the monthly shortfall, always shown, right-aligned inside the plot
									     so it can't run off the edge. -->
									<line class="trail" x1={M.left} x2={M.left + innerW} y1={LANE / 2} y2={LANE / 2} />
									<text
										class="val short"
										x={M.left + innerW}
										y={LANE / 2}
										dy="0.34em"
										text-anchor="end">unreachable · {f$(-d.savings)}/mo short</text
									>
								{/if}
							</g>
						{/each}
					</svg>
				{:else}
					<div class="empty">No metros in this region report this field.</div>
				{/if}
			</div>
			{#if tableView}
				<table>
					<caption>Months to save {f$(goal)} from What’s Left Over on a typical entry salary, {field === ALL ? 'all fields' : field}</caption>
					<thead>
						<tr>
							{#each ['Metro', 'Region', 'Entry salary', 'Take-home / mo', 'Budget / mo', 'Left over / mo', 'Months to save goal'] as h}
								<th scope="col">{h}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each rows as d (d.city)}
							<tr>
								<td>{d.city}, {d.state}</td>
								<td>{d.region}</td>
								<td>{f$(d.salary)}</td>
								<td>{f$(d.take)}</td>
								<td>{f$(d.expenses)}</td>
								<td>{fSav(d.savings)}</td>
								<td>{isFinite(d.months) ? d3.format('.1f')(d.months) : UNREACHABLE}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>
</div>

<style>
	.insight {
		margin: 0 0 14px;
		color: var(--ink-2);
		max-width: 80ch;
	}
	.title-row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
		align-items: baseline;
		justify-content: space-between;
	}
	.goal input[type='range'] {
		width: 150px;
		accent-color: var(--series);
	}
	.goal output {
		font-variant-numeric: tabular-nums;
		color: var(--ink);
		font-weight: 600;
		font-size: 13px;
		min-width: 62px;
		text-transform: none;
		letter-spacing: 0;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 16px;
		color: var(--ink-2);
		font-size: 12px;
		margin: 2px 0 6px;
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.legend i {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--series);
	}
	.legend i.oa {
		background: var(--a);
	}
	.legend i.ob {
		background: var(--b);
	}
	.legend i.bench {
		background: var(--ink-2);
	}
	/* A short red dotted line, matching the unreachable lanes. */
	.legend i.never {
		width: 18px;
		height: 3px;
		border-radius: 0;
		background: radial-gradient(circle, var(--neg) 1.4px, transparent 1.6px) 0 50% / 6px 3px repeat-x;
	}
	.grid line {
		stroke: var(--grid);
		shape-rendering: crispEdges;
	}
	.grid line.zero {
		stroke: var(--axis);
	}
	.grid text {
		fill: var(--muted);
		font-size: 11px;
	}
	.lane {
		transition: transform 500ms;
		outline: none;
	}
	.lane .hit {
		fill: transparent;
	}
	.lane:hover .hit,
	.lane:focus .hit {
		fill: var(--grid);
		fill-opacity: 0.55;
	}
	.lane .name {
		fill: var(--ink-2);
		font-size: 12px;
	}
	.lane .st {
		fill: var(--muted);
		font-size: 11px;
	}
	.lane .val {
		fill: var(--muted);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}
	.lane .tag {
		fill: var(--muted);
		font-size: 10px;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	.lane.bench .stem,
	.lane.bench .dot {
		fill: var(--ink-2);
	}
	.lane .stem {
		fill: var(--series);
		transform-box: fill-box;
		transform-origin: left center;
	}
	.lane .dot {
		fill: var(--series);
		stroke: var(--surface);
		stroke-width: 2;
	}
	/* Unreachable lanes: red (reserved for money short) dotted trail and label. */
	.lane .trail {
		stroke: var(--neg);
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-dasharray: 0.1 7;
		opacity: 0.75;
	}
	.lane.never .val.short,
	.lane.never.offer .val.short {
		fill: var(--neg);
		font-weight: 600;
		paint-order: stroke;
		stroke: var(--surface);
		stroke-width: 4px;
		stroke-linejoin: round;
	}
	.lane.never.offer .val.short {
		font-weight: 700;
	}
	.reset {
		font-size: 12px;
	}
	/* The two offer cities' lanes. */
	.lane.offer .name,
	.lane.offer .val {
		fill: var(--ink);
		font-weight: 700;
	}
	.lane.offer-a .stem,
	.lane.offer-a .dot {
		fill: var(--a);
	}
	.lane.offer-b .stem,
	.lane.offer-b .dot {
		fill: var(--b);
	}
	.lane.offer .hit {
		fill: var(--grid);
		fill-opacity: 0.35;
	}
	.empty {
		padding: 24px 0;
		color: var(--muted);
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
		margin-top: 6px;
	}
	caption {
		text-align: left;
		color: var(--ink-2);
		font-size: 12px;
		padding: 4px 8px;
	}
	th,
	td {
		text-align: right;
		padding: 6px 8px;
		border-bottom: 1px solid var(--grid);
		font-variant-numeric: tabular-nums;
	}
	th:first-child,
	td:first-child,
	th:nth-child(2),
	td:nth-child(2) {
		text-align: left;
	}
	th {
		color: var(--ink-2);
		font-weight: 600;
		font-size: 12px;
	}
</style>
