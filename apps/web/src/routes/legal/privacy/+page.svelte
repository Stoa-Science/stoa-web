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
			<li><a href="#processors">Storage, mail, and payment processors</a></li>
			<li><a href="#retention">How long we keep it</a></li>
			<li><a href="#choices">Your choices</a></li>
		</ul>
	</nav>

	<h2 id="who">Who is responsible</h2>
	<p>
		Stoa is the controller for the account and project information you give this service. Supabase
		hosts the database, authentication, and Edge Functions and acts as a processor for that customer
		data, under its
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
		We store your name, optional affiliation and bio, optional account email address for activity
		check-ins, the sign-in provider you used, and the projects, revisions, co-author invitations,
		review notes, advisory pool signals, content reports, and published file records you create.
		Unpublished browser manuscript drafts stay in IndexedDB on that device.
	</p>
	<p>
		When you support a project or field pool, we store the gift amount, timestamp, and whether you
		opted to show your name publicly on the project page. We never store raw payment card numbers or
		bank account routing numbers. For researchers who connect a payout account, we store only the
		opaque payment-processor account identifier needed to verify payout eligibility and record
		transfer status.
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

	<h2 id="processors">Storage, mail, and payment processors</h2>
	<ul>
		<li>
			<strong>Published files:</strong> Manuscripts, datasets, and supplements you publish are stored
			in private S3-compatible object storage (such as Cloudflare R2 or Backblaze B2), verified with SHA-256
			checksums, and downloaded through short-lived signed links.
		</li>
		<li>
			<strong>Payments and researcher payouts:</strong> When enabled on a deployment, card gifts and
			bank payout onboarding are processed directly by Stripe under the
			<a href="https://stripe.com/privacy" target="_blank" rel="noreferrer">
				Stripe privacy policy
			</a>.
		</li>
		<li>
			<strong>Activity check-in mail:</strong> When enabled, one-click activity check-in emails are delivered
			through a transactional email provider (such as Resend) using single-use signed tokens that do not
			expose private project files.
		</li>
		<li>
			<strong>Open Science Framework (OSF):</strong> If you choose to link an OSF project, Stoa
			reads the linked file metadata you authorize from
			<a href="https://osf.io" target="_blank" rel="noreferrer">OSF</a> so activity updates can be reflected
			on the porch.
		</li>
	</ul>

	<h2 id="retention">How long we keep it</h2>
	<p>
		We keep your Stoa profile and projects while the account exists. If you ask for deletion, we
		delete the account row and draft records it owns. Supabase states that customer data in a
		deleted project is removed within 30 days, and that account information needed for legal duties
		may remain for up to 60 days after an account is closed. Public research text, published
		revisions, moderation audit logs, and financial ledger records required for legal or accounting
		duties can remain part of the record so citations and accounting stay intact.
	</p>

	<h2 id="choices">Your choices</h2>
	<p>
		You can edit your name, affiliation, bio, and check-in email address from the dashboard. Donors
		can turn public name attribution on or off for each gift at any time from the project page. You
		can sign out on this device at any time. To close an account, write to the operator of this
		deployment. We do not sell personal information.
	</p>
</article>
