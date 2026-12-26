<!-- apps/web/src/routes/+page.svelte -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { PillarMark } from '@stoa/ui';
	import * as m from '#lib/paraglide/messages.js';
</script>

<section data-testid="home-hero">
	<PillarMark class="mb-8 h-12 w-8" />
	<h1 class="text-6xl leading-none md:text-7xl">{m.brand()}</h1>
	<p class="mt-4 text-sm font-medium tracking-[0.14em] text-secondary uppercase">{m.eyebrow()}</p>
	<p class="mt-8 max-w-xl text-lg leading-relaxed">{m.hero_title()}</p>
	<p class="mt-4 max-w-xl leading-relaxed text-secondary">{m.hero_body()}</p>
	<div class="mt-8 flex flex-wrap gap-3">
		<a class="btn btn-primary" href={resolve('/explore')} data-testid="home-explore"
			>{m.cta_explore()}</a
		>
		<a class="btn btn-outline" href={resolve('/sign-in')} data-testid="home-sign-in"
			>{m.cta_sign_in()}</a
		>
	</div>
</section>

<ul class="mt-16 divide-y border-t border-base-300">
	<li class="py-6">
		<h2 class="text-2xl">{m.pillar_review_title()}</h2>
		<p class="mt-1 text-secondary">{m.pillar_review_body()}</p>
	</li>
	<li class="py-6">
		<h2 class="text-2xl">{m.pillar_heartbeat_title()}</h2>
		<p class="mt-1 text-secondary">{m.pillar_heartbeat_body()}</p>
	</li>
	<li class="py-6">
		<h2 class="text-2xl">{m.pillar_foundation_title()}</h2>
		<p class="mt-1 text-secondary">{m.pillar_foundation_body()}</p>
	</li>
</ul>
<p class="mt-10 text-sm text-base-content/45" data-testid="home-colophon">{m.colophon()}</p>
