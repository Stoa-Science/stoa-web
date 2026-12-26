// apps/web/src/lib/paymaster.spec.ts
import { describe, expect, it } from 'vitest';
import {
	ENTRY_POINT_V06,
	ENTRY_POINT_V07,
	isRefusedPaymasterUrl,
	paymasterChainId,
	paymasterConfigured,
	paymasterEntryPoint,
	sponsorUserOperation
} from '@stoa/fiat';

const SAMPLE_USER_OP = {
	sender: '0xF7DCa789B08Ed2F7995D9bC22c500A8CA715D0A8',
	nonce: '0x1',
	initCode: '0x',
	callData: '0xb61d27f6'
};
const VALID_V06_PAYMASTER_DATA = `0x709a4bae3db73a8e717aefca13e88512f738b27f${'ab'.repeat(16)}`;
const CDP_SEPOLIA_URL = 'https://api.developer.coinbase.com/rpc/v1/base-sepolia/test-key';

describe('ERC-7677 paymaster configuration and guards', () => {
	it('treats empty chain ID and entry point as Base Sepolia v0.6 defaults and makes policyId optional', () => {
		expect(paymasterChainId({})).toBe(84532);
		expect(paymasterChainId({ PAYMASTER_CHAIN_ID: '' })).toBe(84532);
		expect(paymasterChainId({ PAYMASTER_CHAIN_ID: '  ' })).toBe(84532);
		expect(paymasterChainId({ PAYMASTER_CHAIN_ID: 'abc' })).toBeNull();

		expect(paymasterEntryPoint({})).toEqual({ address: ENTRY_POINT_V06, version: '0.6' });
		expect(paymasterEntryPoint({ PAYMASTER_ENTRY_POINT: '' })).toEqual({
			address: ENTRY_POINT_V06,
			version: '0.6'
		});
		expect(paymasterEntryPoint({ PAYMASTER_ENTRY_POINT: ENTRY_POINT_V07.toLowerCase() })).toEqual({
			address: ENTRY_POINT_V07,
			version: '0.7'
		});
		expect(
			paymasterEntryPoint({ PAYMASTER_ENTRY_POINT: '0x1111111111111111111111111111111111111111' })
		).toBeNull();

		expect(paymasterConfigured({ PAYMASTER_URL: CDP_SEPOLIA_URL, PAYMASTER_CHAIN_ID: '' })).toBe(
			true
		);
		expect(paymasterConfigured({})).toBe(false);
	});

	it('refuses mainnet chains and mainnet CDP/RPC URLs without calling fetch', async () => {
		expect(isRefusedPaymasterUrl('https://api.developer.coinbase.com/rpc/v1/base/secret')).toBe(
			true
		);
		expect(isRefusedPaymasterUrl('https://base-mainnet.g.alchemy.com/v2/secret')).toBe(true);
		expect(isRefusedPaymasterUrl('https://rpc.example.com/mainnet/key')).toBe(true);
		expect(isRefusedPaymasterUrl(CDP_SEPOLIA_URL)).toBe(false);

		let calls = 0;
		const fetchImpl: typeof fetch = async () => {
			calls += 1;
			return new Response('{}', { status: 200 });
		};

		expect(
			(
				await sponsorUserOperation(
					{ PAYMASTER_URL: CDP_SEPOLIA_URL, PAYMASTER_CHAIN_ID: '8453' },
					SAMPLE_USER_OP,
					fetchImpl
				)
			).status
		).toBe('refused');
		expect(
			(
				await sponsorUserOperation(
					{ PAYMASTER_URL: CDP_SEPOLIA_URL, PAYMASTER_CHAIN_ID: '1' },
					SAMPLE_USER_OP,
					fetchImpl
				)
			).status
		).toBe('refused');
		expect(
			(
				await sponsorUserOperation(
					{
						PAYMASTER_URL: 'https://api.developer.coinbase.com/rpc/v1/base/secret',
						PAYMASTER_CHAIN_ID: '84532'
					},
					SAMPLE_USER_OP,
					fetchImpl
				)
			).status
		).toBe('refused');
		expect(calls).toBe(0);
	});
});

