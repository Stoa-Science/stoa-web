// apps/web/src/lib/diff.ts
import type { ArtifactKind, PublishedArtifact } from '@stoa/types';
import type { LabeledRevision } from '#lib/revisions.ts';

export const MAX_DIFF_BYTES = 262_144;
export const MAX_DIFF_LINES = 2_000;
export const MAX_EDIT_DISTANCE = 1_500;
export const DEFAULT_CONTEXT_LINES = 3;

const TEXT_EXTENSIONS = new Set([
	'.md',
	'.markdown',
	'.txt',
	'.csv',
	'.tsv',
	'.json',
	'.rmd',
	'.qmd',
	'.tex',
	'.bib',
	'.yml',
	'.yaml',
	'.r',
	'.py',
	'.toml',
	'.ini',
	'.cfg'
]);

export type ManifestChangeStatus = 'added' | 'removed' | 'changed' | 'unchanged';

export type InlineDiffEligibility =
	'eligible' | 'unavailable' | 'binary_kind' | 'too_large' | 'unchanged';

export interface ManifestDiffEntry {
	path: string;
	status: ManifestChangeStatus;
	kind: ArtifactKind;
	before: PublishedArtifact | null;
	after: PublishedArtifact | null;
	sizeDelta: number;
	available: boolean;
	inlineDiffEligibility: InlineDiffEligibility;
}

export interface ManifestDiffSummary {
	added: number;
	removed: number;
	changed: number;
	unchanged: number;
	fromCount: number;
	toCount: number;
}

export interface ManifestDiffResult {
	entries: ManifestDiffEntry[];
	summary: ManifestDiffSummary;
}

export interface DiffLine {
	kind: 'context' | 'add' | 'remove';
	text: string;
	oldLine: number | null;
	newLine: number | null;
}

export interface DiffHunk {
	oldStart: number;
	oldCount: number;
	newStart: number;
	newCount: number;
	lines: DiffLine[];
}

export type LineDiffResult =
	| {
			status: 'ready';
			identical: boolean;
			additions: number;
			deletions: number;
			hunks: DiffHunk[];
	  }
	| { status: 'too_large' }
	| { status: 'too_complex' };

export type DecodedTextResult =
	{ ok: true; text: string } | { ok: false; reason: 'too_large' | 'binary' };

/** Check whether an artifact is currently live and eligible for content download. */
export function isArtifactAvailable(artifact: PublishedArtifact): boolean {
	return artifact.takedown_state !== 'taken_down' && artifact.takedown_state !== 'under_review';
}

/** Determine whether a file path or artifact kind is a plain-text format suitable for inline diffing. */
export function isDiffableTextPath(path: string, kind: ArtifactKind): boolean {
	if (kind === 'manuscript') return true;
	const clean = path.trim().toLowerCase();
	const dot = clean.lastIndexOf('.');
	if (dot <= clean.lastIndexOf('/')) return false;
	return TEXT_EXTENSIONS.has(clean.slice(dot));
}

/** Detect NUL bytes or excessive non-whitespace C0 control characters that indicate binary data. */
export function hasBinaryContent(text: string): boolean {
	if (text.length === 0) return false;
	let suspicious = 0;
	const limit = Math.min(text.length, 65_536);
	for (let index = 0; index < limit; index += 1) {
		const code = text.charCodeAt(index);
		if (code === 0) return true;
		if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
			suspicious += 1;
		}
	}
	return suspicious / limit > 0.05;
}

/** Validate byte size and decode strict UTF-8 text while rejecting binary payloads. */
export function decodeUtf8Text(bytes: Uint8Array, maxBytes = MAX_DIFF_BYTES): DecodedTextResult {
	if (bytes.byteLength > maxBytes) return { ok: false, reason: 'too_large' };
	for (let index = 0; index < bytes.byteLength; index += 1) {
		if (bytes[index] === 0) return { ok: false, reason: 'binary' };
	}
	let text: string;
	try {
		text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return { ok: false, reason: 'binary' };
	}
	if (hasBinaryContent(text)) return { ok: false, reason: 'binary' };
	return { ok: true, text };
}

function normalizePathKey(raw: string): string {
	return raw.replaceAll('\\', '/').trim().replace(/^\/+/, '').replace(/\/+$/, '');
}

function indexRevisionArtifacts(
	artifacts: PublishedArtifact[],
	commitHash: string
): Map<string, PublishedArtifact> {
	const map = new Map<string, PublishedArtifact>();
	for (const artifact of artifacts) {
		if (artifact.commit_hash !== commitHash) continue;
		const key = normalizePathKey(artifact.path);
		const existing = map.get(key);
		if (!existing || artifact.created_at.localeCompare(existing.created_at) > 0) {
			map.set(key, artifact);
		}
	}
	return map;
}

