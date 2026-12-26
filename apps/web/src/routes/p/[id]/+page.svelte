<!-- apps/web/src/routes/p/[id]/+page.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { PlainSummary, StatusBadge } from '@stoa/ui';
	import type { PublishedArtifact } from '@stoa/types';
	import { auth } from '#lib/auth.svelte.ts';
	import {
		canAdoptOpenFoundation,
		canForkProject,
		getLineageProject,
		listDerivativeProjects,
		normalizeOrcidId
	} from '#lib/collaboration.ts';
	import { readFiatStatus } from '#lib/fiat.ts';
	import { formatUsdNumber } from '#lib/format.ts';
	import { licenseLabel, statusLabel } from '#lib/labels.ts';
	import { languageLabel } from '#lib/languages.ts';
	import HeartbeatPanel from '#lib/porch/HeartbeatPanel.svelte';
	import OsfLinkedFiles from '#lib/porch/OsfLinkedFiles.svelte';
	import PublishedArtifacts from '#lib/porch/PublishedArtifacts.svelte';
	import ReportModal from '#lib/porch/ReportModal.svelte';
	import ReviewForum from '#lib/porch/ReviewForum.svelte';
	import RevisionTimeline from '#lib/porch/RevisionTimeline.svelte';
	import { artifactBasename, readPublishingStatus } from '#lib/publishing.ts';
	import { nodeById, taxonomyLine } from '#lib/taxonomy.ts';
	import {
		getEscrowBalance,
		getProject,
		listPayouts,
		listTaxonomy,
		listTranches
	} from '#lib/projects.ts';
	import {
		computeSummarySha256,
		listProjectSummaryTranslations,
		selectDisplayedSummary
	} from '#lib/translations.ts';
	import * as m from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import ContributorList from './ContributorList.svelte';
	import DonateForm from './DonateForm.svelte';
	import ForkModal from './ForkModal.svelte';
	import FundingStatus from './FundingStatus.svelte';
	import MyGifts from './MyGifts.svelte';
	import SupporterList from './SupporterList.svelte';

	const id = $derived(page.params.id ?? '');
	const projectQuery = createQuery(() => ({
		queryKey: ['projects', id],
		enabled: auth.configured && id.length > 0,
		queryFn: () => getProject(id, m.project_missing())
	}));
	const escrowQuery = createQuery(() => ({
		queryKey: ['projects', id, 'escrow-live'],
		enabled: auth.configured && id.length > 0,
		staleTime: 0,
		gcTime: 0,
		queryFn: () => getEscrowBalance(id)
	}));
	const fiatQuery = createQuery(() => ({
		queryKey: ['fiat-status'],
		queryFn: () => readFiatStatus(),
		staleTime: 30_000
	}));
	const publishingStatusQuery = createQuery(() => ({
		queryKey: ['publishing-status'],
		queryFn: () => readPublishingStatus(),
		staleTime: 30_000
	}));
	const trancheQuery = createQuery(() => ({
		queryKey: ['projects', id, 'tranches'],
		enabled: auth.configured && id.length > 0 && projectQuery.data != null,
		queryFn: () => listTranches(id)
	}));
	const payoutQuery = createQuery(() => ({
		queryKey: ['projects', id, 'payouts', auth.session?.user.id ?? ''],
		enabled:
			auth.configured && id.length > 0 && projectQuery.data?.owner_id === auth.session?.user.id,
		queryFn: () => listPayouts(id)
	}));

	const taxonomyQuery = createQuery(() => ({
		queryKey: ['taxonomy'],
		enabled: auth.configured,
		staleTime: Infinity,
		queryFn: () => listTaxonomy(m.taxonomy_error())
	}));
	const parentProjectQuery = createQuery(() => ({
		queryKey: ['projects', id, 'parent', projectQuery.data?.forked_from_project_id ?? ''],
		enabled: auth.configured && (projectQuery.data?.forked_from_project_id?.length ?? 0) > 0,
		queryFn: () => getLineageProject(projectQuery.data?.forked_from_project_id ?? '')
	}));
	const successorProjectQuery = createQuery(() => ({
		queryKey: ['projects', id, 'successor', projectQuery.data?.successor_project_id ?? ''],
		enabled: auth.configured && (projectQuery.data?.successor_project_id?.length ?? 0) > 0,
		queryFn: () => getLineageProject(projectQuery.data?.successor_project_id ?? '')
	}));
	const derivativesQuery = createQuery(() => ({
		queryKey: ['projects', id, 'derivatives'],
		enabled:
			auth.configured &&
			id.length > 0 &&
			projectQuery.data != null &&
			projectQuery.data.status !== 'draft',
		queryFn: () => listDerivativeProjects(id)
	}));
	const translationsQuery = createQuery(() => ({
		queryKey: ['projects', id, 'summary-translations'],
		enabled: auth.configured && id.length > 0 && projectQuery.data != null,
		queryFn: () => listProjectSummaryTranslations(id)
	}));
	const activeLocale = $derived(getLocale());
	let showOriginalSummary = $state(false);
	let summarySha256 = $state<string | null>(null);

	$effect(() => {
		void id;
		showOriginalSummary = false;
	});

	$effect(() => {
		const rawSummary = projectQuery.data?.plain_english_summary ?? '';
		let cancelled = false;
		void computeSummarySha256(rawSummary).then((hash) => {
			if (!cancelled) summarySha256 = hash;
		});
		return () => {
			cancelled = true;
		};
	});

	const displayedSummary = $derived.by(() => {
		const project = projectQuery.data;
		if (!project) return null;
		return selectDisplayedSummary({
			summary: project.plain_english_summary,
			sourceLanguage: project.language_code,
			sourceSha256: summarySha256,
			activeLocale,
			translations: translationsQuery.data ?? [],
			showOriginal: showOriginalSummary
		});
	});

	const summaryBadgeLabel = $derived.by(() => {
		if (!displayedSummary?.showingTranslation || !displayedSummary.translation) return null;
		return displayedSummary.translation.is_machine_translated
			? m.summary_machine_badge()
			: m.summary_translated_badge();
	});

	const summaryDisclosure = $derived.by(() => {
		if (!displayedSummary?.showingTranslation || !displayedSummary.translation) return null;
		const sourceLanguage = languageLabel(displayedSummary.sourceLanguage, activeLocale);
		if (!displayedSummary.translation.is_machine_translated) {
			return m.summary_human_disclosure({ sourceLanguage });
		}
		if (displayedSummary.translation.provider_label) {
			return m.summary_machine_disclosure_provider({
				sourceLanguage,
				provider: displayedSummary.translation.provider_label
			});
		}
		return m.summary_machine_disclosure({ sourceLanguage });
	});

	const summaryStaleNote = $derived(
		displayedSummary?.showingTranslation && displayedSummary.isStale ? m.summary_stale_note() : null
	);

	const summaryToggleLabel = $derived.by(() => {
		if (!displayedSummary?.translation) return null;
		if (displayedSummary.showingTranslation) {
			return m.summary_show_original({
				language: languageLabel(displayedSummary.sourceLanguage, activeLocale)
			});
		}
		return m.summary_show_translation({
			language: languageLabel(displayedSummary.translation.target_language, activeLocale)
		});
	});
	const fieldSlug = $derived.by(() => {
		const project = projectQuery.data;
		if (!project) return null;
		return nodeById(taxonomyQuery.data, project.field_id)?.slug ?? null;
	});
	const fieldLine = $derived.by(() => {
		const project = projectQuery.data;
		if (!project) return '';
		const field = nodeById(taxonomyQuery.data, project.field_id);
		const subfield = nodeById(taxonomyQuery.data, project.subfield_id);
		return taxonomyLine(field?.slug ?? null, subfield?.slug ?? null);
	});
	const isOwner = $derived(
		auth.session != null && projectQuery.data?.owner_id === auth.session.user.id
	);
	const canFork = $derived(auth.session != null && canForkProject(projectQuery.data));
	const canAdopt = $derived(canAdoptOpenFoundation(projectQuery.data, auth.profile));
	const ownerOrcid = $derived(normalizeOrcidId(projectQuery.data?.owner?.orcid_id));
	const moderationEnabled = $derived(publishingStatusQuery.data?.moderation_enabled === true);
	const canReport = $derived(
		moderationEnabled &&
			auth.session != null &&
			projectQuery.data != null &&
			projectQuery.data.status !== 'draft'
	);

	let reportTarget = $state<{ artifactId: string | null; label: string } | null>(null);
	let forkOpen = $state(false);
	let forkInitialAdopt = $state(false);

	function openForkModal(adopt: boolean) {
		forkInitialAdopt = adopt;
		forkOpen = true;
	}

	function openProjectReport(title: string) {
		reportTarget = { artifactId: null, label: title };
	}

	function openArtifactReport(artifact: PublishedArtifact) {
		reportTarget = { artifactId: artifact.id, label: artifactBasename(artifact.path) };
	}
