// apps/web/src/lib/query.ts
import { QueryClient } from '@tanstack/svelte-query';

/** Shared client for the SPA. Escrow queries opt out of retention at the call site. */
export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			staleTime: 30_000,
			retry: 1,
			refetchOnWindowFocus: false
		}
	}
});
