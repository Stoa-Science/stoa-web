// apps/web/src/lib/labels.ts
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
import * as m from '#lib/paraglide/messages.js';

/** Map a status enum to the current locale. The badge never relies on color alone. */
export function statusLabel(status: ProjectStatus): string {
	switch (status) {
		case 'draft':
			return m.status_draft();
		case 'active':
			return m.status_active();
		case 'paused':
			return m.status_paused();
		case 'open_foundation':
			return m.status_open_foundation();
		case 'halted':
			return m.status_halted();
		case 'completed':
			return m.status_completed();
	}
}

export function trancheLabel(status: TrancheStatus): string {
	switch (status) {
		case 'locked':
			return m.tranche_locked();
		case 'unlocked':
			return m.tranche_unlocked();
		case 'paid':
			return m.tranche_paid();
		case 'cascaded':
			return m.tranche_cascaded();
	}
}

export function payoutLabel(status: PayoutStatus): string {
	switch (status) {
		case 'pending':
			return m.payout_pending();
		case 'processing':
			return m.payout_processing();
		case 'paid':
			return m.payout_paid();
		case 'failed':
			return m.payout_failed();
	}
}

export function categoryLabel(category: ReviewCategory): string {
	switch (category) {
		case 'peer_review':
			return m.category_peer_review();
		case 'reproducibility_check':
			return m.category_reproducibility_check();
		case 'fraud_flag':
			return m.category_fraud_flag();
		case 'question':
			return m.category_question();
	}
}

export function heartbeatSourceLabel(source: HeartbeatSource): string {
	switch (source) {
		case 'email':
			return m.heartbeat_source_email();
		case 'osf':
			return m.heartbeat_source_osf();
	}
}

export function heartbeatStateLabel(state: HeartbeatState): string {
	switch (state) {
		case 'pending':
			return m.heartbeat_state_pending();
		case 'confirmed_active':
			return m.heartbeat_state_confirmed_active();
		case 'confirmed_paused':
			return m.heartbeat_state_confirmed_paused();
		case 'recorded':
			return m.heartbeat_state_recorded();
		case 'superseded':
			return m.heartbeat_state_recorded();
	}
}

export function licenseLabel(license: ProjectLicense): string {
	switch (license) {
		case 'cc-by-4.0':
			return m.license_cc_by_4();
		case 'cc0-1.0':
			return m.license_cc0_1();
	}
}

export function artifactKindLabel(kind: ArtifactKind): string {
	switch (kind) {
		case 'manuscript':
			return m.artifact_kind_manuscript();
		case 'dataset':
			return m.artifact_kind_dataset();
		case 'supplement':
			return m.artifact_kind_supplement();
	}
}

export function reportCategoryLabel(category: ReportCategory): string {
	switch (category) {
		case 'copyright':
			return m.report_category_copyright();
		case 'privacy':
			return m.report_category_privacy();
		case 'safety':
			return m.report_category_safety();
		case 'spam':
			return m.report_category_spam();
		case 'misconduct':
			return m.report_category_misconduct();
		case 'other':
			return m.report_category_other();
	}
}

export function reportStatusLabel(status: ReportStatus): string {
	switch (status) {
		case 'open':
			return m.report_status_open();
		case 'reviewing':
			return m.report_status_reviewing();
		case 'resolved':
			return m.report_status_resolved();
		case 'dismissed':
			return m.report_status_dismissed();
	}
}

export function moderationActionLabel(kind: ModerationActionKind): string {
	switch (kind) {
		case 'takedown':
			return m.moderation_action_takedown();
		case 'restore':
			return m.moderation_action_restore();
		case 'halt_project':
			return m.moderation_action_halt_project();
		case 'unhalt_project':
			return m.moderation_action_unhalt_project();
		case 'dismiss_report':
			return m.moderation_action_dismiss_report();
	}
}

export function contributorRoleLabel(role: ContributorRole): string {
	switch (role) {
		case 'co_author':
			return m.contributor_role_co_author();
		case 'contributor':
			return m.contributor_role_contributor();
	}
}

export function contributorStatusLabel(status: ContributorStatus): string {
	switch (status) {
		case 'invited':
			return m.contributor_status_invited();
		case 'accepted':
			return m.contributor_status_accepted();
		case 'declined':
			return m.contributor_status_declined();
	}
}
