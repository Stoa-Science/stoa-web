// apps/web/src/env.ts
import { defineEnvVars } from '@sveltejs/kit/env';

/**
 * Public connection settings. They are baked into the static build.
 * The anon key is a publishable client key, never a service secret.
 */
export const variables = defineEnvVars({
	PUBLIC_SUPABASE_URL: {
		public: true,
		static: true,
		description: 'Supabase API URL for this environment.',
		schema: (value) => (value && value.length > 0 ? value : 'http://127.0.0.1:54321')
	},
	PUBLIC_SUPABASE_ANON_KEY: {
		public: true,
		static: true,
		description: 'Supabase anon key. Public by design, and still supplied from the environment.',
		schema: (value) => value ?? ''
	},
	PUBLIC_SOURCE_URL: {
		public: true,
		static: true,
		description:
			'Optional public source repository URL shown in the footer for GNU AGPLv3 Section 13 compliance. Leave empty while repositories are private.',
		schema: (value) => value?.trim() ?? ''
	},
	PUBLIC_TURNSTILE_SITE_KEY: {
		public: true,
		static: true,
		description:
			'Optional Cloudflare Turnstile site key for the captcha on email sign-in and account creation. Leave empty to disable the captcha widget.',
		schema: (value) => value?.trim() ?? ''
	}
});
