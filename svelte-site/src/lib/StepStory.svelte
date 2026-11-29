<script>
	import { onMount } from 'svelte';
	import scrollama from 'scrollama';
	import { fade } from 'svelte/transition';
	import SketchBox from '#lib/SketchBox.svelte';
	// The same hand-drawn wobble as the hook's narration boxes (Hook.svelte's BOX_SEED).
	const BOX_SEED = 9;

	// One stage of the story, in one of two layouts:
	//
	// Scrollytelling (default): text cards scroll on the left while a visual stays pinned on the
	// right. Scrollama marks the card crossing the middle of the screen as active, and the visual
	// follows it: `steps[i].vis` names which visual to show (a change cross-fades), and the `graphic`
	// snippet gets the active step so a visual can also adjust within itself. Steps with
	// `solo: true` (the closing claim) are drawn after the pinned area, centered across the full
	// width with no visual, so the pinned chart has scrolled away before they arrive.
	//
	// `paired`: no scrollytelling. Each step is an ordinary page section: its narration on the left,
	// centered on the full height of its visual on the right (captions included). Generous padding
	// keeps pairs apart; the reader just scrolls from one to the next.
	//
	// Narrow screens drop the side-by-side layouts: each card is followed by its own visual.
	// `after` (optional): a snippet drawn under a step's narration box, e.g. buttons.
	let { id, steps, text, graphic, paired = false, after = null } = $props();

	let scrolly = $derived(steps.filter((s) => !s.solo));
	let solos = $derived(steps.filter((s) => s.solo));

	let active = $state(0);
	let stepEls = $state([]);
	let stacked = $state(false);
	let reduced = $state(false);

	onMount(() => {
		reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const mq = matchMedia('(max-width: 900px)');
		stacked = mq.matches;
		const onMq = () => (stacked = mq.matches);
		mq.addEventListener('change', onMq);
		if (paired) return () => mq.removeEventListener('change', onMq);

		const scroller = scrollama();
		scroller
			.setup({ step: stepEls.filter(Boolean), offset: 0.55 })
			.onStepEnter(({ index }) => (active = index));
		const onResize = () => scroller.resize();
		addEventListener('resize', onResize);
		return () => {
			removeEventListener('resize', onResize);
			mq.removeEventListener('change', onMq);
			scroller.destroy();
		};
	});

	let step = $derived(scrolly[active]);
	const dur = () => (reduced ? 0 : 450);
</script>

