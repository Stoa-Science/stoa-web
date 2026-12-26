<!-- apps/web/src/routes/legal/terms/+page.svelte -->
<script lang="ts">
	import * as m from '#lib/paraglide/messages.js';
</script>

<article class="prose max-w-3xl" data-testid="terms-page">
	<h1>{m.legal_terms_title()}</h1>
	<p>These porch rules govern use of this Stoa deployment.</p>
	<nav aria-label={m.toc_label()}>
		<ul>
			<li><a href="#access">Access</a></li>
			<li><a href="#copyright">Copyright and open licenses</a></li>
			<li><a href="#conduct">Conduct and moderation</a></li>
			<li><a href="#funding">Support and escrow</a></li>
			<li><a href="#records">Records and open foundations</a></li>
			<li><a href="#software">Software license</a></li>
		</ul>
	</nav>

	<h2 id="access">Access</h2>
	<p>
		Reading listed projects, reviews, and published files is free. Publishing does not charge an
		article processing fee. An account is required to create a draft, list a project, publish files,
		post a review note, or support research.
	</p>

	<h2 id="copyright">Copyright and open licenses</h2>
	<p>
		Authors keep copyright. Before listing a project or publishing files, the project lead chooses
		either CC BY 4.0 (attribution) or CC0 1.0 (public domain dedication) and declares the primary
		language. That license and language choice locks after first publication so readers and
		downstream researchers can rely on it. Stoa does not take an assignment of the manuscript.
	</p>
	<p>
		Derivative projects forked from a CC BY 4.0 study must remain licensed under CC BY 4.0 and keep
		attribution to the original record.
	</p>

	<h2 id="conduct">Conduct and moderation</h2>
	<p>
		Do not upload copyrighted material without permission, do not publish another person's private
		data without lawful consent, do not fabricate or misrepresent methods or results, and do not use
		the review forum to harass. A concern note belongs on a specific revision.
	</p>
	<p>
		Anyone can report a published file or project for copyright, privacy, abuse, or scientific
		integrity concerns. Deployment moderators can hide or restore reported files, pause accounts
		that break these rules, or halt a project when required, with actions recorded in a moderation
		log.
	</p>

	<h2 id="funding">Support and escrow</h2>
	<p>
		Optional financial gifts support public research and field grant pools. Gifts are not equity,
		loans, royalties, or investment contracts, and do not grant private ownership over resulting
		research. Releases follow verified project activity and published milestones, and advisory pool
		signals help guide field pool allocation without creating binding obligations on donors.
	</p>

	<h2 id="records">Records and open foundations</h2>
	<p>
		Null results and replication studies are welcome. A project that stops confirming activity may
		later be marked as an Open Foundation eligible for adoption by another verified researcher. The
		original authors stay credited on the frozen record.
	</p>

	<h2 id="software">Software license</h2>
	<p>
		The Stoa platform software is free software licensed under the GNU Affero General Public License
		version 3 or later (GNU AGPLv3). Research manuscripts and datasets stay under each project's own
		open license (CC BY 4.0 or CC0 1.0).
	</p>
</article>
