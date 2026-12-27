<script lang="ts">
	/** Browse the same published places with or without a working map. */
	import { resolve } from '$app/paths';
	import { t, locale } from '$lib/i18n/store';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import ScrollContainer from '$lib/components/ui/layout/ScrollContainer.svelte';
	import LiquidGlass from '$lib/components/ui/effect/LiquidGlass.svelte';
	import { publicContentPaths } from '$lib/config/public';
	import { getAlbumPhotoPath } from '$lib/utils/domain/album';
	import { filterTrips } from '$lib/utils/domain/travel';
	import type { FootprintData, BasePlace } from '$lib/utils/domain/footprints';
	let {
		data,
		focus,
		selected,
		offline,
		onSelect,
		onFocus
	}: {
		data: FootprintData;
		focus: string;
		selected: BasePlace | null;
		offline: boolean;
		onSelect: (p: BasePlace) => void;
		onFocus: (id: string) => void;
	} = $props();
	let year = $state(''),
		city = $state(''),
		query = $state('');
	let lang: 'zh' | 'en' = $derived($locale === 'zh-CN' ? 'zh' : 'en');
	let places = $derived(new Map(data.all.map((p) => [p.id, p])));
	let parents = $derived(new Map(data.spots.map((p) => [p.id, p.parentCityId ?? ''])));
	let years = $derived(
		Array.from(
			new Set(
				data.trips.flatMap((x) => {
					const start = Number(x.start.slice(0, 4)),
						end = Number(x.end.slice(0, 4));
					return Array.from({ length: Math.min(10000, end - start + 1) }, (_, index) =>
						String(start + index)
					);
				})
			)
		)
			.sort()
			.reverse()
	);
	let filtered = $derived(filterTrips(data.trips, year, city, parents, selected?.id));
	let visible = $derived(focus ? data.trips.filter((x) => x.id === focus) : filtered);
	function label(place: BasePlace) {
		return typeof place.name === 'string' ? place.name : place.name[lang];
	}
	let matches = $derived(
		data.all.filter((p) =>
			[label(p), p.category, p.description].some((field) =>
				field?.toLowerCase().includes(query.trim().toLowerCase())
			)
		)
	);
</script>

<div
	class="travel-panel pointer-events-auto absolute inset-x-3 top-16 bottom-[calc(var(--mobile-dock-clearance)+8px)] z-10 mx-auto max-w-3xl md:bottom-5"
>
	<LiquidGlass variant="panel" class="h-full rounded-3xl">
		<ScrollContainer class="h-full">
			<div class="space-y-5 p-5 text-foreground sm:p-8">
				<div class="flex flex-wrap items-center gap-3">
					<h2 class="me-auto text-xl font-semibold">
						<Crossfade inline key={$locale}>{$t('footprint.trips')}</Crossfade>
					</h2>
					{#if focus || selected}<button type="button" onclick={() => onFocus('')}
							>{$t('footprint.allTrips')}</button
						>
					{:else if data.trips.length}
						<select aria-label={$t('footprint.year')} bind:value={year}
							><option value="">{$t('footprint.year')}</option>{#each years as key (key)}<option
									value={key}>{key}</option
								>{/each}</select
						>
						<select aria-label={$t('footprint.city')} bind:value={city}
							><option value="">{$t('footprint.city')}</option
							>{#each data.cities as c (c.id)}<option value={c.id}>{label(c)}</option
								>{/each}</select
						>
					{/if}
				</div>
				{#if selected}
					<section>
						<h3 class="font-semibold">{label(selected)}</h3>
						<p>{selected.category ?? ''} {selected.visitDate ?? ''}</p>
						<p>{selected.description ?? ''}</p>
						{#each selected.visits ?? [] as visit (visit.date)}<p>
								{visit.date}
								{visit.description ?? ''}
							</p>{/each}
					</section>
				{/if}
				{#if offline || (!focus && !selected)}
					<details open={offline && !selected}>
						<summary class="cursor-pointer">{$t('footprint.searchPlaces')}</summary>
						<input
							type="search"
							aria-label={$t('footprint.searchPlaces')}
							placeholder={$t('footprint.searchPlaces')}
							bind:value={query}
						/>
						<div class="flex flex-wrap gap-2">
							{#each matches as p (p.id)}<button type="button" onclick={() => onSelect(p)}
									>{label(p)}</button
								>{/each}
						</div>
					</details>
				{/if}
				{#each visible as trip (trip.id)}
					{@const cover =
						trip.photos.find((p) => p.isCover) ??
						trip.photos.find((p) => p.filename === trip.cover) ??
						trip.photos[0]}
					<article class="space-y-3 border-s border-current/20 ps-5">
						<p class="text-sm text-muted-foreground tabular-nums">
							{trip.start}{#if trip.end !== trip.start}
								– {trip.end}{/if}
						</p>
						<h3 class="text-xl leading-snug font-semibold break-words">
							<a href={resolve(`/footprint/?trip=${encodeURIComponent(trip.id)}` as '/footprint/')}
								><Crossfade inline key={$locale}>{trip.title[lang]}</Crossfade></a
							>
						</h3>
						{#if trip.description}<p class="whitespace-pre-wrap">{trip.description}</p>{/if}
						<div class="flex flex-wrap gap-2">
							{#each trip.places as id (id)}{@const p = places.get(id)}{#if p}<button
										type="button"
										onclick={() => onSelect(p)}>{label(p)}</button
									>{/if}{/each}
						</div>
						{#if cover}<div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
								{#each focus ? trip.photos : [cover] as photo (getAlbumPhotoPath(photo))}
									<a
										class:col-span-full={!focus}
										href={resolve((getAlbumPhotoPath(photo) + '/') as `/albums/${string}/`)}
									>
										{#if photo.thumbnail}<img
												loading="lazy"
												decoding="async"
												alt={photo.title || trip.title[lang]}
												class="aspect-[3/2] max-h-80 w-full rounded-xl object-cover"
												src={publicContentPaths.albumMedia + '/thumbnails/' + photo.thumbnail}
											/>{:else}{photo.title || photo.filename}{/if}
									</a>
								{/each}
							</div>{/if}
						{#each trip.posts as post (post.path)}<a
								class="block underline underline-offset-4"
								href={resolve(`/blog/${post.path}/`)}>{post.title}</a
							>{/each}
					</article>
				{:else}{#if data.trips.length}<p>{$t('footprint.noTrips')}</p>{/if}
				{/each}
			</div>
		</ScrollContainer>
	</LiquidGlass>
</div>

<style>
	.travel-panel :is(select, button, input) {
		min-height: 44px;
		max-width: 100%;
		border: 1px solid color-mix(in srgb, currentColor 22%, transparent);
		border-radius: 1rem;
		padding: 0.45rem 0.85rem;
	}
	.travel-panel input {
		width: 100%;
		margin-block: 0.7rem;
	}
	.travel-panel option {
		color: CanvasText;
		background: Canvas;
	}
</style>