</script>

<section data-testid="project-page">
	{#if projectQuery.isPending}
		<p role="status">{m.loading()}</p>
	{:else if projectQuery.isError || !projectQuery.data}
		<p class="text-error" role="alert" data-testid="project-missing">{m.project_missing()}</p>
	{:else}
		{const project = $derived(projectQuery.data)}
		<div class="flex flex-wrap items-start justify-between gap-3">
			<p class="text-sm font-semibold tracking-wide text-secondary uppercase">
				{#if fieldSlug}
					<a
						class="link link-hover"
						href="{resolve('/pools')}?field={encodeURIComponent(fieldSlug)}"
						data-testid="project-field-pool-link"
					>
						{fieldLine}
					</a>
				{:else}
					{fieldLine}
				{/if}
			</p>
			<div class="flex flex-wrap items-center gap-2">
				{#if project.license}
					<span class="badge badge-outline" data-testid="project-license-badge">
						{licenseLabel(project.license)}
					</span>
				{/if}
				<span class="badge badge-ghost" data-testid="project-language-badge">
					{languageLabel(project.language_code, activeLocale)}
				</span>
				<StatusBadge status={project.status} label={statusLabel(project.status)} />
			</div>
		</div>
		<h1 class="font-display mt-3 text-4xl" data-testid="project-heading">{project.title}</h1>
		{#if project.owner}
			<p class="mt-2 flex flex-wrap items-center gap-2" data-testid="project-owner">
				<span>
					{m.project_owner_heading()}
					<span class="font-semibold">{project.owner.full_name}</span>
					{#if project.owner.affiliation}
						<span class="opacity-75">({project.owner.affiliation})</span>
					{/if}
				</span>
				{#if ownerOrcid}
					<a
						class="link text-sm"
						href={`https://orcid.org/${ownerOrcid}`}
						target="_blank"
						rel="noopener noreferrer"
						data-testid="owner-orcid-link"
					>
						ORCID {ownerOrcid}
					</a>
				{/if}
			</p>
		{/if}

		<ContributorList projectId={project.id} />

		{#if project.forked_from_project_id && parentProjectQuery.data}
			<div
				class="mt-6 rounded-box border border-base-300 bg-base-200 p-4 text-sm"
				data-testid="project-lineage-parent"
			>
				<p>
					{m.project_built_on()}
					<a
						class="link font-semibold"
						href={resolve('/p/[id]', { id: parentProjectQuery.data.id })}
					>
						{parentProjectQuery.data.title}
					</a>
					{#if parentProjectQuery.data.owner_name}
						<span>({parentProjectQuery.data.owner_name})</span>
					{/if}
				</p>
				<p class="mt-1 opacity-75">{m.project_built_on_attribution()}</p>
			</div>
		{/if}

		{#if project.successor_project_id && successorProjectQuery.data}
			<div
				class="mt-6 rounded-box border border-primary/30 bg-base-200 p-4 text-sm"
				data-testid="project-successor-banner"
			>
				<p>
					{m.project_successor_banner()}
					<a
						class="link font-semibold"
						href={resolve('/p/[id]', { id: successorProjectQuery.data.id })}
					>
						{successorProjectQuery.data.title}
					</a>
				</p>
			</div>
		{:else if project.status === 'open_foundation'}
			<div
				class="mt-6 rounded-box border border-secondary/40 bg-base-200 p-4"
				data-testid="open-foundation-callout"
			>
				<h2 class="font-display text-xl">{m.project_open_foundation_heading()}</h2>
				<p class="mt-1 text-sm">{m.project_open_foundation_body()}</p>
				<div class="mt-3 flex flex-wrap gap-2">
					{#if auth.session}
						<button
							class="btn btn-primary btn-sm"
							type="button"
							data-testid="adopt-foundation-btn"
							onclick={() => openForkModal(canAdopt)}
						>
							{canAdopt ? m.project_adopt_button() : m.project_fork_button()}
						</button>
					{:else}
						<a class="btn btn-primary btn-sm" href={resolve('/sign-in')}>{m.nav_sign_in()}</a>
					{/if}
				</div>
			</div>
		{/if}

		<div class="mt-8">
			<PlainSummary
				heading={m.project_plain_heading()}
				body={displayedSummary?.text ?? project.plain_english_summary}
				empty={m.plain_empty()}
				badgeLabel={summaryBadgeLabel}
				disclosure={summaryDisclosure}
				staleNote={summaryStaleNote}
				toggleLabel={summaryToggleLabel}
				ontoggle={displayedSummary?.translation
					? () => (showOriginalSummary = !showOriginalSummary)
					: undefined}
			/>
		</div>

		<section class="mt-8">
			<h2 class="font-display text-2xl">{m.project_abstract_heading()}</h2>
			<p class="mt-2 whitespace-pre-wrap" data-testid="project-abstract-body">
				{project.technical_abstract}
			</p>
		</section>

		<PublishedArtifacts
			projectId={project.id}
			projectHalted={project.status === 'halted'}
			publishingEnabled={publishingStatusQuery.data?.enabled === true}
			{canReport}
			onreport={openArtifactReport}
		/>

		<div class="mt-8 grid gap-8 lg:grid-cols-2">
			<RevisionTimeline projectId={project.id} />
			<HeartbeatPanel projectId={project.id} />
		</div>

		<OsfLinkedFiles projectId={project.id} osfNodeId={project.osf_node_id} />

		<div class="mt-8">
			<ReviewForum projectId={project.id} />
		</div>

		<section class="mt-8" data-testid="project-escrow">
			<h2 class="font-display text-2xl">{m.project_escrow_heading()}</h2>
			{#if escrowQuery.data == null}
				<p class="mt-2">{m.project_escrow_unavailable()}</p>
			{:else}
				<p class="mt-2 text-2xl">{formatUsdNumber(escrowQuery.data)}</p>
			{/if}
		</section>

		<FundingStatus
			tranches={trancheQuery.data ?? []}
			payouts={payoutQuery.data ?? []}
			isLead={isOwner}
		/>
		{#if project.status !== 'draft'}
			<SupporterList projectId={project.id} />
		{/if}
		{#if auth.session}
			<MyGifts projectId={project.id} />
		{/if}
		<DonateForm
			projectId={project.id}
			status={project.status}
			signedIn={auth.session != null}
			onrampReady={fiatQuery.data?.onramp === 'ready'}
			paymasterReady={fiatQuery.data?.paymaster === 'ready'}
		/>

		{#if (derivativesQuery.data ?? []).length > 0}
			<section class="mt-8" data-testid="project-derivatives">
				<h2 class="font-display text-2xl">{m.project_derivatives_heading()}</h2>
				<ul class="mt-3 divide-y rounded-box border border-base-300 bg-base-100">
					{#each derivativesQuery.data ?? [] as child (child.id)}
						<li
							class="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
							data-testid="project-derivative-item"
						>
							<div>
								<a class="link font-semibold" href={resolve('/p/[id]', { id: child.id })}>
									{child.title}
								</a>
								{#if child.owner_name}
									<span class="ml-2 text-sm opacity-75">({child.owner_name})</span>
								{/if}
							</div>
							<StatusBadge status={child.status} label={statusLabel(child.status)} />
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<div class="mt-8 flex flex-wrap gap-3">
			<a
				class="btn btn-outline"
				href={resolve('/p/[id]/review', { id: project.id })}
				data-testid="project-review"
			>
				{m.project_review_link()}
			</a>
			{#if canFork}
				<button
					class="btn btn-outline"
					type="button"
					data-testid="fork-project-btn"
					onclick={() => openForkModal(false)}
				>
					{m.project_fork_button()}
				</button>
			{/if}
			{#if isOwner}
				<a
					class="btn btn-primary"
					href={resolve('/workspace/[id]', { id: project.id })}
					data-testid="project-workspace"
				>
					{m.project_workspace_link()}
				</a>
			{/if}
			{#if canReport}
				<button
					class="btn btn-ghost"
					type="button"
					data-testid="report-project-btn"
					onclick={() => openProjectReport(project.title)}
				>
					{m.report_button()}
				</button>
			{/if}
		</div>

		{#key project.id}
			<ForkModal
				open={forkOpen}
				{project}
				initialAdopt={forkInitialAdopt}
				onclose={() => (forkOpen = false)}
			/>
		{/key}

		<ReportModal
			open={reportTarget != null}
			projectId={project.id}
			artifactId={reportTarget?.artifactId ?? null}
			targetLabel={reportTarget?.label ?? project.title}
			onclose={() => (reportTarget = null)}
		/>
	{/if}
</section>
