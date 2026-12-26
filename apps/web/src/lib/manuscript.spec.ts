// apps/web/src/lib/manuscript.spec.ts
import { describe, expect, it } from 'vitest';
import { withoutEscrow } from '@stoa/types';
import { renderManuscript } from '#lib/manuscript.ts';

describe('renderManuscript', () => {
	it('keeps markup as text and marks emphasis separately', () => {
		const blocks = renderManuscript('# Title\n\n<script>alert(1)</script>\n\n**bold**');
		expect(blocks[0]).toEqual({
			type: 'heading',
			level: 1,
			inlines: [{ kind: 'text', text: 'Title' }]
		});
		expect(blocks[1]).toEqual({
			type: 'paragraph',
			inlines: [{ kind: 'text', text: '<script>alert(1)</script>' }]
		});
		expect(blocks[2]).toEqual({
			type: 'paragraph',
			inlines: [{ kind: 'strong', text: 'bold' }]
		});
	});

	it('shows fenced code as text', () => {
		const blocks = renderManuscript('```python\nprint(1)\n```');
		expect(blocks).toEqual([{ type: 'code', text: 'print(1)' }]);
	});
});

describe('withoutEscrow', () => {
	it('removes live funding fields before a cache write', () => {
		const safe = withoutEscrow({
			id: 'p1',
			title: 'Study',
			escrow_balance_usdc: 12,
			escrow_contract_address: '0xabc'
		});
		expect(safe).toEqual({ id: 'p1', title: 'Study' });
	});
});
