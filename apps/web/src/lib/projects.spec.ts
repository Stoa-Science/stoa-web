// apps/web/src/lib/projects.spec.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SEARCH_PAGE_SIZE } from '#lib/search.ts';

const fromMock = vi.fn();
const rpcMock = vi.fn();
const getSessionMock = vi.fn();
const invokeMock = vi.fn();

vi.mock('#lib/supabase.ts', () => ({
	supabase: {
		from: (...args: unknown[]) => fromMock(...args),
		rpc: (...args: unknown[]) => rpcMock(...args),
		auth: {
			getSession: (...args: unknown[]) => getSessionMock(...args)
		},
		functions: {
			invoke: (...args: unknown[]) => invokeMock(...args)
		}
	}
}));

import {
	OsfNodeAlreadyLinkedError,
	confirmActivity,
	countOsfFiles,
	createDraft,
	getEscrowBalance,
	getProject,
	linkOsfFiles,
	listMyProjects,
	listOwnGifts,
	listPayouts,
	listPublicDonors,
	listReviews,
	listTaxonomy,
	listTranches,
	postReply,
	postReview,
	searchListedProjects,
	sendActivityCheck,
	setGiftShowName,
	unlinkOsfProject,
	updateProfile,
	updateProject
} from '#lib/projects.ts';

function chain(result: unknown) {
	const builder: Record<string, unknown> = {};
	const methods = ['select', 'insert', 'update', 'delete', 'eq', 'in', 'order', 'limit'];
	for (const method of methods) {
		builder[method] = vi.fn(() => builder);
	}
	builder.single = vi.fn(async () => result);
	builder.maybeSingle = vi.fn(async () => result);
	builder.then = (
		onFulfilled?: (value: unknown) => unknown,
		onRejected?: (reason: unknown) => unknown
	) => Promise.resolve(result).then(onFulfilled, onRejected);
	return builder;
}

function listedRow(id: string, overrides: Record<string, unknown> = {}) {
	return {
		id,
		owner_id: 'owner-1',
		title: `Study ${id}`,
		plain_english_summary: 'Plain summary',
		technical_abstract: 'Technical abstract',
		field_id: 'field-1',
		subfield_id: 'sub-1',
		status: 'active',
		license: 'cc-by-4.0',
		language_code: 'es',
		published_at: '2026-06-01T00:00:00Z',
		repo_slug: `study-${id}`,
		successor_project_id: null,
		forked_from_project_id: null,
		forked_from_commit_hash: null,
		osf_node_id: null,
		last_verified_at: '2026-06-02T00:00:00Z',
		created_at: '2026-06-01T00:00:00Z',
		field_slug: 'biology',
		subfield_slug: 'ecology',
		hit_rank: '0.75',
		owner_name: 'Ada Lovelace',
		owner_affiliation: 'Open Lab',
		...overrides
	};
}

