// apps/web/src/lib/auth.svelte.ts
import type { Session } from '@supabase/supabase-js';
import { SharedAuthStore, type SignInProvider, type SupabaseAuthLike } from '@stoa/ui';
import { supabase, supabaseConfigured } from '#lib/supabase.ts';

/** OAuth providers on the sign-in page. ORCID is the only researcher promotion path. */
export type { SignInProvider };

const client = supabase ? (supabase as unknown as SupabaseAuthLike<Session>) : null;

export const auth = new SharedAuthStore<Session>(client, supabaseConfigured);
