<script>
	import * as d3 from 'd3';
	import { ALL, fN, fPct, fieldShares } from '#lib/data.js';
	import { axis, gridAxis } from '#lib/axis.js';
	import { showTip, hideTip } from '#lib/tooltip.svelte.js';
	import { regionalStandouts } from '#lib/story.js';

	// Visual: what each offer city hires new grads for. One grouped column chart: for every field, a
	// column per offer city (in its offer color) showing the field's share of that city's entry-level
	// jobs, so the two cities compare side by side at a shared baseline. Fields run largest first
	// (by the two cities' average share); the offers' field gets a light band, a bold label and its
	// values printed. The tooltip adds the field's typical share across major U.S. metros.
	let { data, offers } = $props();

	// Typical (median) share of entry-level jobs in each field, across all metros.
	let typical = $derived.by(() => {
		const all = data.cities.map((c) => fieldShares(data, c.city));
		const m = new Map();
		for (const f of data.fields.filter((f) => f !== 'Other'))
			m.set(f, d3.median(all, (rows) => rows.find((r) => r.field === f)?.share ?? 0));
		return m;
	});

	// One series per offer city (once, if both offers are in the same city).
	let series = $derived(
		['A', 'B']
			.filter((k, i) => i === 0 || offers.B.city !== offers.A.city)
			.map((k) => {
				const c = data.byCity[offers[k].city];
				return { k, c, share: new Map(fieldShares(data, c.city).map((r) => [r.field, r])) };
			})
	);
	let mine = $derived(offers.A.field === ALL ? null : offers.A.field);

	// Fields with any jobs in either city, largest (average share) first.
	let fields = $derived(
		[...series[0].share.keys()]
			.map((f) => ({ f, avg: d3.mean(series, (s) => s.share.get(f)?.share ?? 0) }))
			.filter((d) => d.avg > 0)
			.sort((p, q) => q.avg - p.avg)
			.map((d) => d.f)
	);
	// Collapsed: the top 3 and bottom 3, plus the offers' field and each city's regional standout
	// (the field the narration calls out) if they fall between, with a "⋯" slot wherever fields are
	// skipped. Expanded: every field.
	let standouts = $derived(new Set(regionalStandouts(data, offers).map((d) => d.best.field)));
	const GAP_KEY = '⋯';
	let expanded = $state(false);
	let slots = $derived.by(() => {
		if (expanded || fields.length <= 7) return fields;
		const keep = fields.filter((f, i) => i < 3 || i >= fields.length - 3 || f === mine || standouts.has(f));
		const out = [];
		keep.forEach((f, k) => {
			if (k && fields.indexOf(f) - fields.indexOf(keep[k - 1]) > 1) out.push(GAP_KEY + k);
			out.push(f);
		});
		return out;
	});

	// Field names wrap onto up to three short lines, read horizontally.
	function wrap(name, max = 12) {
		const lines = [];
		for (const w of name.split(' ')) {
			const last = lines[lines.length - 1];
			if (last && (last + ' ' + w).length <= max) lines[lines.length - 1] = last + ' ' + w;
			else lines.push(w);
		}
		return lines;
	}
	const LINE = 13;

	// The collapsed view reads with horizontal labels; the expanded view's narrower columns tilt theirs
	// a gentle 30° instead, with more room below.
	const W = 640;
	let tilt = $derived(slots.length === fields.length && fields.length > 7);
	let H = $derived(tilt ? 380 : 330);
	// Tilted labels run down and to the left, so the left margin makes room for the first one.
	let M = $derived({ l: tilt ? 96 : 44, r: 8, t: 34, b: tilt ? 110 : 64 });
	const GAP = 2; // surface gap between a field's two columns
	// A band scale where each "⋯" slot is narrow (GAP_W of a column), so real columns keep their width.
	// Same calls as d3.scaleBand: x(key) is a band's left edge; x.bandwidth(), x.step().
	const GAP_W = 0.4;
	let x = $derived.by(() => {
		const wt = (k) => (k.startsWith(GAP_KEY) ? GAP_W : 1);
		const outer = 0.2;
		const u = (W - M.r - M.l) / (d3.sum(slots, wt) + 2 * outer);
		const band = u * 0.56;
		const pos = new Map();
		let at = M.l + outer * u;
		for (const k of slots) {
			pos.set(k, at + (wt(k) * u - band) / 2);
			at += wt(k) * u;
		}
		const fn = (k) => pos.get(k);
		fn.bandwidth = () => band;
		fn.step = () => u;
		return fn;
	});
	let bw = $derived((x.bandwidth() - GAP * (series.length - 1)) / series.length);
	let y = $derived(
		d3
			.scaleLinear()
			.domain([0, d3.max(series, (s) => d3.max(fields, (f) => s.share.get(f)?.share ?? 0)) * 1.08])
			.nice()
			.range([H - M.b, M.t])
	);
	let yAxis = $derived(gridAxis(d3.axisLeft(y).ticks(5, '.0%'), W - M.l - M.r));

	// The outlined box around the offers' field: from above its printed values down to the axis
	// line (its label sits below, in bold), with room on the sides.
	let box = $derived.by(() => {
		if (!mine || !slots.includes(mine)) return null;
		// Room for the printed values: one line of text, or (tilted view) a value turned upright.
		const top = y(d3.max(series, (s) => s.share.get(mine)?.share ?? 0)) - 5 - (tilt ? 22 : 11) - 10;
		const bottom = y(0);
		const pad = (x.step() - x.bandwidth()) / 2 - (tilt ? 1 : 4);
		return { x: x(mine) - pad, y: top, w: x.bandwidth() + 2 * pad, h: bottom - top };
	});

	// A column with a 4px rounded top, square at the baseline.
	function col(x0, w, top, base) {
		const r = Math.min(4, w / 2, base - top);
		return `M${x0},${base}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x0 + w - r}Q${x0 + w},${top} ${x0 + w},${top + r}V${base}Z`;
	}

	function tip(e, f) {
		showTip(e, {
			title: f,
			rows: [
				...series.map((s) => {
					const r = s.share.get(f);
					return [fPct(r?.share ?? 0), `of ${s.c.city}'s entry-level jobs (${fN(r?.jobs ?? 0)})`];
				}),
				[fPct(typical.get(f) ?? 0), 'typical across major U.S. metros']
			]
		});
	}