function eligibilityForEntry(
	path: string,
	kind: ArtifactKind,
	status: ManifestChangeStatus,
	before: PublishedArtifact | null,
	after: PublishedArtifact | null,
	available: boolean
): InlineDiffEligibility {
	if (!available) return 'unavailable';
	if (status === 'unchanged') return 'unchanged';
	if (!isDiffableTextPath(path, kind)) return 'binary_kind';
	if ((before?.size_bytes ?? 0) > MAX_DIFF_BYTES || (after?.size_bytes ?? 0) > MAX_DIFF_BYTES) {
		return 'too_large';
	}
	return 'eligible';
}

const STATUS_ORDER: Record<ManifestChangeStatus, number> = {
	changed: 0,
	added: 1,
	removed: 2,
	unchanged: 3
};

/** Compare published artifact manifests between two revisions by path and SHA-256 oid. */
export function diffRevisionManifests(
	artifacts: PublishedArtifact[],
	fromCommitHash: string,
	toCommitHash: string
): ManifestDiffResult {
	const fromMap = indexRevisionArtifacts(artifacts, fromCommitHash);
	const toMap = indexRevisionArtifacts(artifacts, toCommitHash);
	const allPaths = new Set<string>([...fromMap.keys(), ...toMap.keys()]);

	const entries: ManifestDiffEntry[] = [];
	let added = 0;
	let removed = 0;
	let changed = 0;
	let unchanged = 0;

	for (const path of allPaths) {
		const before = fromMap.get(path) ?? null;
		const after = toMap.get(path) ?? null;
		let status: ManifestChangeStatus;
		if (!before && after) {
			status = 'added';
			added += 1;
		} else if (before && !after) {
			status = 'removed';
			removed += 1;
		} else if (before && after && before.oid === after.oid) {
			status = 'unchanged';
			unchanged += 1;
		} else {
			status = 'changed';
			changed += 1;
		}

		const kind = after?.kind ?? before?.kind ?? 'dataset';
		const available =
			(!before || isArtifactAvailable(before)) && (!after || isArtifactAvailable(after));
		entries.push({
			path,
			status,
			kind,
			before,
			after,
			sizeDelta: (after?.size_bytes ?? 0) - (before?.size_bytes ?? 0),
			available,
			inlineDiffEligibility: eligibilityForEntry(path, kind, status, before, after, available)
		});
	}

	entries.sort((left, right) => {
		const byStatus = STATUS_ORDER[left.status] - STATUS_ORDER[right.status];
		if (byStatus !== 0) return byStatus;
		return left.path.localeCompare(right.path);
	});

	return {
		entries,
		summary: {
			added,
			removed,
			changed,
			unchanged,
			fromCount: fromMap.size,
			toCount: toMap.size
		}
	};
}

/** Pick a helpful default pair of revisions, preferring the two latest revisions with published files. */
export function pickDefaultRevisionPair(
	revisions: LabeledRevision[],
	artifacts: PublishedArtifact[]
): { fromHash: string; toHash: string } | null {
	if (revisions.length < 2) return null;
	const commitsWithFiles = new Set(artifacts.map((artifact) => artifact.commit_hash));
	const withFiles = revisions.filter((revision) => commitsWithFiles.has(revision.commit_hash));
	if (withFiles.length >= 2) {
		return {
			fromHash: withFiles[withFiles.length - 2].commit_hash,
			toHash: withFiles[withFiles.length - 1].commit_hash
		};
	}
	return {
		fromHash: revisions[revisions.length - 2].commit_hash,
		toHash: revisions[revisions.length - 1].commit_hash
	};
}

function splitNormalizedLines(raw: string): string[] {
	if (raw.length === 0) return [];
	const normalized = raw.replace(/\r\n?/g, '\n');
	const lines = normalized.split('\n');
	if (lines.length > 0 && lines[lines.length - 1] === '') {
		lines.pop();
	}
	return lines;
}

type RawOp = { kind: 'context' | 'add' | 'remove'; text: string };

function runMyers(before: string[], after: string[], maxEditDistance: number): RawOp[] | null {
	const n = before.length;
	const m = after.length;
	if (n === 0) return after.map((text) => ({ kind: 'add', text }));
	if (m === 0) return before.map((text) => ({ kind: 'remove', text }));

	const maxD = Math.min(n + m, maxEditDistance);
	const offset = maxD + 1;
	const v = new Int32Array(2 * maxD + 3);
	const trace: Int32Array[] = [];

	let foundD = -1;
	for (let d = 0; d <= maxD; d += 1) {
		trace.push(v.slice());
		for (let k = -d; k <= d; k += 2) {
			let x: number;
			if (k === -d || (k !== d && v[k - 1 + offset] < v[k + 1 + offset])) {
				x = v[k + 1 + offset];
			} else {
				x = v[k - 1 + offset] + 1;
			}
			let y = x - k;
			while (x < n && y < m && before[x] === after[y]) {
				x += 1;
				y += 1;
			}
			v[k + offset] = x;
			if (x >= n && y >= m) {
				foundD = d;
				break;
			}
		}
		if (foundD >= 0) break;
	}

	if (foundD < 0) return null;

	const reversed: RawOp[] = [];
	let x = n;
	let y = m;
	for (let d = foundD; d >= 0; d -= 1) {
		const prevV = trace[d];
		const k = x - y;
		let prevK: number;
		if (k === -d || (k !== d && prevV[k - 1 + offset] < prevV[k + 1 + offset])) {
			prevK = k + 1;
		} else {
			prevK = k - 1;
		}
		const prevX = prevV[prevK + offset];
		const prevY = prevX - prevK;

		while (x > prevX && y > prevY) {
			x -= 1;
			y -= 1;
			reversed.push({ kind: 'context', text: before[x] });
		}
		if (d > 0) {
			if (x === prevX) {
				y -= 1;
				reversed.push({ kind: 'add', text: after[y] });
			} else {
				x -= 1;
				reversed.push({ kind: 'remove', text: before[x] });
			}
		}
	}

	reversed.reverse();
	return reversed;
}

