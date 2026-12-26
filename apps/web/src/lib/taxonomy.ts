// apps/web/src/lib/taxonomy.ts
import type { TaxonomyLevel, TaxonomyNode } from '@stoa/types';
import * as messages from '#lib/paraglide/messages.js';

const catalog = messages as Record<string, unknown>;

export function taxonomyMessageKey(slug: string): string {
	return `tax_${slug.replaceAll('-', '_')}`;
}

/** English (and later other locales) label for a slug. Unknown slugs stay blank. */
export function taxonomyLabel(slug: string): string {
	const message = catalog[taxonomyMessageKey(slug)];
	if (typeof message !== 'function') return '';
	const label = message();
	return typeof label === 'string' ? label : '';
}

/** The stored value is the node id. The visible text is the translated label. */
export function taxonomyOption(node: Pick<TaxonomyNode, 'id' | 'slug'>): {
	value: string;
	label: string;
} {
	return { value: node.id, label: taxonomyLabel(node.slug) };
}

function byLabel(left: TaxonomyNode, right: TaxonomyNode): number {
	return taxonomyLabel(left.slug).localeCompare(taxonomyLabel(right.slug), 'en');
}

export function fieldsOf(nodes: readonly TaxonomyNode[]): TaxonomyNode[] {
	return nodes.filter((node) => node.level === 'field').sort(byLabel);
}

export function subfieldsOf(nodes: readonly TaxonomyNode[], fieldId: string): TaxonomyNode[] {
	return nodes
		.filter((node) => node.level === 'subfield' && node.parent_id === fieldId)
		.sort(byLabel);
}

export function fieldRequiresSubfield(nodes: readonly TaxonomyNode[], fieldId: string): boolean {
	return subfieldsOf(nodes, fieldId).length > 0;
}

export function nodeById(
	nodes: readonly TaxonomyNode[] | undefined,
	id: string | null
): TaxonomyNode | null {
	if (!id || !nodes) return null;
	return nodes.find((node) => node.id === id) ?? null;
}

export function nodeBySlug(
	nodes: readonly TaxonomyNode[] | undefined,
	slug: string,
	level: TaxonomyLevel
): TaxonomyNode | null {
	if (!slug || !nodes) return null;
	return nodes.find((node) => node.level === level && node.slug === slug) ?? null;
}

export function taxonomyLine(fieldSlug: string | null, subfieldSlug: string | null): string {
	if (!fieldSlug) return '';
	const field = taxonomyLabel(fieldSlug);
	if (!subfieldSlug) return field;
	const subfield = taxonomyLabel(subfieldSlug);
	if (!field) return subfield;
	if (!subfield) return field;
	return `${field} / ${subfield}`;
}

export function isTaxonomyLevel(value: string): value is TaxonomyLevel {
	switch (value) {
		case 'field':
		case 'subfield':
		case 'topic':
			return true;
		default:
			return false;
	}
}
