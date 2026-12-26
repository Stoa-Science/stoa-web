<!-- apps/web/src/routes/+error.svelte -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import * as m from '#lib/paraglide/messages.js';

	const isNotFound = $derived(page.status === 404);
</script>

<section class="max-w-xl py-8" role="alert" data-testid="error-page">
	<p class="font-mono text-sm opacity-60">{page.status}</p>
	<h1 class="font-display mt-2 text-4xl">
		{isNotFound ? m.error_not_found_title() : m.error_generic_title()}
	</h1>
	<p class="mt-4 text-base opacity-80">
		{isNotFound ? m.error_not_found_body() : m.error_generic_body()}
	</p>
	<div class="mt-6 flex flex-wrap gap-3">
		<a class="btn btn-primary" href={resolve('/')} data-testid="error-home-link">
			{m.error_back_home()}
		</a>
		<a class="btn btn-outline" href={resolve('/explore')} data-testid="error-explore-link">
			{m.error_browse_porch()}
		</a>
	</div>
</section>
