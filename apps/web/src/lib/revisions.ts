// apps/web/src/lib/revisions.ts
import type { ProjectRevision, ReviewThread } from '@stoa/types';

export interface LabeledRevision extends ProjectRevision {
	label: string;
}

export interface GroupedReviewThreads {
	roots: ReviewThread[];
	repliesByParent: Record<string, ReviewThread[]>;
}

/** Friendly revision names. The stored hash stays out of the label. */
export function labelRevisions(revisions: ProjectRevision[]): LabeledRevision[] {
	const ordered = [...revisions].sort((left, right) => {
		const byTime = left.created_at.localeCompare(right.created_at);
		if (byTime !== 0) return byTime;
		return left.id.localeCompare(right.id);
	});
	return ordered.map((revision, index) => {
		const label = `Revision ${index + 1}: ${revision.summary}`;
		return { ...revision, label };
	});
}

export function revisionLabelsByHash(revisions: LabeledRevision[]): Record<string, string> {
	const labels: Record<string, string> = Object.create(null) as Record<string, string>;
	for (const revision of revisions) {
		labels[revision.commit_hash] = revision.label;
	}
	return labels;
}

export function groupReviewThreads(threads: ReviewThread[]): GroupedReviewThreads {
	const roots: ReviewThread[] = [];
	const repliesByParent: Record<string, ReviewThread[]> = Object.create(null) as Record<
		string,
		ReviewThread[]
	>;
	for (const thread of threads) {
		if (thread.parent_id == null) {
			roots.push(thread);
			continue;
		}
		const bucket = repliesByParent[thread.parent_id];
		if (bucket) bucket.push(thread);
		else repliesByParent[thread.parent_id] = [thread];
	}
	return { roots, repliesByParent };
}

export function labelForHash(revisions: LabeledRevision[], hash: string | null): string {
	if (!hash) return 'A revision';
	return revisions.find((revision) => revision.commit_hash === hash)?.label ?? 'A revision';
}
