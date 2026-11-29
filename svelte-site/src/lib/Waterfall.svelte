<script>
	import * as d3 from 'd3';
	import { slide } from 'svelte/transition';
	import { ALL, f$, fN, fMo, calc, fieldRow, fieldShares } from '#lib/data.js';
	import OfferEditor from '#lib/OfferEditor.svelte';
	import { showTip, hideTip } from '#lib/tooltip.svelte.js';

	// NEXT STEPS: one month of each offer as a waterfall (FT Visual Vocabulary: "Waterfall", a budget
	// as a flow, with negative components allowed). Pay comes in as a full bar from $0; taxes, rent
	// and everyday costs each step down from where the last one ended; what's left over is the final
	// bar from $0, below the line when costs outrun pay. The two offers sit side by side on one shared
	// scale, so the taller paycheck can visibly end lower. Below, the non-budget facts (jobs, commute,
	// the field's rank in the city) as a compact comparison.
	//
	// Shared by both steps of the stage: "The full picture" shows the story's offers, read-only;
	// "Your turn" (`editable`) slides in the offer cards above the chart and follows the reader's edits.
	//
	// Color only where it adds meaning: neutral bars (dark warm charcoal pay and left over, warm gray costs),
	// red for a budget shortfall alone, and a small dot in each offer's color beside its name. Time to
	// save $10,000 sits in the facts table under the chart.
	let { data, offers, editable = false, setOffer = () => {} } = $props();

	let A = $derived(calc(data, offers.A.city, offers.A.salary));
	let B = $derived(calc(data, offers.B.city, offers.B.salary));

	// One waterfall per offer: [key, label, start, end] in $/month.
	function steps(r) {
		const pay = r.salary / 12;
		const afterTax = pay - r.taxes;
		const afterRent = afterTax - r.housing;
		const left = afterRent - r.rest;
		return [
			{ key: 'pay', label: 'Pay', y0: 0, y1: pay, v: pay },
			{ key: 'cost', label: 'Taxes', y0: pay, y1: afterTax, v: -r.taxes },
			{ key: 'cost', label: 'Rent', y0: afterTax, y1: afterRent, v: -r.housing },
			{ key: 'cost', label: 'Everyday', y0: afterRent, y1: left, v: -r.rest },
			{ key: left < 0 ? 'short' : 'left', label: left < 0 ? 'Budget shortfall' : 'Left over', y0: 0, y1: left, v: left }
		];
	}
	let panels = $derived(
		[
			['A', A],
			['B', B]
		].map(([k, r]) => ({ k, r, steps: steps(r) }))
	);

	let w = $state(760);
	const PANEL_GAP = 28;
	const H = 250;
	const M = { t: 50, b: 22, l: 50, r: 4 }; // top room: offer title, then the pay value above its bar
	let panelW = $derived(Math.max(220, (w - M.l - PANEL_GAP) / 2));
	let y = $derived.by(() => {
		const all = panels.flatMap((p) => p.steps.flatMap((s) => [s.y0, s.y1]));
		return d3
			.scaleLinear()
			.domain([Math.min(0, d3.min(all)), d3.max(all)])
			.nice()
			.range([H - M.b, M.t]);
	});
	let x = $derived(
		d3
			.scaleBand()
			.domain(d3.range(5))
			.range([0, panelW])
			.paddingInner(0.28)
			.paddingOuter(0.08)
	);
	const panelX = (i) => M.l + i * (panelW + PANEL_GAP);
	// Gridlines and their labels at every $2,000 inside the domain (always including $0).
	const TICK_STEP = 2000;
	let yTicks = $derived.by(() => {
		const [d0, d1] = y.domain();
		return d3.range(Math.ceil(d0 / TICK_STEP) * TICK_STEP, d1 + 1, TICK_STEP);
	});
	const fTick = (v) => (v < 0 ? '−$' : '$') + d3.format(',')(Math.abs(v));
	const fStep = (s) => (s.key === 'cost' ? '−' + f$(-s.v) : s.v < 0 ? '−' + f$(-s.v) : f$(s.v));

	const stepTip = (e, p, s) => {
		const city = p.r.c.city;
		if (s.key === 'pay') return showTip(e, { title: `${city}: pay`, rows: [[f$(s.v), 'a month, before taxes'], [f$(p.r.salary), 'a year']] });
		if (s.key === 'cost') return showTip(e, { title: `${city}: ${s.label.toLowerCase()}`, rows: [[f$(-s.v), 'a month']] });
		showTip(e, {
			title: city,
			big: s.v < 0 ? `${f$(-s.v)} budget shortfall a month` : `${f$(s.v)} left over a month`,
			rows: [[fMo(p.r.months), 'to a $10,000 emergency fund']]
		});
	};

	// ---------- the non-budget facts ----------
	function fieldInfo(o) {
		if (o.field === ALL) return { rank: 'any field', jobs: fieldRow(data, o.city, ALL).jobs };
		const rows = fieldShares(data, o.city);
		const i = rows.findIndex((r) => r.field === o.field);
		return { rank: i >= 0 ? `#${i + 1} of ${rows.length}` : 'not reported', jobs: rows[i]?.jobs ?? 0 };
	}
	let facts = $derived.by(() => {
		const fa = fieldInfo(offers.A);
		const fb = fieldInfo(offers.B);
		return [
			{
				label: 'Time to save $10,000',
				a: isFinite(A.months) ? fMo(A.months) : 'never',
				b: isFinite(B.months) ? fMo(B.months) : 'never'
			},
			{ label: 'Entry-level jobs in your field', a: fN(fa.jobs), b: fN(fb.jobs) },
			{ label: 'Average commute, each way', a: `${Math.round(A.c.commute)} min`, b: `${Math.round(B.c.commute)} min` },
			{ label: 'Your field’s rank in the city, by jobs', a: fa.rank, b: fb.rank }
		];
	});

	// The comparison in words, under the chart in "Your turn" (it follows the reader's edits).
	let verdict = $derived.by(() => {
		const hi = A.salary >= B.salary ? A : B;
		const lo = hi === A ? B : A;
		const keep = A.savings >= B.savings ? A : B;
		if (A.c === B.c && A.salary === B.salary) return 'Both offers are the same.';
		if (A.savings <= 0 && B.savings <= 0) {
			return `Neither offer covers a modest budget: ${A.c.city} runs ${f$(-A.savings)} a month short and ${B.c.city} ${f$(-B.savings)}. It would take a higher salary or a smaller budget to save anything.`;
		}
		if (hi === keep) {
			return `Here ${hi.c.city} wins on both counts: it pays ${f$(hi.salary - lo.salary)} more and keeps ${f$(hi.savings - lo.savings)} more a month. Still, ${Math.round((1 - hi.savings / (hi.salary / 12)) * 100)}% of the bigger paycheck is gone before you save a dollar.`;
		}
		const inWords = (m) =>
			m < 24 ? `${d3.format('.1f')(m)} months` : m / 12 < 100 ? `${d3.format('.1f')(m / 12)} years` : 'over a century';
		const other = isFinite(hi.months)
			? `${hi.c.city} would take ${inWords(hi.months)}`
			: `${hi.c.city} never gets there on a modest budget`;
		return `${hi.c.city} pays ${f$(hi.salary - lo.salary)} more, but ${lo.c.city} leaves ${f$(lo.savings - hi.savings)} more a month and reaches $10,000 in ${inWords(lo.months)}; ${other}. Pick the city that works for you, not the one with the biggest number.`;
	});