</script>

<div class="viz">
	<div class="card">
		<h3>What each city hires new grads for</h3>
		<p class="sub">Share of each city's entry-level jobs, by field</p>
		<div class="legend">
			{#each series as s (s.k)}
				<span aria-hidden="true"><i class={s.k.toLowerCase()}></i>Offer: {s.c.city}</span>
			{/each}
			{#if fields.length > 7}
				<button class="more" aria-pressed={expanded} onclick={() => (expanded = !expanded)}
					>{expanded ? 'Show top and bottom fields' : 'Show all fields'}</button
				>
			{/if}
		</div>
		<svg
			viewBox="0 0 {W} {H}"
			role="img"
			aria-label="Grouped columns: share of entry-level jobs by field in {series.map((s) => s.c.city).join(' and ')}"
		>
			<g class="axis" transform="translate({M.l},0)" {@attach axis(yAxis)}></g>
			{#if box}
				<rect class="box" x={box.x} y={box.y} width={box.w} height={box.h} rx="8" />
			{/if}
			{#each slots as f (f)}
				{@const x0 = x(f)}
				{#if f.startsWith(GAP_KEY)}
					<text class="skip" x={x0 + x.bandwidth() / 2} y={y(0) - 8} text-anchor="middle">⋯</text>
				{:else}
					{@const isMine = f === mine}
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<g class="field" onpointermove={(e) => tip(e, f)} onpointerleave={hideTip}>
						<!-- Hit target: the whole column of the chart. -->
						<rect class="hit" x={x0 - (x.step() - x.bandwidth()) / 2} y={M.t} width={x.step()} height={H - M.t} />
						{#each series as s, i (s.k)}
							{@const v = s.share.get(f)?.share ?? 0}
							{@const bx = x0 + i * (bw + GAP)}
							<path class="col {s.k.toLowerCase()}" d={col(bx, bw, y(v), y(0))} />
						{/each}
						{#if tilt}
							<text
								class="name"
								class:mine={isMine}
								text-anchor="end"
								transform="translate({x0 + x.bandwidth() / 2 + 4},{y(0) + 16}) rotate(-30)"
								dy="0.34em">{f}</text
							>
						{:else}
							<text class="name" class:mine={isMine} x={x0 + x.bandwidth() / 2} y={y(0) + 14} text-anchor="middle">
								{#each wrap(f) as line, li (li)}<tspan x={x0 + x.bandwidth() / 2} dy={li ? LINE : '0.71em'}>{line}</tspan>{/each}
							</text>
						{/if}
					</g>
				{/if}
			{/each}
			<line class="base" x1={M.l} x2={W - M.r} y1={y(0)} y2={y(0)} />
		</svg>
	</div>
</div>

<style>
	/* The expand button sits in the key: cream, with the highlight box's outline. */
	.more {
		font: inherit;
		font-size: 12px;
		color: var(--ink-2);
		background: var(--page);
		border: 1.5px solid rgba(11, 11, 11, 0.3);
		border-radius: 6px;
		padding: 3px 10px;
		cursor: pointer;
	}
	.more:hover {
		color: var(--ink);
		border-color: rgba(11, 11, 11, 0.5);
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 16px;
		margin: 0 0 4px;
		font-size: 12px;
		color: var(--ink-2);
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.legend i {
		width: 12px;
		height: 12px;
		border-radius: 3px;
		background: var(--a);
	}
	.legend i.b {
		background: var(--b);
	}
	.hit {
		fill: transparent;
	}
	/* The offers' field: a light fill with a soft ink outline, like the chart cards. */
	.box {
		fill: var(--ink);
		fill-opacity: 0.04;
		stroke: rgba(11, 11, 11, 0.3);
		stroke-width: 1.5;
	}
	.skip {
		font-size: 18px;
		fill: var(--muted);
	}
	.col.a {
		fill: var(--a);
	}
	.col.b {
		fill: var(--b);
	}
	.field:hover .col {
		filter: brightness(0.92);
	}
	.base {
		stroke: var(--ink-2);
		stroke-width: 1;
	}
	.name {
		font-size: 11px;
		fill: var(--ink-2);
	}
	.name.mine {
		fill: var(--ink);
		font-weight: 700;
	}
	.v.small {
		font-size: 10px;
	}
	.v {
		font-size: 11px;
		font-weight: 650;
		fill: var(--ink);
		font-variant-numeric: tabular-nums;
	}
</style>