beforeEach(() => {
	fromMock.mockReset();
	rpcMock.mockReset();
	getSessionMock.mockReset();
	invokeMock.mockReset();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('listTaxonomy and searchListedProjects', () => {
	it('parses valid taxonomy nodes, coerces sort_order, and skips malformed rows', async () => {
		fromMock.mockReturnValue(
			chain({
				data: [
					{
						id: 'f1',
						slug: 'biology',
						parent_id: null,
						level: 'field',
						scheme: 'openalex',
						external_id: 'F1',
						sort_order: '10'
					},
					{
						id: 'bad-level',
						slug: 'unknown',
						parent_id: null,
						level: 'invalid',
						scheme: 'openalex',
						external_id: 'F2',
						sort_order: 20
					},
					null
				],
				error: null
			})
		);

		const nodes = await listTaxonomy('taxonomy-failed');
		expect(nodes).toEqual([
			{
				id: 'f1',
				slug: 'biology',
				parent_id: null,
				level: 'field',
				scheme: 'openalex',
				external_id: 'F1',
				sort_order: 10
			}
		]);
	});

	it('throws fallback message when taxonomy query fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		fromMock.mockReturnValue(chain({ data: null, error: { message: 'db down' } }));
		await expect(listTaxonomy('taxonomy-failed')).rejects.toThrow('taxonomy-failed');
	});

	it('paginates search results with SEARCH_PAGE_SIZE + 1 and normalizes fields safely', async () => {
		const rows = Array.from({ length: SEARCH_PAGE_SIZE + 1 }, (_, i) =>
			listedRow(`p-${i}`, {
				license: i === 0 ? 'unknown' : 'cc-by-4.0',
				language_code: i === 0 ? 'INVALID' : 'fr',
				owner_name: i === 0 ? '' : 'Ada'
			})
		);
		rows.push({ id: 'malformed', status: 'bogus' } as unknown as ReturnType<typeof listedRow>);
		rpcMock.mockResolvedValue({ data: rows, error: null });

		const page = await searchListedProjects(
			{
				query: 'coral',
				fieldSlug: 'biology',
				subfieldSlug: '',
				status: 'active',
				cursor: null
			},
			'search-failed'
		);

		expect(rpcMock).toHaveBeenCalledWith(
			'search_projects',
			expect.objectContaining({
				page_size: SEARCH_PAGE_SIZE + 1,
				search_text: 'coral',
				filter_field_slug: 'biology',
				status_filter: 'active'
			})
		);
		expect(page.projects).toHaveLength(SEARCH_PAGE_SIZE);
		expect(page.projects[0]?.license).toBeNull();
		expect(page.projects[0]?.language_code).toBe('en');
		expect(page.projects[0]?.owner).toBeNull();
		expect(page.projects[0]?.hit_rank).toBe(0.75);
		expect(page.projects[1]?.language_code).toBe('fr');
		expect(page.nextCursor).not.toBeNull();
	});
});

describe('project reads and mutations', () => {
	it('short-circuits listMyProjects when ownerId is empty', async () => {
		expect(await listMyProjects('', 'failed')).toEqual([]);
		expect(fromMock).not.toHaveBeenCalled();
	});

	it('loads a single project with normalized owner and throws fallback when missing', async () => {
		fromMock.mockReturnValueOnce(
			chain({
				data: {
					id: 'p1',
					title: 'Study',
					owner: { full_name: 'Ada', affiliation: undefined, orcid_id: '0000-0002-1825-0097' }
				},
				error: null
			})
		);
		const found = await getProject('p1', 'missing');
		expect(found.owner).toEqual({
			full_name: 'Ada',
			affiliation: null,
			orcid_id: '0000-0002-1825-0097'
		});

		fromMock.mockReturnValueOnce(chain({ data: null, error: null }));
		await expect(getProject('p2', 'missing')).rejects.toThrow('missing');
	});

	it('trims draft, update, and profile payloads before persisting', async () => {
		const createBuilder = chain({ data: { id: 'draft-1' }, error: null });
		const updateBuilder = chain({ error: null });
		const profileBuilder = chain({ error: null });
		fromMock
			.mockReturnValueOnce(createBuilder)
			.mockReturnValueOnce(updateBuilder)
			.mockReturnValueOnce(profileBuilder);

		const id = await createDraft(
			{
				title: '  Water study  ',
				plain_english_summary: '  Plain  ',
				technical_abstract: '  Abstract  ',
				field_id: 'f1',
				subfield_id: null,
				license: 'cc-by-4.0',
				language_code: ' ES '
			},
			'create-failed'
		);
		expect(id).toBe('draft-1');
		expect(createBuilder.insert).toHaveBeenCalledWith({
			title: 'Water study',
			plain_english_summary: 'Plain',
			technical_abstract: 'Abstract',
			field_id: 'f1',
			subfield_id: null,
			license: 'cc-by-4.0',
			language_code: 'es'
		});

		await updateProject(
			'draft-1',
			{
				title: ' Updated ',
				plain_english_summary: ' Summary ',
				technical_abstract: ' Tech ',
				field_id: 'f1',
				subfield_id: 's1',
				status: 'active'
			},
			'update-failed'
		);
		expect(updateBuilder.update).toHaveBeenCalledWith({
			title: 'Updated',
			plain_english_summary: 'Summary',
			technical_abstract: 'Tech',
			field_id: 'f1',
			subfield_id: 's1',
			status: 'active'
		});

		await updateProfile(
			'u1',
			{ full_name: '  Ada  ', affiliation: '   ', bio: '  Mathematician  ' },
			'profile-failed'
		);
		expect(profileBuilder.update).toHaveBeenCalledWith({
			full_name: 'Ada',
			affiliation: null,
			bio: 'Mathematician'
		});
	});
});

describe('donors, escrow, tranches, payouts, and reviews', () => {
	it('normalizes public donors, own gifts, and show_name updates', async () => {
		rpcMock.mockResolvedValueOnce({
			data: [
				{ donor_name: 'Grace', amount_usd: 25, gifted_at: '2026-06-01T00:00:00Z' },
				{ donor_name: null, amount_usd: 10, gifted_at: '2026-06-01T00:00:00Z' }
			],
			error: null
		});
		expect(await listPublicDonors('p1')).toEqual([
			{ donor_name: 'Grace', amount_usd: '25', gifted_at: '2026-06-01T00:00:00Z' }
		]);

		getSessionMock.mockResolvedValueOnce({ data: { session: null } });
		expect(await listOwnGifts('p1')).toEqual([]);

		getSessionMock.mockResolvedValueOnce({ data: { session: { user: { id: 'donor-1' } } } });
		fromMock.mockReturnValueOnce(
			chain({
				data: [{ id: 'g1', amount_usd: '50.00', show_name: true, created_at: '2026-06-02' }],
				error: null
			})
		);
		expect(await listOwnGifts('p1')).toEqual([
			{ id: 'g1', amount_usd: '50.00', show_name: true, created_at: '2026-06-02' }
		]);

		fromMock.mockReturnValueOnce(chain({ error: { message: 'denied' } }));
		await expect(setGiftShowName('g1', false)).rejects.toThrow('denied');
	});

	it('coerces escrow balance and degrades cleanly on non-finite values or errors', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		rpcMock
			.mockResolvedValueOnce({ data: '125.50', error: null })
			.mockResolvedValueOnce({ data: 'not-a-number', error: null })
			.mockResolvedValueOnce({ data: null, error: { message: 'rpc failed' } });

		expect(await getEscrowBalance('p1')).toBe(125.5);
		expect(await getEscrowBalance('p1')).toBeNull();
		expect(await getEscrowBalance('p1')).toBeNull();
	});

	it('coerces tranche and payout money fields and degrades to empty arrays on errors', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		fromMock
			.mockReturnValueOnce(
				chain({
					data: [{ id: 't1', project_id: 'p1', amount_usd: 90, status: 'unlocked' }],
					error: null
				})
			)
			.mockReturnValueOnce(chain({ data: null, error: { message: 'rls' } }))
			.mockReturnValueOnce(
				chain({
					data: [{ id: 'po1', project_id: 'p1', amount_usd: null, status: 'paid' }],
					error: null
				})
			);

		expect(await listTranches('p1')).toEqual([
			{ id: 't1', project_id: 'p1', amount_usd: '90', status: 'unlocked' }
		]);
		expect(await listTranches('p1')).toEqual([]);
		expect(await listPayouts('p1')).toEqual([
			{ id: 'po1', project_id: 'p1', amount_usd: '0', status: 'paid' }
		]);
	});

	it('normalizes review authors and trims review and reply submissions', async () => {
		fromMock.mockReturnValueOnce(
			chain({
				data: [
					{ id: 'r1', body: 'Check', author: [{ full_name: 'Ada' }] },
					{ id: 'r2', body: 'Note', author: { full_name: '   ' } }
				],
				error: null
			})
		);
		const reviews = await listReviews('p1', 'reviews-failed');
		expect(reviews[0]?.author).toEqual({ full_name: 'Ada' });
		expect(reviews[1]?.author).toBeNull();

		const reviewInsert = chain({ error: null });
		const replyInsert = chain({ error: null });
		fromMock.mockReturnValueOnce(reviewInsert).mockReturnValueOnce(replyInsert);

		await postReview(
			{
				project_id: 'p1',
				category: 'peer_review',
				body: '  Good method  ',
				commit_hash: '  abc123  '
			},
			'post-failed'
		);
		expect(reviewInsert.insert).toHaveBeenCalledWith({
			project_id: 'p1',
			category: 'peer_review',
			body: 'Good method',
			commit_hash: 'abc123'
		});

		await postReply({ project_id: 'p1', parent_id: 'r1', body: '  Thanks  ' }, 'reply-failed');
		expect(replyInsert.insert).toHaveBeenCalledWith({
			project_id: 'p1',
			parent_id: 'r1',
			category: 'question',
			body: 'Thanks'
		});
	});
});