</script>

<div class="viz">
	{#if editable}
		<!-- The filters: the offer cards from the story, editable here only. -->
		<div class="grid2 editors" transition:slide={{ duration: 350 }}>
			{#each ['A', 'B'] as k}
				<OfferEditor {data} key={k} offer={offers[k]} editable onchange={(patch) => setOffer(k, patch)} />
			{/each}
		</div>
	{/if}
	<div class="card wf">
		<h3>Where a month’s pay goes</h3>
		<div bind:clientWidth={w}>
			<svg
				width="100%"
				height={H}
				role="img"
				aria-label={panels
					.map(
						(p) =>
							`${p.r.c.city}: pay ${f$(p.steps[0].v)}, taxes ${f$(p.r.taxes)}, rent ${f$(p.r.housing)}, everyday ${f$(p.r.rest)}, ${p.r.savings < 0 ? f$(-p.r.savings) + ' short' : f$(p.r.savings) + ' left over'} a month`
					)
					.join('; ')}
			>
				<!-- Shared y-axis: gridlines across both panels, labels on the left. -->
				{#each yTicks as t (t)}
					<g transform="translate(0,{y(t)})">
						{#if t === 0}<line class="grid zero" x1={M.l} x2={w - M.r} />{/if}<!-- only the $0 line; no gridlines -->
						<text class="tick" x={M.l - 8} dy="0.32em" text-anchor="end">{fTick(t)}</text>
					</g>
				{/each}
				<!-- Panel titles, left-aligned to the start of each chart: the first at the left edge of the
				     y-axis labels, the second where its panel begins. -->
				{#each panels as p, i (p.k)}
					{@const tx = i === 0 ? 0 : panelX(i)}
					<circle class="dot {p.k.toLowerCase()}" cx={tx + 4.5} cy="8" r="4.5" />
					<text class="city" x={tx + 14} y="8" dy="0.34em"
						>Offer: {p.r.c.city} <tspan class="sal">· {f$(p.r.salary)} a year</tspan></text
					>
				{/each}
				{#each panels as p, i (p.k)}
					<g transform="translate({panelX(i)},0)">
						{#each p.steps as s, j (j)}
							{@const top = y(Math.max(s.y0, s.y1))}
							{@const bh = Math.max(1.5, Math.abs(y(s.y0) - y(s.y1)))}
							<!-- Connector: the level each step hands to the next. -->
							{#if j > 0 && j < 4}
								<line class="link" x1={x(j - 1) + x.bandwidth()} x2={x(j)} y1={y(s.y0)} y2={y(s.y0)} />
							{/if}
							<!-- svelte-ignore a11y_no_static_element_interactions -->
							<rect
								class="bar {s.key}"
								x={x(j)}
								y={top}
								width={x.bandwidth()}
								height={bh}
								rx="2"
								onpointermove={(e) => stepTip(e, p, s)}
								onpointerleave={hideTip}
							/>
							<text
								class="val"
								class:short={s.key === 'short'}
								class:strong={j === 0 || j === 4}
								x={x(j) + x.bandwidth() / 2}
								y={s.v < 0 && j === 4 ? y(s.y1) + 14 : top - 6}
								text-anchor="middle">{fStep(s)}</text
							>
							<text class="cat" class:short={s.key === 'short'} x={x(j) + x.bandwidth() / 2} y={H - M.b + 16} text-anchor="middle">
								{#if s.key === 'short'}
									<tspan x={x(j) + x.bandwidth() / 2}>Budget</tspan><tspan x={x(j) + x.bandwidth() / 2} dy="1.2em">shortfall</tspan>
								{:else}{s.label}{/if}
							</text>
						{/each}
					</g>
				{/each}
			</svg>
		</div>
		<!-- Beyond the budget: a compact side-by-side of the facts that aren't dollars. -->
		<div class="facts">
			{#each facts as f (f.label)}
				<div class="fact">
					<span class="f-lbl">{f.label}</span>
					<span class="f-val"><i class="dot-i a"></i>{f.a}</span>
					<span class="f-val"><i class="dot-i b"></i>{f.b}</span>
				</div>
			{/each}
		</div>
	</div>
	{#if editable}
		<p class="prose verdict" transition:slide={{ duration: 350 }}>{verdict}</p>
	{/if}
</div>

<style>
	.editors {
		margin-bottom: 14px;
	}
	.wf svg {
		display: block;
		overflow: visible;
		margin-top: 6px; /* the standard gap under a chart title, as in the other charts */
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
	.city {
		font-size: 14px;
		font-weight: 700;
		fill: var(--ink);
	}
	.city .sal {
		font-size: 12px;
		font-weight: 400;
		fill: var(--ink-2);
	}
	/* Small offer dots tie each city to its card (pink A, blue B). */
	.dot.a,
	.dot-i.a {
		fill: var(--a);
		background: var(--a);
	}
	.dot.b,
	.dot-i.b {
		fill: var(--b);
		background: var(--b);
	}
	/* Neutral bars; red is reserved for money short (app.css). */
	.bar {
		transition:
			y 350ms,
			height 350ms;
	}
	/* Money you have (pay, left over): a warm charcoal, in the family of the cream paper. Money spent
	   (each cost): the page's warm gray (about 3.6:1 on white), clearly lighter than the charcoal. */
	.bar.pay,
	.bar.left {
		fill: #4a453c;
	}
	.bar.cost {
		fill: var(--muted);
	}
	.bar.short {
		fill: var(--neg);
	}
	/* Connectors: the level each step hands to the next, drawn firm enough to follow. */
	.link {
		stroke: var(--ink-2);
		stroke-width: 1.5;
		stroke-dasharray: 4 3;
	}
	.val {
		font-size: 11px;
		fill: var(--ink-2);
		font-variant-numeric: tabular-nums;
	}
	.val.strong {
		font-size: 12.5px;
		font-weight: 700;
		fill: var(--ink);
	}
	.val.short {
		fill: var(--neg);
	}
	.cat {
		font-size: 11px;
		fill: var(--ink-2);
	}
	.cat.short {
		fill: var(--neg);
		font-weight: 600;
	}
	.facts {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 10px;
		margin-top: 14px;
		padding-top: 12px;
		border-top: 1px solid var(--grid);
	}
	@media (max-width: 700px) {
		.facts {
			grid-template-columns: 1fr 1fr;
		}
	}
	.fact {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 13px;
		color: var(--ink);
		font-variant-numeric: tabular-nums;
	}
	.f-lbl {
		font-size: 11px;
		color: var(--muted);
		margin-bottom: 2px;
	}
	.f-val {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-weight: 600;
	}
	.dot-i {
		display: inline-block;
		width: 8px;
		height: 8px;
		border-radius: 50%;
	}
	.verdict {
		margin-top: 14px;
		font-size: 16px;
	}
</style>
