<script>
	// From +page.server.js at build time: the default offers, so the title screen draws immediately.
	let { data: prerendered } = $props();

	import { onMount, tick } from 'svelte';
	import { loadData, offerAt, defaultOffers, titleEcon } from '#lib/data.js';
	import Tooltip from '#lib/Tooltip.svelte';
	import Hook from '#lib/Hook.svelte';
	import Industries from '#lib/Industries.svelte';
	import Proto1 from '#lib/Proto1.svelte';
	import Rent from '#lib/Rent.svelte';
	import Commute from '#lib/Commute.svelte';
	import Timeline from '#lib/Timeline.svelte';
	import Message from '#lib/Message.svelte';
	import Waterfall from '#lib/Waterfall.svelte';
	import Scrolly from '#lib/Scrolly.svelte';
	import StepStory from '#lib/StepStory.svelte';
	import SketchBox from '#lib/SketchBox.svelte';
	import TitleScreen from '#lib/TitleScreen.svelte';
	import * as story from '#lib/story.js';
	import { f$ } from '#lib/data.js';

	// Rising insights and next steps are plain narration–visual pairs, one screen-tall section each,
	// that the reader simply scrolls through; only the main message is scrollytelling (text steps scrolling past a pinned visual,
	// `vis` naming the visual). Rising insights follow a new grad's train of thought:
	// is there work for me, does it pay, what does the city hire everyone for, where will I live,
	// how will I get to work, and what's left at the end of the month.
	// Job opportunities: scrollytelling over one pinned pair of charts (top-15 bars and the
	// opportunity-vs-pay scatter, side by side); only the text changes. `view` sets which chart is
	// in focus and whether the bars count total openings or openings per 1,000 local jobs.
	const JOBS = [
		{ key: 'me', vis: 'jobs', view: 'total' },
		{ key: 'per', vis: 'jobs', view: 'per' },
		{ key: 'pay', vis: 'jobs', view: 'pay' }
	];
	const RISING = [
		{ key: 'everyone', vis: 'industries' },
		{ key: 'rent', vis: 'rent' },
		{ key: 'commute', vis: 'commute' },
		{ key: 'savings', vis: 'time' }
	];
	const MESSAGE = [
		{ key: 'why', vis: 'scatter' },
		{ key: 'pattern', vis: 'scatter' },
		{ key: 'claim', vis: 'none', solo: true } // the claim closes the stage alone, centered, with no visual
	];
	// Next steps: scrollytelling over one shared waterfall. "The full picture" shows the story's
	// offers read-only; scrolling on to "Your turn" keeps the chart pinned and slides in the offer cards.
	const NEXT = [
		{ key: 'table', vis: 'waterfall' },
		{ key: 'try', vis: 'waterfall' }
	];
	// Timeline row height, so all 40 metros fit the pinned panel on this screen.
	let innerHeight = $state(900);
	let laneH = $derived(Math.max(10, Math.min(22, (innerHeight - 340) / 40)));

	// The scroll index: one step per storyboard beat.
	const BEATS = [
		{ id: 'hook' },
		{ id: 'jobs' },
		{ id: 'rising' },
		{ id: 'message' },
		{ id: 'solution' }
	];

	let data = $state(null);
	let error = $state(null);

	// The story's two offers. By default the same for every reader: New York vs. Detroit, each at its
	// typical entry-level (25th-percentile) salary. They change only when the reader chooses "Read
	// story again" after trying their own offers, or back with "Set story to default".
	let offers = $state(null);

	// The final "Try other offers" step has its own copy, the only place a reader can change a city,
	// field or salary. Edits stay here until the reader sends them up with "Read story again".
	let tryOffers = $state(null);

	const sameOffer = (p, q) => p.city === q.city && p.field === q.field && p.salary === q.salary;
	const sameOffers = (p, q) => sameOffer(p.A, q.A) && sameOffer(p.B, q.B);
	const copyOffers = (o) => ({ A: { ...o.A }, B: { ...o.B } });
	// The reader has edited offers the story doesn't use yet.
	let tryDirty = $derived(!!(offers && tryOffers) && !sameOffers(tryOffers, offers));
	// The story itself follows the reader's offers, not the defaults.
	let custom = $derived(!!(data && offers) && !sameOffers(offers, defaultOffers(data)));
	// Counts the reader's edits, so the "Read story again" button pulses on every change.
	let edits = $state(0);
	// Bumped to rebuild the story from scratch with new offers; `notice` opens the title screen's note.
	let storyVersion = $state(0);
	let notice = $state(0);

	// Changing a city or field resets that offer's salary to the new typical pay; a salary change
	// is kept as an override.
	function setTryOffer(key, patch) {
		if (patch.city || patch.field) {
			const o = { ...tryOffers[key], ...patch };
			tryOffers[key] = offerAt(data, o.city, o.field);
		} else if (patch.salary != null) {
			tryOffers[key] = { ...tryOffers[key], salary: patch.salary };
		}
		edits++;
	}

	// Rebuild the whole story with the reader's offers and start again at the title screen.
	async function readAgain() {
		offers = copyOffers(tryOffers);
		storyVersion++;
		await tick();
		scrollTo({ top: 0, behavior: 'instant' });
		notice++;
	}

	// Back to the default story (and the default offers in "Try other offers"), from the title
	// screen's note: the reader is at the top, so the story is simply rebuilt.
	function resetStory() {
		offers = defaultOffers(data);
		tryOffers = defaultOffers(data);
		storyVersion++;
	}

	// The same reset from under the "Your turn" box: the reader stays where they are. Nothing is
	// rebuilt (a rebuild resets scroll-driven sections and would jump the page); the offers just
	// change in place, and the scroll is nudged back if the sections above changed height.
	let tryEl = $state(null);
	async function resetHere() {
		const before = tryEl?.getBoundingClientRect().top;
		offers = defaultOffers(data);
		tryOffers = defaultOffers(data);
		await tick();
		const after = tryEl?.getBoundingClientRect().top;
		if (before != null && after != null && after !== before) scrollBy({ top: after - before, behavior: 'instant' });
	}
	let tryIsDefault = $derived(!!(data && tryOffers) && sameOffers(tryOffers, defaultOffers(data)));

	onMount(async () => {
		try {
			const d = await loadData();
			offers = defaultOffers(d);
			tryOffers = defaultOffers(d);
			data = d;
		} catch (e) {
			error = e.message;
		}
	});