{#snippet card(s, i)}
	<div class="narration text">
		<SketchBox r={18} seed={BOX_SEED} shadow="var(--accent)" />
		{@render text(s, i)}
	</div>
{/snippet}

{#if paired}
	<section class="stepstory paired" class:stacked {id}>
		{#each steps as s, i (s.key)}
			<!-- data-stop: each pair is a stop for the story's < > buttons (Scrolly.svelte). -->
			<div class="pair" data-stop="center">
				<div class="pair-text">
					{@render card(s, i)}
					{#if after}{@render after(s, i)}{/if}
				</div>
				<div class="pair-vis">{@render graphic(s, i)}</div>
			</div>
		{/each}
	</section>
{:else}
	<section class="stepstory" {id}>
		<div class="layout" class:stacked>
			<div class="steps">
				{#each scrolly as s, i (s.key)}
					<!-- data-stop: each card is a stop for the story's < > buttons (Scrolly.svelte). -->
					<div class="step" class:active={i === active} data-stop="center" bind:this={stepEls[i]}>
						{@render card(s, i)}
						{#if after}{@render after(s, i)}{/if}
						{#if stacked}
							<div class="inline-vis">{@render graphic(s, i)}</div>
						{/if}
					</div>
				{/each}
			</div>
			{#if !stacked && step}
				<div class="visual">
					<div class="frame">
						{#key step.vis}
							<div class="vis" in:fade={{ duration: dur(), delay: dur() * 0.4 }} out:fade={{ duration: dur() * 0.6 }}>
								{@render graphic(step, active)}
							</div>
						{/key}
					</div>
				</div>
			{/if}
		</div>
		{#each solos as s (s.key)}
			<div class="solo" class:stacked data-stop="center">
				{@render card(s, steps.indexOf(s))}
			</div>
		{/each}
	</section>
{/if}

<style>
	/* ---------- shared: narration cards ---------- */
	/* Narration cards in the hook's doodle style: a sketched box (SketchBox) behind the text, with
	   a pen-drawn ink outline and a shadow in the accent color. */
	.narration {
		position: relative;
		isolation: isolate;
		padding: 20px 24px;
		min-width: 0;
	}
	.text :global(h2) {
		font-size: 26px;
		line-height: 1.2;
		margin: 0 0 10px;
	}
	.text :global(p) {
		font-size: 15px;
		color: var(--ink-2);
		margin: 0 0 10px;
	}
	.text :global(p:last-child) {
		margin-bottom: 0;
	}
	/* An extra line of space before a box's closing paragraph (when it has more than one). Only
	   direct children count, so paragraphs grouped in a wrapper keep even spacing. */
	.text > :global(p:last-child:not(:first-of-type)) {
		margin-top: 1.5em;
	}
	.text :global(strong) {
		color: var(--ink);
	}

	/* ---------- paired: one ordinary section per step ---------- */
	/* Padding (16vh above and below, so 32vh between pairs) keeps one pair clear of the next. */
	.pair {
		max-width: 1320px;
		margin: 0 auto;
		padding: 16vh 24px;
		box-sizing: border-box;
		display: grid;
		grid-template-columns: minmax(280px, 360px) minmax(0, 1fr);
		gap: 40px;
		align-items: center;
	}
	@media (min-width: 1240px) {
		.pair {
			padding-right: 72px; /* room for the step rail */
		}
	}
	.pair-text {
		min-width: 0;
	}
	.pair-vis {
		min-width: 0;
	}
	.paired.stacked .pair {
		display: block;
		min-height: 0;
		padding: 0 16px 56px;
	}
	.paired.stacked .pair-vis {
		margin-top: 14px;
	}

	/* ---------- scrollytelling ---------- */
	.layout {
		max-width: 1320px;
		margin: 0 auto;
		padding: 0 24px;
		display: grid;
		grid-template-columns: minmax(280px, 360px) minmax(0, 1fr);
		gap: 40px;
	}
	/* Leave the right margin to the step-indicator rail on wide screens. */
	@media (min-width: 1240px) {
		.layout {
			padding-right: 72px;
		}
	}
	.steps {
		grid-column: 1;
		grid-row: 1;
		/* No padding: each step is one screen tall, so a step filling the screen lines its card up
		   with the pinned chart's middle; the chart scrolls away right after the last step. */
		padding: 0;
	}
	/* One screen per step, card centered in it: the same vertical middle as the pinned visual. */
	.step {
		min-height: 100vh;
		min-height: 100svh;
		display: flex;
		flex-direction: column;
		justify-content: center;
	}
	.step .text {
		opacity: 0.35;
		transition: opacity 350ms;
	}
	.step.active .text {
		opacity: 1;
	}
	/* The pinned visual, centered in the screen. Visuals stack in one cell so they cross-fade. It
	   stays pinned only within the layout, so it scrolls away before the solo claim below. */
	.visual {
		grid-column: 2;
		grid-row: 1;
		position: sticky;
		top: 0;
		height: 100vh;
		height: 100svh;
		display: flex;
		align-items: center;
		align-self: start;
	}
	.frame {
		width: 100%;
		display: grid;
		/* A visual taller than a short screen scrolls inside the panel rather than spilling off it. */
		max-height: calc(100vh - 32px);
		overflow-y: auto;
	}
	.vis {
		grid-area: 1 / 1;
		min-width: 0;
	}

	/* The solo claim, centered on the page (symmetric side padding), close below the chart. */
	/* A full screen to itself, the box centered in it: a moment where only the claim shows, with the
	   chart scrolled off above and the next section not yet in view. */
	.solo {
		min-height: 100vh;
		min-height: 100svh;
		box-sizing: border-box;
		padding: 0 24px;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.solo .narration {
		max-width: 780px;
		min-height: 31vh;
		min-height: 31svh;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		justify-content: center;
		text-align: center;
		padding: 48px 56px;
	}

	/* Narrow screens: no pinning; each text card is followed by its own visual. */
	.layout.stacked {
		display: block;
		padding: 0 16px;
	}
	.layout.stacked .steps {
		padding: 0 0 8vh;
	}
	.layout.stacked .step {
		min-height: 0;
		margin-bottom: 40px;
	}
	.layout.stacked .text {
		opacity: 1;
	}
	.inline-vis {
		margin-top: 14px;
	}
	.solo.stacked {
		min-height: 0;
		padding: 0 16px 56px;
	}
	.solo.stacked .narration {
		min-height: 20vh;
		min-height: 20svh;
		padding: 32px 24px;
	}
</style>
