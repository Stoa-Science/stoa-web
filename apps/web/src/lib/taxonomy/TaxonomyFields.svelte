<!-- apps/web/src/lib/taxonomy/TaxonomyFields.svelte -->
<script lang="ts">
	import type { TaxonomyNode } from '@stoa/types';
	import { fieldsOf, subfieldsOf, taxonomyLabel } from '#lib/taxonomy.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		nodes: TaxonomyNode[];
		fieldId?: string;
		subfieldId?: string;
		disabled?: boolean;
	}

	let {
		nodes,
		fieldId = $bindable(''),
		subfieldId = $bindable(''),
		disabled = false
	}: Props = $props();

	const fields = $derived(fieldsOf(nodes));
	const subfields = $derived(fieldId ? subfieldsOf(nodes, fieldId) : []);

	function onFieldChange(event: Event) {
		const target = event.currentTarget;
		if (!(target instanceof HTMLSelectElement)) return;
		fieldId = target.value;
		if (!subfieldsOf(nodes, fieldId).some((node) => node.id === subfieldId)) {
			subfieldId = '';
		}
	}
</script>

<label class="flex flex-col gap-1">
	<span class="font-semibold">{m.field_discipline()}</span>
	<select
		class="select-bordered select"
		bind:value={fieldId}
		onchange={onFieldChange}
		required
		{disabled}
		data-testid="project-field"
	>
		<option value="">{m.field_choose()}</option>
		{#each fields as field (field.id)}
			<option value={field.id}>{taxonomyLabel(field.slug)}</option>
		{/each}
	</select>
</label>

{#if subfields.length > 0}
	<label class="flex flex-col gap-1">
		<span class="font-semibold">{m.field_subfield()}</span>
		<select
			class="select-bordered select"
			bind:value={subfieldId}
			required
			{disabled}
			data-testid="project-subfield"
		>
			<option value="">{m.field_subfield_choose()}</option>
			{#each subfields as subfield (subfield.id)}
				<option value={subfield.id}>{taxonomyLabel(subfield.slug)}</option>
			{/each}
		</select>
	</label>
{/if}