</script>

<svelte:head>
	<title>Beyond the First Paycheck</title>
	<meta
		name="description"
		content="An interactive data story that helps recent college graduates compare job offers across major U.S. metros. It looks past only salary to jobs in their field, rent, commuting, and what's left over each month after taxes and a modest budget. It draws on cost-of-living data from the Economic Policy Institute, jobs, wages and unemployment from the Bureau of Labor Statistics, rent and commutes from the Census American Community Survey, and price levels from the Bureau of Economic Analysis."
	/>
</svelte:head>

<TitleScreen
	offers={offers ?? prerendered.initialOffers}
	econ={data && offers ? titleEcon(data, offers) : prerendered.initialEcon}
	{custom}
	{notice}
	onreset={resetStory}
/>

{#if error}
	<p class="wrap status">Could not load data: {error}</p>
{:else if !data}
	<p class="wrap status">Loading…</p>
{:else}
	{#key storyVersion}
	<Scrolly steps={BEATS}>
		{#snippet scene(beat)}
			{#if beat.id === 'hook'}
				<Hook {data} {offers} />
			{:else if beat.id === 'jobs'}
				<StepStory id="jobs" steps={JOBS} text={jobsText} graphic={jobsVis} />
			{:else if beat.id === 'rising'}
				<StepStory id="rising" steps={RISING} text={risingText} graphic={risingVis} paired />
			{:else if beat.id === 'message'}
				<StepStory id="message" steps={MESSAGE} text={messageText} graphic={messageVis} />
			{:else}
				<StepStory id="next" steps={NEXT} text={nextText} graphic={nextVis} after={nextAfter} />
			{/if}
		{/snippet}
	</Scrolly>
	{/key}
	<Tooltip />
{/if}

<svelte:window bind:innerHeight />

<!-- ============ Rising insights: the words ============ -->
{#snippet jobsText(s)}
	{@const j = story.jobsForMe(data, offers)}
	{@const aMore = j.more === offers.A.city}
	{@const what = j.named ? `${j.label} ` : 'entry-level '}
	{#if s.key === 'me'}
		<h2>How are the job opportunities?</h2>
		<p>
			{#if j.ratio}
				{j.more} has {j.ratio}× as many {what}openings as {j.fewer}.
			{:else}
				{j.more} has {aMore ? j.jobsA : j.jobsB} {what}openings; {j.fewer} has none.
			{/if}
		</p>
		<p>More openings give you more chances to apply.</p>
	{:else if s.key === 'per'}
		<h2>Adjust for city size</h2>
		<p>
			A big city has more of every kind of job. Count openings per 1,000 local jobs instead, and {j.shift === 'flips'
				? 'the order flips'
				: j.shift === 'narrows'
					? 'the gap nearly closes'
					: 'the gap holds'}: {aMore ? j.perA : j.perB} in {j.more} against {aMore ? j.perB : j.perA} in {j.fewer}.
		</p>
		<p>
			A bigger share of the local jobs means your field shapes the economy, with more employers and networking events to
			seek opportunity with.
		</p>
	{:else}
		{@const p = story.payVsJobs(data, offers)}
		{@const pwhat = p.label === 'any field' ? 'entry-level' : p.label}
		<h2>Do more openings mean better pay?</h2>
		<p>
			Not necessarily. Across the major U.S. metros, there's only a loose association that more {pwhat} openings for young
			professionals means a higher annual salary. Still, there are clear city outliers that are willing to pay entry-level
			roles more.
		</p>
		<p>
			A typical {pwhat} salary is <strong>{p.salA}</strong> in {offers.A.city} and <strong>{p.salB}</strong> in
			{offers.B.city}, but {p.topCity} offers the highest starting salary of <strong>{p.topSal}</strong>.
		</p>
		<p>Drag down the list of cities, or click any of them, to select cities and see what they pay.</p>
	{/if}
{/snippet}

<!-- One pinned pair of charts for the three job steps. -->
{#snippet jobsVis(s)}
	<Proto1 {data} {offers} view={s.view} />
{/snippet}

{#snippet risingText(s)}
	{#if s.key === 'everyone'}
		<h2>But what do these cities really hire for?</h2>
		<p>{story.hiringMix(data, offers)}</p>
		<p>Cities built around a few fields are great for grads in them, and more competitive for everyone else.</p>
	{:else if s.key === 'rent'}
		{@const r = story.rent(data, offers)}
		<h2>You've landed the job, but where will you live?</h2>
		<p>
			A studio rents for <strong>{r.rentHi}</strong> a month in {r.hi}, {r.diff} more than {r.lo}'s rent of {r.rentLo}. The
			typical rent across major U.S. metros is {r.median}.
		</p>
		<p>
			With your offers, rent would take <strong>{r.shareA}</strong> of your take-home pay in {offers.A.city} and
			<strong>{r.shareB}</strong> in {offers.B.city}.
		</p>
		{#if r.bite}
			<p>
				<strong>Pricier cities may pay more, but not enough: the higher the rent, the bigger the share of your take-home pay.</strong>
			</p>
		{/if}
	{:else if s.key === 'commute'}
		{@const c = story.commute(data, offers)}
		<h2>Then, how will you get to work?</h2>
		<p>
			The average commute is <strong>{c.minA} minutes</strong> each way in {c.a} and <strong>{c.minB}</strong> in {c.b}.
		</p>
		<p>
			In {c.rider}, {c.riderShare} of workers get there by transit or on foot; in {c.driver}, {c.driveAlone} drive alone.
		</p>
		<p>
			Our budget assumes you own a car everywhere, so <strong>going car-free could stretch a paycheck further in transit cities</strong>.
		</p>
	{:else}
		{@const v = story.savings(data, offers)}
		<h2>All together: what’s left over each month?</h2>
		<p>After taxes, rent, commuting and a modest budget, with your offers:</p>
		{#each v as o (o.k)}
			<div class="left {o.k.toLowerCase()}">
				<span class="who">{o.city} · {o.salary}/yr</span>
				<b>{f$(Math.abs(o.left))}<small>/mo {o.left < 0 ? 'short' : 'left over'}</small></b>
			</div>
		{/each}
		<p>
			The modest budget is the Economic Policy Institute's estimate of what one adult needs for basics in each U.S. city, and
			$10,000 is a common first emergency fund, about three months of essentials.
		</p>
		<p>
			{#each story.savingsSummary(data, offers) as [t, strong]}{#if strong}<strong>{t}</strong>{:else}{t}{/if}{/each}
		</p>
	{/if}
{/snippet}

<!-- ============ Rising insights: the visuals ============ -->
{#snippet risingVis(s)}
	{#if s.vis === 'industries'}
		<Industries {data} {offers} />
	{:else if s.vis === 'rent'}
		<Rent {data} {offers} />
	{:else if s.vis === 'commute'}
		<Commute {data} {offers} />
	{:else}
		<Timeline {data} {offers} {laneH} />
	{/if}
{/snippet}

<!-- ============ Main message ============ -->
{#snippet messageText(s)}
	{@const m = story.message(data, offers)}
	{#if s.key === 'claim'}
		<h2 class="claim">Recent graduates should compare cities by what’s left over each month, not just what they earn annually.</h2>
		<p>
			{#if m.same}
				Both offers are in {m.hi}, so the comparison comes down to the salaries themselves.
			{:else}
				{#if m.reversed}
					Consider your offers: {m.hi} pays the {m.hiRank === '1st' ? '' : m.hiRank + '-'}highest typical entry salary
					among major U.S. metros, {m.payGap} more than {m.lo}, but after everyday expenses, {m.lo} leaves about
					{m.keepGap} more to keep each month.
				{:else}
					Consider your offers: {m.hi} pays {m.payGap} more a year and leaves more, but only {m.keepGap} more a month:
					most of the extra pay goes to higher costs.
				{/if}
			{/if}
		</p>
		<!-- The takeaway, last and bold; the narration box's closing-paragraph rule spaces it from the example. -->
		{#if !m.same}
			<p><strong>A bigger salary doesn't mean more left over, because higher-paying cities usually cost more.</strong></p>
		{/if}
	{:else if s.key === 'why'}
		<h2>Why “What’s Left Over”?</h2>
		<p>
			What’s Left Over is the realistic, honest number: it's what remains after all necessary expenses, from taxes and rent
			to budgeted food and commuting. A salary is the big-sticker number before any of that.
		</p>
		<!-- Grouped so the two lines sit evenly, without the extra gap before a closing paragraph. -->
		<div class="ranks">
			{#each m.ranks as r (r.city)}
				<p><strong>{r.city}</strong>: {r.salary} salary → {r.save} a month left over</p>
			{/each}
		</div>
	{:else}
		<h2>Across U.S. metros, a bigger salary rarely means more left over.</h2>
		{@const rSav = +m.rSav}
		<p>
			As expected, cities that pay more also cost more, so the extra pay mostly goes to bills.
			{#if rSav <= -0.2}
				If anything, higher-paying cities leave slightly less each month (correlation {m.rSav.replace('-', '−')}).
			{:else if rSav >= 0.2}
				Higher-paying cities leave only slightly more each month (correlation {m.rSav}).
			{:else}
				Salary and what's left over are barely linked (correlation {m.rSav.replace('-', '−')}).
			{/if}
		</p>
		<p>Filter by region to see where it holds, or drag across the chart to see where the selected metros' pay goes.</p>
	{/if}
{/snippet}

<!-- One scatter for the first two steps, its mode following the step (the closing claim shows alone):
     'why' highlights the two offers and the line between them, 'pattern' emphasizes the savings axis. -->
{#snippet messageVis(s)}
	{#if s.vis === 'scatter'}
		<Message {data} {offers} mode={s.key === 'why' ? 'focus' : 'savings'} />
	{/if}
{/snippet}

<!-- ============ Next steps ============ -->
{#snippet nextText(s)}
	{#if s.key === 'table'}
		{@const v = story.verdict(data, offers)}
		<h2>The full picture of your two offers</h2>
		<p>
			{#if v.same}
				Both offers are in {v.hi}, so the higher salary simply keeps more.
			{:else if v.biggerWins}
				{v.hi} pays {v.payGap} more and also leaves {v.keepGap} more each month. Here the bigger number wins, but weigh
				the rest of the picture too.
			{:else}
				{v.hi} pays {v.payGap} more a year, yet {v.lo} leaves <strong>{v.keepGap} more in your pocket every month</strong>.
				The gap is driven by cost of living differences.
			{/if}
		</p>
	{:else}
		<h2>Your turn: try other offers</h2>
		<p>
			Now it's your turn to try actual offers. Change either offer's city and field on the cards, or type or use − / + to
			try a salary other than the local typical one, and watch where the month's pay goes.
		</p>
	{/if}
{/snippet}

<!-- Under the "Your turn" box: send the reader's offers up into the story, or reset it. -->
{#snippet nextAfter(s)}
	{#if s.key === 'try'}
		<div class="story-actions" bind:this={tryEl}>
			{#if tryDirty}
				<!-- Re-keyed on every edit so the pulse replays with each change. Drawn in the narration
				     boxes' doodle style (a sketched box behind the label). -->
				{#key edits}
					<button class="doodle pulse" onclick={readAgain}>
						<SketchBox r={18} seed={9} shadow="var(--accent)" /><!-- same as the narration boxes (StepStory BOX_SEED) -->
						Read story again with these offers
					</button>
				{/key}
			{/if}
			<button class="doodle" onclick={resetHere} disabled={tryIsDefault && !custom}>
				<SketchBox r={18} seed={9} shadow="var(--accent)" /><!-- same as the narration boxes (StepStory BOX_SEED) -->
				Set story to default
			</button>
		</div>
	{/if}
{/snippet}

{#snippet nextVis(s)}
	<!-- One waterfall for both steps: read-only story offers, then the reader's editable offers. -->
	<!-- A single instance, so scrolling between the steps eases the bars and slides the cards in. -->
	<Waterfall {data} offers={s.key === 'try' ? tryOffers : offers} editable={s.key === 'try'} setOffer={setTryOffer} />
{/snippet}

<footer id="about">
	<div class="wrap">
		<p>
			<strong>About the data.</strong> One combined dataset for 40 U.S. metro areas (matched on CBSA code). Cost of
			living from the Economic Policy Institute Family Budget Calculator (single adult, 2026 edition, 2025 dollars).
			Jobs and wages from BLS OEWS (May 2025), keeping the 132 occupations that typically require a bachelor's degree
			and no experience. Population, rent and commutes from the Census ACS 2024. Price levels from BEA Regional Price
			Parities. Unemployment from BLS LAUS (2025). "Entry-level salary" is the employment-weighted 25th-percentile wage
			across those occupations, computed for each city and field; OEWS covers all workers, not just new hires, so the 25th percentile stands in for starting pay. What’s Left Over = estimated take-home at that salary minus EPI's budget excluding taxes; the
			budget assumes car ownership everywhere, so transit-heavy metros such as New York are likely understated.
		</p>
		<p>CS 1710 · Lorena Alvarez, Anna Feng, Ivy Qin</p>
	</div>
</footer>

<style>
	/* "Your turn" actions, under its narration box. */
	.story-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 18px;
	}
	.story-actions button {
		font-size: 14px;
		padding: 8px 14px;
	}
	/* The doodle button: a sketched box (SketchBox) behind the label, like the narration boxes. */
	.story-actions .doodle {
		position: relative;
		isolation: isolate;
		font: inherit;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 15px;
		color: var(--ink);
		background: none;
		border: 0;
		padding: 12px 20px;
		cursor: pointer;
	}
	.story-actions .doodle:focus-visible {
		outline: 2px solid var(--control-active);
		outline-offset: 4px;
	}
	.story-actions button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	/* One pulse per edit: a quick swell and settle. */
	.pulse {
		animation: pulse 700ms ease-out;
	}
	@keyframes pulse {
		0% {
			transform: scale(1);
		}
		30% {
			transform: scale(1.08);
		}
		60% {
			transform: scale(0.98);
		}
		100% {
			transform: scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.pulse {
			animation: none;
		}
	}
	/* Main-message claim, larger than other step headings. */
	:global(.stepstory .text h2.claim) {
		font-size: 28px;
	}
	/* "What's left" figures in the savings step. */
	.left {
		border-left: 4px solid var(--a);
		padding: 4px 0 4px 12px;
		margin: 10px 0;
		display: flex;
		flex-direction: column;
		font-size: 13px;
		color: var(--ink-2);
	}
	.left.b {
		border-left-color: var(--b);
	}
	.left .who {
		font-size: 11px;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		font-weight: 650;
		color: var(--muted);
	}
	.left b {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 26px;
		line-height: 1.15;
		color: var(--ink);
		font-variant-numeric: tabular-nums;
	}
	.left b small {
		font-size: 14px;
		color: var(--ink-2);
	}
	.status {
		padding-top: 40px;
		color: var(--ink-2);
	}
	footer {
		padding: 40px 0 60px;
		color: var(--muted);
		font-size: 13px;
	}
</style>
