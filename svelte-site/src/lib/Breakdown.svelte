<script>
	import * as d3 from 'd3';
	import { f$, fMo, calc } from '#lib/data.js';
	import OfferEditor from '#lib/OfferEditor.svelte';
	import { showTip, hideTip } from '#lib/tooltip.svelte.js';

	// NEXT STEPS: compare the two offers, a month at a time, at the entered salaries. Two charts,
	// chosen from the FT Visual Vocabulary:
	//   Magnitude (grouped bar): a Pay group and a Costs group, one bar per offer, on one shared
	//     scale from $0, so the offers compare by length on each measure.
	//   Deviation (diverging bar): what's left over for both cities on one axis around a $0
	//     break-even line: money left over extends right, a budget shortfall extends left.
	// Color: in the pay vs. costs chart, color is the offer (pink A, blue B, matching the editors
	// above), the same solid fill for pay and costs. In the left-over chart, money left
	// over is neutral gray and red marks a budget shortfall alone; city names there are plain ink
	// with a small offer-colored dot.
	let { data, offers, setOffer } = $props();

	let A = $derived(calc(data, offers.A.city, offers.A.salary));
	let B = $derived(calc(data, offers.B.city, offers.B.salary));
	let rows = $derived(
		[
			['A', A],
			['B', B]
		].map(([k, r]) => ({ k, r, pay: r.salary / 12, cost: r.taxes + r.housing + r.rest }))
	);

	let w = $state(720);
	const LBL = 128; // left column: group and city names
	const NUM = 170; // right column room: value labels, so they never collide with the bars
	let plotR = $derived(Math.max(LBL + 120, w - NUM));

	// ---------- grouped bars: pay vs. costs ----------
	const BAR = 24;
	const PAIR_GAP = 4;
	const GROUP_GAP = 22;
	const P = { t: 6, b: 26 };
	let pairH = $derived(P.t + 2 * (rows.length * BAR + (rows.length - 1) * PAIR_GAP) + GROUP_GAP + P.b);
	let x1 = $derived(
		d3
			.scaleLinear()
			.domain([0, d3.max(rows, (d) => Math.max(d.pay, d.cost)) || 1])
			.nice()
			.range([LBL, plotR])
	);
	// Two groups (pay, costs), each with one bar per offer.
	const MEASURES = [
		{ key: 'pay', label: 'Pay', val: (d) => d.pay, tip: (e, d) => payTip(e, d) },
		{ key: 'cost', label: 'Costs', val: (d) => d.cost, tip: (e, d) => costTip(e, d) }
	];
	const groupY = (g) => P.t + g * (rows.length * BAR + (rows.length - 1) * PAIR_GAP + GROUP_GAP);

	// ---------- diverging bars: left over / short ----------
	const DBAR = 30;
	const DGAP = 14;
	const D = { t: 22, b: 26 };
	let divH = $derived(D.t + rows.length * DBAR + (rows.length - 1) * DGAP + D.b);
	// Symmetric around $0, so right always means left over and left always means short.
	let x2 = $derived.by(() => {
		const m = d3.max(rows, (d) => Math.abs(d.r.savings)) || 100;
		return d3.scaleLinear().domain([-m, m]).nice().range([LBL, plotR]);
	});
	const divY = (i) => D.t + i * (DBAR + DGAP);
	const fTick = (v) => (v < 0 ? '−$' : '$') + d3.format(',')(Math.abs(v));

	const payTip = (e, d) =>
		showTip(e, {
			title: `${d.r.c.city}: monthly pay`,
			rows: [
				[f$(d.pay), 'a month, before taxes'],
				[f$(d.r.salary), 'a year']
			]
		});
	const costTip = (e, d) =>
		showTip(e, {
			title: `${d.r.c.city}: monthly costs`,
			rows: [
				[f$(d.r.housing), 'rent (studio)'],
				[f$(d.r.rest), 'food, transport, health, other'],
				[f$(d.r.taxes), 'taxes'],
				[f$(d.cost), 'total']
			]
		});
	const leftTip = (e, d) =>
		showTip(e, {
			title: d.r.c.city,
			big: d.r.savings < 0 ? `${f$(-d.r.savings)} budget shortfall a month` : `${f$(d.r.savings)} left over a month`,
			rows: [
				[f$(d.pay), 'pay'],
				[f$(d.cost), 'costs'],
				[fMo(d.r.months), 'to a $10,000 emergency fund']
			]
		});

	let verdict = $derived.by(() => {
		const hi = A.salary >= B.salary ? A : B;
		const lo = hi === A ? B : A;
		const keep = A.savings >= B.savings ? A : B;
		// Both offers in deficit: expenses exceed take-home in each, so neither reaches $10,000.
		if (A.savings <= 0 && B.savings <= 0) {
			return `Neither offer covers a modest budget: ${A.c.city} runs ${f$(-A.savings)} a month short and ${B.c.city} ${f$(-B.savings)}. Goal unreachable on current budget in both cities; it would take a higher salary or a smaller budget to save anything.`;
		}
		if (hi === keep) {
			return `Here ${hi.c.city} wins on both counts: it pays ${f$(hi.salary - lo.salary)} more and keeps ${f$(hi.savings - lo.savings)} more a month. Still, ${Math.round((1 - hi.savings / (hi.salary / 12)) * 100)}% of the bigger paycheck is gone before you save a dollar.`;
		}
		// Time to $10,000 in words, not a ratio (a near-zero savings rate makes ratios absurd).
		const inWords = (m) =>
			m < 24 ? `${d3.format('.1f')(m)} months` : m / 12 < 100 ? `${d3.format('.1f')(m / 12)} years` : 'over a century';
		const other = isFinite(hi.months)
			? `${hi.c.city} would take ${inWords(hi.months)}`
			: `${hi.c.city} never gets there on a modest budget`;
		return `${hi.c.city} pays ${f$(hi.salary - lo.salary)} more, but ${lo.c.city} leaves ${f$(lo.savings - hi.savings)} more a month and reaches $10,000 in ${inWords(lo.months)}; ${other}. Pick the city that works for you, not the one with the biggest number.`;
	});
