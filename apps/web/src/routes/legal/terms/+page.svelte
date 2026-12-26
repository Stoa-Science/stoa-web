<!-- apps/web/src/routes/legal/terms/+page.svelte -->
<script lang="ts">
	import * as m from '#lib/paraglide/messages.js';
</script>

<article class="prose max-w-3xl" data-testid="terms-page">
	<h1>{m.legal_terms_title()}</h1>
	<p>This is the working draft of the porch rules for this release.</p>
	<nav aria-label={m.toc_label()}>
		<ul>
			<li><a href="#access">Access</a></li>
			<li><a href="#copyright">Copyright</a></li>
			<li><a href="#conduct">Conduct</a></li>
			<li><a href="#records">Records</a></li>
		</ul>
	</nav>
	<h2 id="access">Access</h2>
	<p>
		Reading is free. Publishing does not charge an article processing fee. An account is required to
		create a draft, list a project, or post a review note.
	</p>
	<h2 id="copyright">Copyright</h2>
	<p>
		Authors keep copyright. Listed work is offered under CC BY 4.0 or CC0, as the project lead
		states. Stoa does not take an assignment of the manuscript.
	</p>
	<h2 id="conduct">Conduct</h2>
	<p>
		Do not post another person's private data, do not misrepresent a method, and do not use the
		review forum to harass. A concern note is for a specific revision. Stoa may pause an account
		that breaks these rules.
	</p>
	<h2 id="records">Records</h2>
	<p>
		Null results are welcome. A project that goes quiet may later be marked open for adoption. The
		original attribution stays with the frozen record.
	</p>
</article>
