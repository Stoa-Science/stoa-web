// apps/web/src/lib/cache.ts
import { get, set } from 'idb-keyval';
import { withoutEscrow, type ListedProject } from '@stoa/types';

const exploreCacheName = 'stoa.explore.v4';

function isListedProject(value: unknown): value is ListedProject {
	if (!value || typeof value !== 'object') return false;
	const row = value as Partial<ListedProject>;
	return (
		typeof row.id === 'string' &&
		typeof row.title === 'string' &&
		typeof row.field_id === 'string' &&
		typeof row.field_slug === 'string' &&
		typeof row.language_code === 'string' &&
		typeof row.created_at === 'string'
	);
}

/** Read the last public project list. Escrow fields are not part of this record. */
export async function readExploreCache(): Promise<ListedProject[] | null> {
	const stored = await get(exploreCacheName);
	if (!Array.isArray(stored)) return null;
	const projects = stored.filter(isListedProject);
	if (projects.length !== stored.length) return null;
	return projects;
}

/** Persist the public list after stripping any escrow fields a caller may have attached. */
export async function writeExploreCache(projects: ListedProject[]): Promise<void> {
	const safe = projects.map((project) => withoutEscrow(project));
	await set(exploreCacheName, safe);
}

const manuscriptKey = (projectId: string) => `stoa.manuscript.${projectId}`;

export async function readManuscript(projectId: string): Promise<string> {
	const value = await get(manuscriptKey(projectId));
	return typeof value === 'string' ? value : '';
}

export async function writeManuscript(projectId: string, source: string): Promise<void> {
	await set(manuscriptKey(projectId), source);
}