describe('heartbeats and OSF link orchestration', () => {
	it('maps heartbeat dispatch and confirm responses', async () => {
		invokeMock
			.mockResolvedValueOnce({ data: { ok: true }, error: null })
			.mockResolvedValueOnce({ data: { ok: false, error: 'email_not_configured' }, error: null })
			.mockResolvedValueOnce({ data: { ok: false, error: 'missing_email' }, error: null })
			.mockResolvedValueOnce({ data: null, error: new Error('network') });

		expect(await sendActivityCheck('p1')).toBe('sent');
		expect(await sendActivityCheck('p1')).toBe('email_not_configured');
		expect(await sendActivityCheck('p1')).toBe('missing_email');
		expect(await sendActivityCheck('p1')).toBe('error');

		invokeMock
			.mockResolvedValueOnce({ data: { ok: true, state: 'confirmed_active' }, error: null })
			.mockResolvedValueOnce({ data: { ok: true, state: 'confirmed_paused' }, error: null })
			.mockResolvedValueOnce({ data: { ok: false }, error: null })
			.mockResolvedValueOnce({ data: null, error: new Error('network') });

		expect(await confirmActivity('tok', 'active')).toBe('active');
		expect(await confirmActivity('tok', 'paused')).toBe('paused');
		expect(await confirmActivity('tok', 'active')).toBe('invalid');
		expect(await confirmActivity('tok', 'active')).toBe('error');
	});

	it('throws OsfNodeAlreadyLinkedError on unique violation and syncs file diffs cleanly', async () => {
		fromMock.mockReturnValueOnce(chain({ data: null, error: { code: '23505', message: 'dup' } }));
		await expect(linkOsfFiles('p1', 'abc12', [], 'link-failed')).rejects.toBeInstanceOf(
			OsfNodeAlreadyLinkedError
		);

		const linkProjectBuilder = chain({ data: { id: 'p1' }, error: null });
		const existingBuilder = chain({
			data: [
				{
					id: 'row-keep',
					osf_file_id: 'f-keep',
					name: 'data.csv',
					path: '/data.csv',
					size_bytes: 100,
					modified_at: '2026-06-01T00:00:00Z'
				},
				{
					id: 'row-stale',
					osf_file_id: 'f-stale',
					name: 'old.csv',
					path: '/old.csv',
					size_bytes: 50,
					modified_at: null
				}
			],
			error: null
		});
		const insertBuilder = chain({ error: null });
		const updateBuilder = chain({ error: null });
		const deleteBuilder = chain({ error: null });
		fromMock
			.mockReturnValueOnce(linkProjectBuilder)
			.mockReturnValueOnce(existingBuilder)
			.mockReturnValueOnce(insertBuilder)
			.mockReturnValueOnce(updateBuilder)
			.mockReturnValueOnce(deleteBuilder);

		await linkOsfFiles(
			'p1',
			'abc12',
			[
				{
					osf_file_id: 'f-keep',
					name: 'data-v2.csv',
					path: '/data-v2.csv',
					size_bytes: 200,
					modified_at: '2026-06-02T00:00:00Z'
				},
				{
					osf_file_id: 'f-new',
					name: 'notes.md',
					path: '/notes.md',
					size_bytes: 40,
					modified_at: null
				}
			],
			'link-failed'
		);

		expect(insertBuilder.insert).toHaveBeenCalledWith([
			{
				project_id: 'p1',
				osf_file_id: 'f-new',
				name: 'notes.md',
				path: '/notes.md',
				size_bytes: 40,
				modified_at: null
			}
		]);
		expect(updateBuilder.update).toHaveBeenCalledWith({
			name: 'data-v2.csv',
			path: '/data-v2.csv',
			size_bytes: 200,
			modified_at: '2026-06-02T00:00:00Z'
		});
		expect(deleteBuilder.in).toHaveBeenCalledWith('id', ['row-stale']);

		const countBuilder = chain({ count: 3, error: null });
		const unlinkBuilder = chain({ data: { id: 'p1' }, error: null });
		const clearBuilder = chain({ error: null });
		fromMock
			.mockReturnValueOnce(countBuilder)
			.mockReturnValueOnce(unlinkBuilder)
			.mockReturnValueOnce(clearBuilder);

		expect(await countOsfFiles('p1')).toBe(3);
		await unlinkOsfProject('p1', 'unlink-failed');
		expect(unlinkBuilder.update).toHaveBeenCalledWith({ osf_node_id: null });
		expect(clearBuilder.delete).toHaveBeenCalled();
	});
});
