<script lang="ts">
	/** Reverse links for a public album slide or an article. */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { locale, t } from '$lib/i18n/store';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import { loadTripIndex } from '$lib/utils/domain/footprints';
	import { relatedTrips, type Trip } from '$lib/utils/domain/travel';
	let { photo, article }: { photo?: string; article?: string } = $props();
	let trips = $state.raw<Trip[]>([]);
	let links = $derived(relatedTrips(trips, photo, article));
	onMount(() => {
		let active = true;
		void loadTripIndex()
			.then((items) => {
				if (active) trips = items;
			})
			.catch(() => {});
		return () => {
			active = false;
		};
	});
</script>

{#if links.length}
	<nav class="my-3 flex flex-wrap items-center gap-2 text-sm" aria-label={$t('footprint.trips')}>
		{#each links as trip (trip.id)}
			<a
				class="break-words underline underline-offset-4"
				href={resolve(`/footprint/?trip=${encodeURIComponent(trip.id)}` as '/footprint/')}
				><Crossfade inline key={$locale}>{trip.title[$locale === 'zh-CN' ? 'zh' : 'en']}</Crossfade
				></a
			>
		{/each}
	</nav>
{/if}
