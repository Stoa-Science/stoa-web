// apps/web/src/lib/taxonomy.spec.ts
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { taxonomyLabel, taxonomyMessageKey, taxonomyOption } from '#lib/taxonomy.ts';
import { taxonomySlugs } from '#lib/taxonomy/slugs.ts';

const messages = en as Record<string, string>;

describe('taxonomy labels', () => {
	it('stores the node id and shows the translated label', () => {
		const option = taxonomyOption({
			id: '11111111-1111-4111-8111-111111111111',
			slug: 'medicine'
		});
		expect(option.value).toBe('11111111-1111-4111-8111-111111111111');
		expect(option.label).toBe('Medicine');
		expect(option.value).not.toBe(option.label);
		expect(taxonomyLabel('not-a-real-field')).toBe('');
	});

	it('has an English label for every seeded slug', () => {
		const digest = createHash('md5').update(taxonomySlugs.join('\n')).digest('hex');
		expect(digest).toBe('bfa8423d850528a06e2ca680c9f9d804');
		for (const slug of taxonomySlugs) {
			const key = taxonomyMessageKey(slug);
			expect(messages[key], key).toEqual(expect.any(String));
			expect(messages[key].length).toBeGreaterThan(0);
			expect(messages[key]).not.toBe(slug);
			expect(taxonomyLabel(slug)).toBe(messages[key]);
		}
	});
});
