<!-- apps/web/src/routes/dashboard/ProfileForm.svelte -->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { Profile } from '@stoa/types';
	import { auth } from '#lib/auth.svelte.ts';
	import { updateProfile } from '#lib/projects.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		profile: Profile;
	}

	let { profile }: Props = $props();

	// Snapshot the loaded profile once. Later keystrokes stay local until save.
	let name = $state(untrack(() => profile.full_name));
	let affiliation = $state(untrack(() => profile.affiliation ?? ''));
	let bio = $state(untrack(() => profile.bio));
	let notice = $state('');
	let error = $state('');

	async function saveProfile(event: SubmitEvent) {
		event.preventDefault();
		if (!auth.session) return;
		error = '';
		try {
			await updateProfile(
				auth.session.user.id,
				{ full_name: name, affiliation, bio },
				m.save_error()
			);
			await auth.loadProfile();
			notice = m.profile_saved();
		} catch (caught) {
			console.error(caught);
			error = m.save_error();
		}
	}
</script>

<form class="mt-8 grid max-w-xl gap-3" onsubmit={saveProfile}>
	<label class="flex flex-col gap-1">
		<span class="font-semibold">{m.field_name()}</span>
		<input class="input-bordered input" bind:value={name} data-testid="profile-name" />
	</label>
	<label class="flex flex-col gap-1">
		<span class="font-semibold">{m.field_affiliation()}</span>
		<input
			class="input-bordered input"
			bind:value={affiliation}
			data-testid="profile-affiliation"
		/>
	</label>
	<label class="flex flex-col gap-1">
		<span class="font-semibold">{m.field_bio()}</span>
		<textarea class="textarea-bordered textarea" bind:value={bio} data-testid="profile-bio"
		></textarea>
	</label>
	<button class="btn w-fit btn-primary" type="submit" data-testid="profile-save"
		>{m.profile_save()}</button
	>
	{#if notice}<p role="status">{notice}</p>{/if}
	{#if error}<p class="text-error" role="alert">{error}</p>{/if}
</form>
