<script>
	import { onMount } from 'svelte';
	import { f$, SALARY_STEP } from '#lib/data.js';

	// TITLE SCREEN: the title between two piles of cash, Offer A on the left and Offer B on the right.
	// Each bundle is $5,000 of that offer's yearly salary. The screen stays pinned while the reader
	// scrolls through it, and bundles fly off each pile into Taxes, Rent and Everyday costs, in that
	// order and in proportion to that metro's real costs. Both piles spend the same share of their
	// salary and the fall stops partway, so the bigger offer still looks bigger: the title screen
	// hints that the money goes somewhere, and leaves "what's left?" for the story to answer.
	// `econ` = { A: { taxes, rent, everyday }, B: … }, dollars per year at the offered salary.
	// `custom`: the story follows the reader's own offers. Then an "i" button sits at the bottom right;
	// its note opens on its own for a few seconds each time `notice` changes (the reader just chose
	// "Read story again"), offering `onreset` to go back to the default story.
	let { offers, econ, custom = false, notice = 0, onreset = () => {} } = $props();
	const NOTE_MS = 7000;
	let noteOpen = $state(false);
	$effect(() => {
		if (!notice) return;
		noteOpen = true;
		const t = setTimeout(() => (noteOpen = false), NOTE_MS);
		return () => clearTimeout(t);
	});
	$effect(() => {
		if (!custom) noteOpen = false;
	});
	// Once the reader scrolls into the title screen, the note closes for good (until reopened).
	$effect(() => {
		if (progress > 0.05) noteOpen = false;
	});

	// One bundle, in SVG units.
	const BW = 40;
	const BH = 17;
	const GAP = 4;
	const CATS = ['Taxes', 'Rent', 'Daily Expenses'];

	// Stack n bundles as a tall pyramid, filled from the bottom: two rows at each width
	// (w, w, w-1, w-1, ... 1, 1), using the narrowest base that holds them.
	function pyramid(n) {
		let w = 1;
		while (w * (w + 1) < n) w++;
		const rows = [];
		for (let left = n, r = 0; left > 0; r++) {
			const k = Math.min(w - Math.floor(r / 2), left);
			rows.push(k);
			left -= k;
		}
		return { w, rows };
	}

	// Small deterministic jitter, so each bundle falls a little differently but the same way every time.
	const rand = (i, salt) => {
		const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
		return x - Math.floor(x);
	};

	const spendOf = (k) => econ[k].taxes + econ[k].rent + econ[k].everyday;

	// Both piles stop at the same share of salary spent: 90% of the smaller of the two real shares,
	// so neither pile reaches its true remainder (that's the story's reveal, not the title's).
	let share = $derived(
		0.9 * Math.min(...['A', 'B'].map((k) => Math.min(1, spendOf(k) / offers[k].salary)))
	);

	function pile(key, salt) {
		const salary = offers[key].salary;
		const n = Math.max(1, Math.round(salary / SALARY_STEP));
		const { w, rows } = pyramid(n);
		const bundles = [];
		rows.forEach((k, r) => {
			const x0 = ((w - k) * (BW + GAP)) / 2;
			for (let j = 0; j < k; j++) {
				const i = bundles.length;
				bundles.push({
					i,
					x: x0 + j * (BW + GAP),
					row: r,
					// Leaving order: top row first; within a row, outside bundles first, so the ones that
					// stay are side by side. The tiny jitter breaks ties between the two ends of a row.
					order: r + (Math.abs(j - (k - 1) / 2) / k) * 0.8 + rand(i, salt) * 0.05,
					start: 0,
					dur: 0.16,
					spin: (rand(i, salt + 1) - 0.5) * 50,
					falls: false,
					cat: 0
				});
			}
		});
		// Bundles leave from the top row down, outside in, in a steady stream. Each one
		// takes the next $5,000 of spending, so taxes come out first, then rent, then everyday costs.
		const m = Math.round(share * n);
		const t1 = econ[key].taxes;
		const t2 = t1 + econ[key].rent;
		[...bundles]
			.sort((a, b) => b.order - a.order)
			.slice(0, m)
			.forEach((b, k) => {
				const dollar = (k + 0.5) * SALARY_STEP;
				b.falls = true;
				b.cat = dollar < t1 ? 0 : dollar < t2 ? 1 : 2;
				b.start = 0.02 + (k / Math.max(1, m)) * 0.22 + rand(b.i, salt + 3) * 0.02;
			});
		// Draw falling bundles first, so they drop behind the bundles that stay.
		bundles.sort((a, b) => (b.falls ? 1 : 0) - (a.falls ? 1 : 0) || a.i - b.i);
		return { key, salary, n, w, rows: rows.length, bundles, m };
	}

	let piles = $derived([pile('A', 1), pile('B', 2)]);

	// Both piles share one viewBox so the same salary is the same size on either side.
	let maxW = $derived(Math.max(...piles.map((p) => p.w)));
	let maxRows = $derived(Math.max(...piles.map((p) => p.rows)));
	let VW = $derived(maxW * (BW + GAP) - GAP);
	let VH = $derived(maxRows * (BH + GAP) - GAP);

	// Scroll progress through the pinned title screen: 0 at the top, 1 when it starts to scroll away.
	let el;
	let progress = $state(0);
	let reduced = $state(false);
	onMount(() => {
		reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		let frame = 0;
		const update = () => {
			frame = 0;
			const room = el.offsetHeight - innerHeight;
			progress = room > 0 ? Math.min(1, Math.max(0, scrollY / room)) : 0;
		};
		const onScroll = () => (frame ||= requestAnimationFrame(update));
		update();
		addEventListener('scroll', onScroll, { passive: true });
		addEventListener('resize', onScroll);
		return () => {
			removeEventListener('scroll', onScroll);
			removeEventListener('resize', onScroll);
			cancelAnimationFrame(frame);
		};
	});

	const clamp01 = (v) => Math.min(1, Math.max(0, v));
	const q = (b) => (b.falls ? clamp01((progress - b.start) / b.dur) : 0);

	// Where a bundle's category label sits, in this bundle's own coordinates: the labels are spread
	// evenly under the pile, just below the bottom of the drawing.
	function target(p, b) {
		const ox = (VW - (p.w * (BW + GAP) - GAP)) / 2;
		const bx = ox + b.x + BW / 2;
		const by = VH - (b.row + 1) * (BH + GAP) + GAP + BH / 2;
		return { dx: (VW * (2 * b.cat + 1)) / 6 - bx, dy: VH + 16 - by };
	}

	// A falling bundle pops up off the pile, then floats down past its label like a dropped bill:
	// a projectile arc (a quick hop, then gravity), drifting sideways toward its label with a gentle
	// sway and a slow spin, fading out over the second half of the fall. It keeps its full size the
	// whole way. With reduced motion it just fades where it is.
	const HOP = 120; // initial upward speed, in SVG units per unit of t
	const PAST = 40; // how far below the label row it drifts before it's gone
	function look(p, b) {
		const t = q(b);
		if (!b.falls || t === 0) return { transform: 'none', opacity: 1 };
		if (reduced) return { transform: 'none', opacity: 1 - t };
		const { dx, dy } = target(p, b);
		// y(t) = -HOP·t + g·t², with g set so the bundle ends PAST units below its label.
		const g = dy + PAST + HOP;
		const y = -HOP * t + g * t * t;
		const drift = t * t * (3 - 2 * t); // smooth start and finish
		const sway = Math.sin(t * Math.PI * 2.2 + b.i) * 7 * t;
		return {
			transform: `translate(${dx * drift + sway}px, ${y}px) rotate(${b.spin * t}deg)`,
			opacity: t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55
		};
	}

	// Each label counts down as its bundles go; once its fall is over it turns into a question.
	const left = (p) => p.salary - SALARY_STEP * p.bundles.reduce((s, b) => s + q(b), 0);
	const done = (p) => p.bundles.every((b) => !b.falls || q(b) === 1);

	let labelsIn = $derived(clamp01(progress / 0.05));
	let cueOut = $derived(clamp01(progress / 0.05));
