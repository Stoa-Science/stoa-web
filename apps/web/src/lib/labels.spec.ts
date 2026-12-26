// apps/web/src/lib/labels.spec.ts
import { describe, expect, it } from 'vitest';
import type {
	ArtifactKind,
	ContributorRole,
	ContributorStatus,
	HeartbeatSource,
	HeartbeatState,
	ModerationActionKind,
	PayoutStatus,
	ProjectLicense,
	ProjectStatus,
	ReportCategory,
	ReportStatus,
	ReviewCategory,
	TrancheStatus
} from '@stoa/types';
import {
	artifactKindLabel,
	categoryLabel,
	contributorRoleLabel,
	contributorStatusLabel,
	heartbeatSourceLabel,
	heartbeatStateLabel,
	licenseLabel,
	moderationActionLabel,
	payoutLabel,
	reportCategoryLabel,
	reportStatusLabel,
	statusLabel,
	trancheLabel
} from '#lib/labels.ts';

function expectNonEmptyDistinct<T extends string>(
	values: readonly T[],
	fn: (value: T) => string,
	allowDuplicates = false
): void {
	const labels = values.map((value) => {
		const label = fn(value);
		expect(label.trim().length, value).toBeGreaterThan(0);
		return label;
	});
	if (!allowDuplicates) {
		expect(new Set(labels).size).toBe(values.length);
	}
}

describe('labels', () => {
	it('returns non-empty localized labels for every enum variant', () => {
		const projectStatuses: ProjectStatus[] = [
			'draft',
			'active',
			'paused',
			'open_foundation',
			'halted',
			'completed'
		];
		expectNonEmptyDistinct(projectStatuses, statusLabel);

		const trancheStatuses: TrancheStatus[] = ['locked', 'unlocked', 'paid', 'cascaded'];
		expectNonEmptyDistinct(trancheStatuses, trancheLabel);

		const payoutStatuses: PayoutStatus[] = ['pending', 'processing', 'paid', 'failed'];
		expectNonEmptyDistinct(payoutStatuses, payoutLabel);

		const reviewCategories: ReviewCategory[] = [
			'peer_review',
			'reproducibility_check',
			'fraud_flag',
			'question'
		];
		expectNonEmptyDistinct(reviewCategories, categoryLabel);

		const heartbeatSources: HeartbeatSource[] = ['email', 'osf'];
		expectNonEmptyDistinct(heartbeatSources, heartbeatSourceLabel);

		const heartbeatStates: HeartbeatState[] = [
			'pending',
			'confirmed_active',
			'confirmed_paused',
			'recorded',
			'superseded'
		];
		expectNonEmptyDistinct(heartbeatStates, heartbeatStateLabel, true);
		expect(heartbeatStateLabel('superseded')).toBe(heartbeatStateLabel('recorded'));

		const licenses: ProjectLicense[] = ['cc-by-4.0', 'cc0-1.0'];
		expectNonEmptyDistinct(licenses, licenseLabel);

		const artifactKinds: ArtifactKind[] = ['manuscript', 'dataset', 'supplement'];
		expectNonEmptyDistinct(artifactKinds, artifactKindLabel);

		const reportCategories: ReportCategory[] = [
			'copyright',
			'privacy',
			'safety',
			'spam',
			'misconduct',
			'other'
		];
		expectNonEmptyDistinct(reportCategories, reportCategoryLabel);

		const reportStatuses: ReportStatus[] = ['open', 'reviewing', 'resolved', 'dismissed'];
		expectNonEmptyDistinct(reportStatuses, reportStatusLabel);

		const moderationActions: ModerationActionKind[] = [
			'takedown',
			'restore',
			'halt_project',
			'unhalt_project',
			'dismiss_report'
		];
		expectNonEmptyDistinct(moderationActions, moderationActionLabel);

		const contributorRoles: ContributorRole[] = ['co_author', 'contributor'];
		expectNonEmptyDistinct(contributorRoles, contributorRoleLabel);

		const contributorStatuses: ContributorStatus[] = ['invited', 'accepted', 'declined'];
		expectNonEmptyDistinct(contributorStatuses, contributorStatusLabel);
	});
});