describe('ERC-7677 paymaster sponsorship requests', () => {
	it('sends 4-param ERC-7677 requests with entryPoint, empty context for CDP, and redirect error', async () => {
		let seenBody = '';
		let seenRedirect: RequestRedirect | undefined;
		const fetchImpl: typeof fetch = async (_url, init) => {
			seenBody = String(init?.body ?? '');
			seenRedirect = init?.redirect;
			return new Response(
				JSON.stringify({
					jsonrpc: '2.0',
					id: 1,
					result: { paymasterAndData: VALID_V06_PAYMASTER_DATA }
				}),
				{ status: 200 }
			);
		};

		const result = await sponsorUserOperation(
			{ PAYMASTER_URL: CDP_SEPOLIA_URL, PAYMASTER_CHAIN_ID: '' },
			SAMPLE_USER_OP,
			fetchImpl
		);
		expect(result).toEqual({
			status: 'ready',
			mode: 'final',
			entryPoint: ENTRY_POINT_V06,
			entryPointVersion: '0.6',
			paymasterAndData: VALID_V06_PAYMASTER_DATA
		});
		expect(seenRedirect).toBe('error');
		const parsed = JSON.parse(seenBody) as { method: string; params: unknown[] };
		expect(parsed.method).toBe('pm_getPaymasterData');
		expect(parsed.params).toEqual([SAMPLE_USER_OP, ENTRY_POINT_V06, '0x14a34', {}]);
	});

	it('supports stub mode, optional policyId context, and EntryPoint v0.7 unpacked responses', async () => {
		const seen: { method: string; params: unknown[] }[] = [];
		const fetchImpl: typeof fetch = async (_url, init) => {
			const body = JSON.parse(String(init?.body ?? '{}')) as {
				method: string;
				params: unknown[];
			};
			seen.push(body);
			if (body.params[1] === ENTRY_POINT_V07) {
				return new Response(
					JSON.stringify({
						jsonrpc: '2.0',
						id: 1,
						result: {
							paymaster: '0x709a4bae3db73a8e717aefca13e88512f738b27f',
							paymasterData: '0xdeadbeef',
							paymasterVerificationGasLimit: '0x30d40',
							paymasterPostOpGasLimit: '0xc350'
						}
					}),
					{ status: 200 }
				);
			}
			return new Response(
				JSON.stringify({
					jsonrpc: '2.0',
					id: 1,
					result: { paymasterAndData: VALID_V06_PAYMASTER_DATA }
				}),
				{ status: 200 }
			);
		};

		const stub = await sponsorUserOperation(
			{ PAYMASTER_URL: CDP_SEPOLIA_URL, PAYMASTER_POLICY_ID: 'pol-1' },
			SAMPLE_USER_OP,
			fetchImpl,
			{ mode: 'stub' }
		);
		expect(stub.status).toBe('ready');
		if (stub.status === 'ready') expect(stub.mode).toBe('stub');
		expect(seen[0]?.method).toBe('pm_getPaymasterStubData');
		expect(seen[0]?.params[3]).toEqual({ policyId: 'pol-1' });

		const v07 = await sponsorUserOperation(
			{ PAYMASTER_URL: CDP_SEPOLIA_URL, PAYMASTER_ENTRY_POINT: ENTRY_POINT_V07 },
			SAMPLE_USER_OP,
			fetchImpl
		);
		expect(v07).toEqual({
			status: 'ready',
			mode: 'final',
			entryPoint: ENTRY_POINT_V07,
			entryPointVersion: '0.7',
			paymaster: '0x709a4bae3db73a8e717aefca13e88512f738b27f',
			paymasterData: '0xdeadbeef',
			paymasterVerificationGasLimit: '0x30d40',
			paymasterPostOpGasLimit: '0xc350'
		});
	});

	it('rejects malformed userOps, JSON-RPC errors, bad hex paymasterAndData, and fetch errors', async () => {
		expect(
			(await sponsorUserOperation({ PAYMASTER_URL: CDP_SEPOLIA_URL }, { sender: '0x123' })).status
		).toBe('invalid_payload');
		expect(
			(
				await sponsorUserOperation(
					{ PAYMASTER_URL: CDP_SEPOLIA_URL },
					{ ...SAMPLE_USER_OP, callData: '0x123' }
				)
			).status
		).toBe('invalid_payload');

		const errorFetch: typeof fetch = async () =>
			new Response(
				JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32000, message: 'denied' } }),
				{ status: 200 }
			);
		expect(
			(await sponsorUserOperation({ PAYMASTER_URL: CDP_SEPOLIA_URL }, SAMPLE_USER_OP, errorFetch))
				.status
		).toBe('unavailable');

		const shortHexFetch: typeof fetch = async () =>
			new Response(
				JSON.stringify({ jsonrpc: '2.0', id: 1, result: { paymasterAndData: '0xab' } }),
				{
					status: 200
				}
			);
		expect(
			(
				await sponsorUserOperation(
					{ PAYMASTER_URL: CDP_SEPOLIA_URL },
					SAMPLE_USER_OP,
					shortHexFetch
				)
			).status
		).toBe('unavailable');

		const networkFailFetch: typeof fetch = async () => {
			throw new Error('timeout');
		};
		expect(
			(
				await sponsorUserOperation(
					{ PAYMASTER_URL: CDP_SEPOLIA_URL },
					SAMPLE_USER_OP,
					networkFailFetch
				)
			).status
		).toBe('unavailable');
	});
});