</script>

<!-- A strapped bundle of bills, hand-drawn in the hook's doodle style (dark ink outlines, flat
     fills, a highlight, small ink ticks; no real banknote artwork): two offset edges for the stack,
     a slightly crooked front bill with a "$" medallion, and the paper strap. Each bundle stands for
     $5,000. The whole pile is roughened by the shared `doodle` filter. -->
{#snippet bundle()}
	<path class="m-edge" d="M3 3.2 L42.2 2.8 L42.4 19.6 L3.2 20 Z" />
	<path class="m-edge" d="M1.6 1.8 L41 1.4 L41.2 18.4 L1.8 18.6 Z" />
	<path class="m-bill" d="M0.2 0.4 L39.8 0 L40 16.8 L0 17.2 Z" />
	<path class="m-hl" d="M2.2 2.6 L2.4 14.6" />
	<path class="m-frame" d="M2.6 2.4 L37.4 2.1 L37.6 14.8 L2.6 15 Z" />
	<ellipse class="m-oval" cx="25" cy="8.6" rx="5.2" ry="5.8" />
	<text class="m-sign" x="25" y="11.6" text-anchor="middle">$</text>
	<path class="m-tick" d="M4.6 5.2h3.4M32.2 12.6h3.2M33 5h2" />
	<path class="m-strap" d="M9.6 -0.9 L14.8 -0.7 L14.6 17.9 L9.4 18.1 Z" />
	<path class="m-tick" d="M10.8 6.4h2.6M10.8 10.4h2.6" />
{/snippet}

<header class="title-screen" bind:this={el}>
	<div class="pin">
		<div class="stage">
			{#each piles as p (p.key)}
				<figure class="pile {p.key.toLowerCase()}">
					<svg
						viewBox="0 0 {VW} {VH}"
						role="img"
						aria-label="Job Offer {p.key}: {f$(p.salary)} a year, drawn as {p.n} bundles of {f$(SALARY_STEP)}. As you scroll, bundles go to taxes, rent and everyday costs."
					>
						<g class="money">
						{#each p.bundles as b (b.i)}
							{@const s = look(p, b)}
							<g
								class="bundle"
								transform="translate({b.x + (VW - (p.w * (BW + GAP) - GAP)) / 2},{VH - (b.row + 1) * (BH + GAP) + GAP})"
							>
								<g style:transform={s.transform} style:opacity={s.opacity}>{@render bundle()}</g>
							</g>
						{/each}
						</g>
					</svg>
					<!-- Where the money goes. -->
					<ul class="cats" style:opacity={labelsIn} aria-hidden="true">
						{#each CATS as c}<li>{c}</li>{/each}
					</ul>
					<figcaption>
						<b>Job Offer {p.key}</b>
						<span class="amt">
							{#if done(p) && progress > 0}? / year{:else}{f$(left(p))} / year{/if}
						</span>
					</figcaption>
				</figure>
			{/each}

			<div class="center">
				<h1>Beyond the First Paycheck</h1>
				<p class="after">What's left after a year of everyday living?</p>
			</div>
		</div>

		{#if custom}
			<!-- Fades away as soon as the reader starts scrolling, like the "Scroll to begin" cue. -->
			<div class="info" style:opacity={1 - cueOut} inert={cueOut > 0.5}>
				{#if noteOpen}
					<div class="note" role="status">
						<p>
							<strong>Your story changed.</strong> It now follows your offers: {offers.A.city} at {f$(offers.A.salary)} and
							{offers.B.city} at {f$(offers.B.salary)}.
						</p>
						<p>Want the original story instead?</p>
						<button
							class="ghost primary"
							onclick={() => {
								noteOpen = false;
								onreset();
							}}>Set to default</button
						>
					</div>
				{/if}
				<button
					class="i-btn"
					aria-label="About this story's offers"
					aria-expanded={noteOpen}
					onclick={() => (noteOpen = !noteOpen)}>i</button
				>
			</div>
		{/if}

		<a class="cue" href="#hook" style:opacity={1 - cueOut} tabindex={cueOut > 0.5 ? -1 : undefined}>
			<span>Scroll to begin</span>
			<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
				<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</a>
	</div>
</header>

<style>
	/* The "i" button and its note, bottom right of the pinned title screen. */
	.info {
		transition: opacity 200ms;
		position: absolute;
		right: 20px;
		bottom: 20px;
		z-index: 5;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 10px;
	}
	.i-btn {
		width: 36px;
		height: 36px;
		border-radius: 50%;
		border: 2px solid var(--ink);
		background: var(--surface);
		color: var(--ink);
		font: 700 17px/1 Georgia, 'Times New Roman', serif;
		font-style: italic;
		cursor: pointer;
		box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
	}
	.i-btn:focus-visible {
		outline: 2px solid var(--control-active);
		outline-offset: 3px;
	}
	.note {
		max-width: 300px;
		background: var(--surface);
		border: var(--panel-line);
		border-radius: 10px;
		padding: 12px 14px;
		box-shadow: 0 4px 16px rgba(0, 0, 0, 0.14);
		font-size: 13px;
		color: var(--ink-2);
		animation: note-in 250ms ease-out;
	}
	.note p {
		margin: 0 0 8px;
	}
	.note strong {
		color: var(--ink);
	}
	@keyframes note-in {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.note {
			animation: none;
		}
	}
	/* Tall outer block, pinned inner screen: the fall plays while the screen holds still. */
	.title-screen {
		height: 220vh;
		height: 220svh;
		position: relative;
	}
	.pin {
		position: sticky;
		top: 0;
		/* The pinned screen paints its own paper background (app.css), so the grain and wrinkle hold
		   still with the title and piles while the money flies off, instead of scrolling past. */
		background: var(--page-paper);
		height: 100vh;
		height: 100svh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 40px 16px 100px;
		overflow: clip;
	}
	.stage {
		width: 100%;
		max-width: 1400px;
		display: grid;
		/* Title and caption centered on top, the two piles centered side by side beneath. */
		/* The title row spans the full width (it's wider than the two piles together, and would
		   otherwise spill off-center); the piles sit in the two middle columns. */
		grid-template-columns: minmax(0, 1fr) minmax(0, 420px) minmax(0, 420px) minmax(0, 1fr);
		grid-template-areas:
			'center center center center'
			'. a b .';
		align-items: end;
		gap: 48px 40px;
	}
	.center {
		grid-area: center;
		text-align: center;
	}
	h1 {
		font-size: clamp(32px, 5.2vw, 84px);
		line-height: 1.05;
		/* One line. */
		white-space: nowrap;
		margin: 0;
	}
	/* The caption sits right under the title on a single line. */
	.after {
		margin: 20px 0 0;
		font-size: clamp(17px, 1.6vw, 23px);
		white-space: nowrap;
		color: var(--ink-2);
	}

	.pile {
		margin: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	.pile.a {
		grid-area: a;
	}
	.pile.b {
		grid-area: b;
	}
	.pile svg,
	.cats {
		width: 100%;
		max-width: 400px;
	}
	/* The three destinations, spread evenly under the pile (bundles aim at the middle of each). */
	.cats {
		list-style: none;
		margin: 0;
		padding: 6px 0 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		border-top: 1px solid var(--grid);
		font-size: 11px;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
		text-align: center;
	}
	figcaption {
		text-align: center;
		line-height: 1.3;
		margin-top: 6px;
	}
	figcaption b {
		display: block;
		font-size: 15px;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--ink-2);
	}
	.amt {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 22px;
		color: var(--ink-2);
		font-variant-numeric: tabular-nums;
	}

	/* The doodled bundle: ink outlines over flat blue-green bills with a dark money-green strap (the
	   "Imagine this" label's green, --accent-ink). The strap stands apart from the pale bill by
	   lightness, which color blindness doesn't change, so it holds up under protanopia and
	   deuteranopia too. */
	.money {
		filter: url(#doodle);
	}
	.m-edge,
	.m-bill,
	.m-oval,
	.m-strap {
		stroke: #23211e;
		stroke-width: 1;
		stroke-linejoin: round;
	}
	.m-edge {
		fill: #6fa8a1;
	}
	.m-bill {
		fill: #c6e3e0;
	}
	.m-hl {
		fill: none;
		stroke: #eaf6f4;
		stroke-width: 1.4;
		stroke-linecap: round;
	}
	.m-frame {
		fill: none;
		stroke: #23211e;
		stroke-width: 0.45;
		stroke-opacity: 0.45;
	}
	.m-oval {
		fill: #e4f2f0;
		stroke-width: 0.8;
	}
	.m-sign {
		font-size: 8.4px;
		font-weight: 800;
		fill: #23211e;
	}
	.m-tick {
		fill: none;
		stroke: #23211e;
		stroke-width: 0.7;
		stroke-linecap: round;
	}
	.m-strap {
		fill: var(--accent-ink);
	}
	.bundle > g {
		transform-box: fill-box;
		transform-origin: center;
		will-change: transform, opacity;
	}

	.cue {
		position: absolute;
		bottom: 28px;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		font-size: 12px;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		font-weight: 650;
		color: var(--muted);
		text-decoration: none;
	}
	.cue:hover {
		color: var(--ink);
	}
	.cue svg {
		animation: nudge 1.8s ease-in-out infinite;
	}
	@keyframes nudge {
		0%,
		100% {
			transform: translateY(0);
		}
		50% {
			transform: translateY(5px);
		}
	}

	/* Narrow screens: title on top, the two piles side by side beneath it. */
	@media (max-width: 760px) {
		.stage {
			grid-template-columns: 1fr 1fr;
			grid-template-areas:
				'center center'
				'a b';
			gap: 36px 20px;
		}
		/* Too narrow for the title on one line: let it wrap. */
		h1 {
			white-space: normal;
		}
		.after {
			margin-top: 14px;
			font-size: 16px;
			/* Too narrow to guarantee one line on small phones. */
			white-space: normal;
		}
		figcaption b {
			font-size: 12px;
		}
		.amt {
			font-size: 17px;
		}
		.cats {
			font-size: 8.5px;
			letter-spacing: 0.02em;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.cue svg {
			animation: none;
		}
	}
</style>
