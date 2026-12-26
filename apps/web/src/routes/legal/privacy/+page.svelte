<!-- apps/web/src/routes/legal/privacy/+page.svelte -->
<script lang="ts">
	import * as m from '#lib/paraglide/messages.js';
</script>

<article class="prose max-w-3xl" data-testid="privacy-page">
	<h1>{m.legal_privacy_title()}</h1>
	<nav aria-label={m.toc_label()}>
		<ul>
			<li><a href="#who">Who is responsible</a></li>
			<li><a href="#data">What we store</a></li>
			<li><a href="#providers">Sign-in providers</a></li>
			<li><a href="#retention">How long we keep it</a></li>
			<li><a href="#choices">Your choices</a></li>
		</ul>
	</nav>

	<h2 id="who">Who is responsible</h2>
	<p>
		Stoa is the controller for the account and project information you give this service. Supabase
		hosts the database and authentication and acts as a processor for that customer data, under its
		<a href="https://supabase.com/privacy" target="_blank" rel="noreferrer">privacy notice</a>
		and
		<a
			href="https://supabase.com/legal/customer-resources/data-processing-addendum"
			target="_blank"
			rel="noreferrer"
		>
			data processing addendum
		</a>.
	</p>

	<h2 id="data">What we store</h2>
	<p>
		We store your name, optional affiliation and bio, the sign-in provider you used, and the
		projects, reviews, and manuscript drafts you create. Draft manuscripts saved in the browser stay
		in IndexedDB on that device. We do not collect bank details in this version.
	</p>

	<h2 id="providers">Sign-in providers</h2>
	<p>
		ORCID is the researcher sign-in. We store the ORCID iD and the name ORCID releases. ORCID keeps
		a record until you deactivate it, and after deactivation it keeps the ORCID iD plus a hash of
		your email so the identifier is not reused. See the
		<a href="https://info.orcid.org/privacy-policy/" target="_blank" rel="noreferrer">
			ORCID privacy policy
		</a>.
	</p>
	<p>
		GitHub, Google, and Microsoft are optional for donors and reviewers. We store the name and email
		those services release during sign-in. GitHub keeps personal data while the GitHub account is
		active and as needed for legal duties, described in the
		<a
			href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement"
			target="_blank"
			rel="noreferrer"
		>
			GitHub privacy statement
		</a>. Google handles its own sign-in under the
		<a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
			Google privacy policy
		</a>. Microsoft handles its own sign-in under the
		<a href="https://privacy.microsoft.com/privacystatement" target="_blank" rel="noreferrer">
			Microsoft privacy statement
		</a>.
	</p>

	<h2 id="retention">How long we keep it</h2>
	<p>
		We keep your Stoa profile and projects while the account exists. If you ask for deletion, we
		delete the account row and the projects it owns. Supabase states that customer data in a deleted
		project is removed within 30 days, and that account information needed for legal duties may
		remain for up to 60 days after an account is closed. Public research text you have already
		listed can remain part of the public record so citations stay intact.
	</p>

	<h2 id="choices">Your choices</h2>
	<p>
		You can edit your name, affiliation, and bio from the dashboard. You can sign out on this device
		at any time. To close an account, write to the operator of this deployment. We do not sell
		personal information.
	</p>
</article>