function buildHunks(lines: DiffLine[], contextLines: number): DiffHunk[] {
	const changedIndices: number[] = [];
	for (let index = 0; index < lines.length; index += 1) {
		if (lines[index].kind !== 'context') changedIndices.push(index);
	}
	if (changedIndices.length === 0) return [];

	const ranges: { start: number; end: number }[] = [];
	for (const index of changedIndices) {
		const start = Math.max(0, index - contextLines);
		const end = Math.min(lines.length - 1, index + contextLines);
		const previous = ranges[ranges.length - 1];
		if (previous && start <= previous.end + 1) {
			previous.end = Math.max(previous.end, end);
		} else {
			ranges.push({ start, end });
		}
	}

	return ranges.map(({ start, end }) => {
		const slice = lines.slice(start, end + 1);
		let oldStart = 0;
		let oldCount = 0;
		let newStart = 0;
		let newCount = 0;
		for (const line of slice) {
			if (line.oldLine !== null) {
				if (oldStart === 0) oldStart = line.oldLine;
				oldCount += 1;
			}
			if (line.newLine !== null) {
				if (newStart === 0) newStart = line.newLine;
				newCount += 1;
			}
		}
		return { oldStart, oldCount, newStart, newCount, lines: slice };
	});
}

/**
 * Compute a bounded line-by-line unified diff between two plain-text strings.
 * Strips shared prefixes and suffixes first and caps line count and edit distance
 * so browser rendering remains responsive on large inputs.
 */
export function computeLineDiff(
	beforeText: string,
	afterText: string,
	options: {
		maxLines?: number;
		maxEditDistance?: number;
		contextLines?: number;
	} = {}
): LineDiffResult {
	const maxLines = options.maxLines ?? MAX_DIFF_LINES;
	const maxEditDistance = options.maxEditDistance ?? MAX_EDIT_DISTANCE;
	const contextLines = options.contextLines ?? DEFAULT_CONTEXT_LINES;

	const before = splitNormalizedLines(beforeText);
	const after = splitNormalizedLines(afterText);
	if (before.length > maxLines || after.length > maxLines) {
		return { status: 'too_large' };
	}

	let prefix = 0;
	while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) {
		prefix += 1;
	}

	let suffix = 0;
	while (
		suffix < before.length - prefix &&
		suffix < after.length - prefix &&
		before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
	) {
		suffix += 1;
	}

	const middleBefore = before.slice(prefix, before.length - suffix);
	const middleAfter = after.slice(prefix, after.length - suffix);

	if (middleBefore.length === 0 && middleAfter.length === 0) {
		return { status: 'ready', identical: true, additions: 0, deletions: 0, hunks: [] };
	}

	const middleOps = runMyers(middleBefore, middleAfter, maxEditDistance);
	if (!middleOps) return { status: 'too_complex' };

	const numbered: DiffLine[] = [];
	let oldLine = 1;
	let newLine = 1;
	let additions = 0;
	let deletions = 0;

	for (let index = 0; index < prefix; index += 1) {
		numbered.push({ kind: 'context', text: before[index], oldLine, newLine });
		oldLine += 1;
		newLine += 1;
	}

	for (const op of middleOps) {
		if (op.kind === 'context') {
			numbered.push({ kind: 'context', text: op.text, oldLine, newLine });
			oldLine += 1;
			newLine += 1;
		} else if (op.kind === 'remove') {
			numbered.push({ kind: 'remove', text: op.text, oldLine, newLine: null });
			oldLine += 1;
			deletions += 1;
		} else {
			numbered.push({ kind: 'add', text: op.text, oldLine: null, newLine });
			newLine += 1;
			additions += 1;
		}
	}

	for (let index = before.length - suffix; index < before.length; index += 1) {
		numbered.push({ kind: 'context', text: before[index], oldLine, newLine });
		oldLine += 1;
		newLine += 1;
	}

	return {
		status: 'ready',
		identical: false,
		additions,
		deletions,
		hunks: buildHunks(numbered, contextLines)
	};
}