</script>

<div class="viz">
	<div class="grid2">
		{#each ['A', 'B'] as k}
			<OfferEditor {data} key={k} offer={offers[k]} editable onchange={(patch) => setOffer(k, patch)} />
		{/each}
	</div>
	<div class="card cmp">
		<div bind:clientWidth={w}>
			<h3>Monthly pay vs. monthly costs</h3>
			<p class="sub">Pay before taxes; costs are taxes, rent and a modest budget for everything else. Hover a bar for details.</p>
			<svg
				width="100%"
				height={pairH}
				role="img"
				aria-label={rows.map((d) => `${d.r.c.city}: pay ${f$(d.pay)} a month, costs ${f$(d.cost)} a month`).join('; ')}
			>
				{#each x1.ticks(5) as t (t)}
					<g transform="translate({x1(t)},0)">
						<line class="grid" y1={P.t - 4} y2={pairH - P.b} />
						<text class="tick" y={pairH - 8} text-anchor="middle">{fTick(t)}</text>
					</g>
				{/each}
				<!-- Grouped by measure (pay, then costs); within each group, one bar per offer. -->
				{#each MEASURES as m, g (m.key)}
					{@const y0 = groupY(g)}
					<text class="group" x={LBL - 12} y={y0 + BAR + PAIR_GAP / 2} dy="0.34em" text-anchor="end">{m.label}</text>
					{#each rows as d, i (d.k)}
						{@const y = y0 + i * (BAR + PAIR_GAP)}
						{@const v = m.val(d)}
						<!-- svelte-ignore a11y_no_static_element_interactions -->
						<rect
							class="bar {m.key} off-{d.k.toLowerCase()}"
							x={x1(0)}
							{y}
							width={x1(v) - x1(0)}
							height={BAR}
							rx="3"
							onpointermove={(e) => m.tip(e, d)}
							onpointerleave={hideTip}
						/>
						<text class="val" x={x1(v) + 8} y={y + BAR / 2} dy="0.34em">{d.r.c.city} · <tspan class="amt">{f$(v)}</tspan></text>
					{/each}
				{/each}
			</svg>

			<h3 class="second">What’s left over each month</h3>
			<p class="sub">
				Pay after costs. Right of $0 is money left over each month; left of $0 is a budget shortfall, the amount your monthly
				costs exceed your pay.
			</p>
			<svg
				width="100%"
				height={divH}
				role="img"
				aria-label={rows
					.map((d) => `${d.r.c.city}: ${d.r.savings < 0 ? f$(-d.r.savings) + ' budget shortfall' : f$(d.r.savings) + ' left over'} a month`)
					.join('; ')}
			>
				{#each x2.ticks(6) as t (t)}
					<g transform="translate({x2(t)},0)">
						<line class="grid" class:zero={t === 0} y1={D.t - 6} y2={divH - D.b} />
						<text class="tick" y={divH - 8} text-anchor="middle">{fTick(t)}</text>
					</g>
				{/each}
				<text class="zero-lbl" x={x2(0)} y={D.t - 10} text-anchor="middle">break even</text>
				{#each rows as d, i (d.k)}
					{@const y = divY(i)}
					{@const v = d.r.savings}
					<!-- City name in ink with its offer dot beside it. -->
					<text class="city" x={LBL - 26} y={y + DBAR / 2} dy="0.34em" text-anchor="end">{d.r.c.city}</text>
					<circle class="dot {d.k.toLowerCase()}" cx={LBL - 15} cy={y + DBAR / 2} r="4.5" />
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<rect
						class="bar"
						class:surplus={v >= 0}
						class:deficit={v < 0}
						x={Math.min(x2(0), x2(v))}
						{y}
						width={Math.max(2, Math.abs(x2(v) - x2(0)))}
						height={DBAR}
						rx="3"
						onpointermove={(e) => leftTip(e, d)}
						onpointerleave={hideTip}
					/>
					<!-- Values in their own right-hand column, so they never run into a bar. -->
					<text class="num" class:neg={v < 0} x={w - 8} y={y + DBAR / 2 - 7} dy="0.34em" text-anchor="end"
						>{v < 0 ? `${f$(-v)} short` : `${f$(v)} left over`}</text
					>
					<text class="num-sub" x={w - 8} y={y + DBAR / 2 + 9} dy="0.34em" text-anchor="end"
						>{isFinite(d.r.months) ? `${fMo(d.r.months)} to $10,000` : 'never reaches $10,000'}</text
					>
				{/each}
			</svg>
		</div>
	</div>
	<p class="prose verdict">{verdict}</p>
</div>

<style>
	.cmp {
		margin-top: 16px;
	}
	.cmp svg {
		display: block;
		overflow: visible;
	}
	.second {
		margin-top: 22px;
	}
	.bar {
		transition:
			width 300ms,
			x 300ms;
	}
	/* Pay vs. costs: color = offer (pink A, blue B, as in the editors above), the same solid
	   fill for pay and costs; the group labels say which measure a bar is. */
	.bar.off-a {
		fill: var(--a);
	}
	.bar.off-b {
		fill: var(--b);
	}
	/* Left over: neutral gray. */
	.bar.surplus {
		fill: var(--blue);
	}
	/* The one color: red, reserved for money short (app.css), marks a budget shortfall. */
	.bar.deficit {
		fill: var(--neg);
	}
	/* Small offer dots tie each city to its editor above (pink A, blue B). */
	.dot.a {
		fill: var(--a);
	}
	.dot.b {
		fill: var(--b);
	}
	.grid {
		stroke: var(--grid);
		shape-rendering: crispEdges;
	}
	.grid.zero {
		stroke: var(--ink);
		stroke-width: 1.5;
	}
	.tick {
		font-size: 11px;
		fill: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.zero-lbl {
		font-size: 11px;
		font-weight: 600;
		fill: var(--ink-2);
	}
	.group,
	.city {
		font-size: 13px;
		font-weight: 700;
		fill: var(--ink);
	}
	.val {
		font-size: 12px;
		fill: var(--ink-2);
		font-variant-numeric: tabular-nums;
	}
	.val .amt {
		font-weight: 700;
		fill: var(--ink);
	}
	.num {
		font-size: 14px;
		font-weight: 700;
		fill: var(--ink);
		font-variant-numeric: tabular-nums;
	}
	.num.neg {
		fill: var(--neg);
	}
	.num-sub {
		font-size: 11px;
		fill: var(--muted);
	}
	.verdict {
		margin-top: 16px;
		font-size: 17px;
	}
</style>
