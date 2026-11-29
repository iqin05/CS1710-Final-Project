<script>
	import * as d3 from 'd3';
	import { f$ } from '#lib/data.js';
	import { showTip, hideTip } from '#lib/tooltip.svelte.js';

	// MAIN MESSAGE, linked view: where an average month's pay goes for a group of metros, as one
	// horizontal stacked bar per group: taxes, rent and everyday costs, then what's left over. It is
	// driven by the salary-vs-left-over scatter (Message.svelte): brushing metros there adds a bar for
	// just those metros beside the bar for every metro shown (the region filter applies to both).
	// Pay sets each bar's length; when costs run past pay, the bar runs past a pay tick and the
	// overrun is the shortfall, in the red reserved for money short.
	//   groups: [{ key, label, metros }]   hint: text when nothing is brushed (or null)
	let { groups, hint = null } = $props();

	// Averages per group, in $/month.
	let rows = $derived(
		groups
			.filter((g) => g.metros.length)
			.map((g) => {
				const m = g.metros;
				const pay = d3.mean(m, (d) => d.salary / 12);
				const taxes = d3.mean(m, (d) => d.salary / 12 - d.take);
				const rent = d3.mean(m, (d) => d.housing);
				const everyday = d3.mean(m, (d) => d.expenses - d.housing);
				const left = pay - taxes - rent - everyday;
				return { ...g, n: m.length, pay, taxes, rent, everyday, left };
			})
	);

	let w = $state(760);
	const LBL = 170; // left column: group label
	const NUM = 150; // right column: what's left over
	const BAR = 26;
	const GAP = 16;
	let H = $derived(rows.length * BAR + (rows.length - 1) * GAP + 22);
	let x = $derived(
		d3
			.scaleLinear()
			.domain([0, d3.max(rows, (r) => Math.max(r.pay, r.taxes + r.rent + r.everyday)) || 1])
			.range([LBL, Math.max(LBL + 120, w - NUM)])
	);
	const SEGS = [
		{ key: 'taxes', label: 'Taxes' },
		{ key: 'rent', label: 'Rent' },
		{ key: 'everyday', label: 'Everyday costs' }
	];
	function segments(r) {
		let at = 0;
		const out = SEGS.map((s) => {
			const seg = { ...s, x0: at, x1: at + r[s.key], v: r[s.key] };
			at += r[s.key];
			return seg;
		});
		if (r.left >= 0) out.push({ key: 'left', label: 'Left over', x0: at, x1: at + r.left, v: r.left });
		return out;
	}
	const tip = (e, r, s) =>
		showTip(e, {
			title: `${r.label}: average month`,
			big: `${s.label}: ${f$(s.v)}`,
			rows: [
				[f$(r.pay), 'pay before taxes'],
				[f$(r.taxes), 'taxes'],
				[f$(r.rent), 'rent'],
				[f$(r.everyday), 'everyday costs'],
				[r.left < 0 ? `−${f$(-r.left)}` : f$(r.left), r.left < 0 ? 'budget shortfall' : 'left over']
			]
		});
</script>

<div class="bb" bind:clientWidth={w}>
	<div class="head">
		<h4>Where an average month’s pay goes</h4>
		<div class="legend" aria-hidden="true">
			{#each SEGS as s (s.key)}<span><i class={s.key}></i>{s.label}</span>{/each}
			<span><i class="left"></i>Left over</span>
		</div>
	</div>
	<svg
		width="100%"
		height={H}
		role="img"
		aria-label={rows
			.map((r) => `${r.label}: pay ${f$(r.pay)}, taxes ${f$(r.taxes)}, rent ${f$(r.rent)}, everyday ${f$(r.everyday)}, ${r.left < 0 ? f$(-r.left) + ' short' : f$(r.left) + ' left over'}`)
			.join('; ')}
	>
		{#each rows as r, i (r.key)}
			{@const y = i * (BAR + GAP)}
			<text class="lbl" x={LBL - 12} y={y + BAR / 2 - 6} dy="0.34em" text-anchor="end">{r.label}</text>
			<text class="sub" x={LBL - 12} y={y + BAR / 2 + 9} dy="0.34em" text-anchor="end">{r.n} metro{r.n === 1 ? '' : 's'} · {f$(r.pay)} pay</text>
			{#each segments(r) as s (s.key)}
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<rect
					class="seg {s.key}"
					x={x(s.x0)}
					{y}
					width={Math.max(0, x(s.x1) - x(s.x0) - 2)}
					height={BAR}
					onpointermove={(e) => tip(e, r, s)}
					onpointerleave={hideTip}
				/>
				{#if x(s.x1) - x(s.x0) > 58}
					<text class="in" class:light={s.key === 'left' || s.key === 'rent'} x={x(s.x0) + 6} y={y + BAR / 2} dy="0.34em"
						>{f$(s.v)}</text
					>
				{/if}
			{/each}
			{#if r.left < 0}
				<!-- Costs ran past pay: a pay tick, and the overrun outlined in red. -->
				<rect class="short" x={x(r.pay)} {y} width={x(r.pay - r.left) - x(r.pay)} height={BAR} />
				<line class="pay-tick" x1={x(r.pay)} x2={x(r.pay)} y1={y - 4} y2={y + BAR + 4} />
			{/if}
			<text class="num" class:neg={r.left < 0} x={w - 4} y={y + BAR / 2} dy="0.34em" text-anchor="end"
				>{r.left < 0 ? `${f$(-r.left)} short` : `${f$(r.left)} left over`}</text
			>
		{/each}
	</svg>
	{#if hint}<p class="hint">{hint}</p>{/if}
</div>

<style>
	.bb {
		margin-top: 12px;
		padding-top: 12px;
		border-top: 1px solid var(--grid);
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 4px 16px;
		margin-bottom: 8px;
	}
	h4 {
		margin: 0;
		font-size: 14px;
		color: var(--ink);
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		font-size: 12px;
		color: var(--ink-2);
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.legend i {
		display: inline-block;
		width: 11px;
		height: 11px;
		border-radius: 2px;
	}
	svg {
		display: block;
		overflow: visible;
	}
	/* Warm grays for the costs (light to dark), the waterfall's charcoal for what's left over. */
	.taxes {
		fill: #c9c5ba;
		background: #c9c5ba;
	}
	.everyday {
		fill: #a7a397;
		background: #a7a397;
	}
	.rent {
		fill: #7d796f;
		background: #7d796f;
	}
	.left {
		fill: #4a453c;
		background: #4a453c;
	}
	.seg {
		transition:
			x 300ms,
			width 300ms;
	}
	.short {
		fill: var(--neg);
		fill-opacity: 0.18;
		stroke: var(--neg);
		stroke-width: 1.5;
	}
	.pay-tick {
		stroke: var(--ink);
		stroke-width: 2;
	}
	.lbl {
		font-size: 13px;
		font-weight: 700;
		fill: var(--ink);
	}
	.sub {
		font-size: 11px;
		fill: var(--muted);
	}
	.in {
		font-size: 11px;
		font-weight: 600;
		fill: var(--ink);
		pointer-events: none;
		font-variant-numeric: tabular-nums;
	}
	.in.light {
		fill: #fff;
	}
	.num {
		font-size: 13px;
		font-weight: 700;
		fill: var(--ink);
		font-variant-numeric: tabular-nums;
	}
	.num.neg {
		fill: var(--neg);
	}
	.hint {
		margin: 8px 0 0;
		font-size: 12px;
		color: var(--muted);
	}
</style>
