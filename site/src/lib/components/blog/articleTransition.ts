/** Keeps the activated Newsroom card and its article connected during route navigation. */
import { pageScroller } from '$lib/utils/effect/pageScroll';
import { browser } from '$app/environment';
import { beforeNavigate, goto, onNavigate } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { tick } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { getStartViewTransition } from '$lib/utils/effect/appearanceTransition.svelte';
import type { OnNavigate } from '@sveltejs/kit';
import './articleTransition.css';

export interface BlogArticleOrigin {
	list: string;
	article: string;
	card: string;
	count?: number;
	scrollTop: number;
}

let pendingOpen:
	| { origin: BlogArticleOrigin; card: HTMLElement; keyboard: boolean; commit?: () => void }
	| undefined;
let pendingClose: { to: string; keyboard: boolean } | undefined;
let restoring: BlogArticleOrigin | undefined;
let lastReturn: BlogArticleOrigin | undefined;
let linkOrigin: BlogArticleOrigin | undefined;
let activeTransition: ViewTransition | undefined;
let activeNavigation: OnNavigate | undefined;
let releaseTransition: (() => void) | undefined;
let reducedFade: Animation | undefined;

const address = (url: URL) => url.pathname + url.search;
const mainContent = () => document.querySelector<HTMLElement>('.main-content');

export function openBlogArticle(
	to: `/blog/${string}/`,
	key: string,
	count: number | undefined,
	event: MouseEvent,
	options?: { keepFocus?: boolean; noScroll?: boolean; commit?: () => void }
) {
	const card = event.currentTarget;
	if (!(card instanceof HTMLButtonElement)) return goto(resolve(to));

	const origin: BlogArticleOrigin = {
		list: address(page.url),
		article: address(new URL(resolve(to), page.url)),
		card: key,
		count,
		scrollTop: pageScroller()?.scrollTop ?? 0
	};
	const request = { origin, card, keyboard: event.detail === 0, commit: options?.commit };
	pendingOpen = request;
	return goto(resolve(to), {
		keepFocus: options?.keepFocus,
		noScroll: options?.noScroll,
		state: { blogArticleOrigin: origin }
	}).finally(() => {
		if (pendingOpen === request) pendingOpen = undefined;
	});
}

export function returnFromBlogArticle(to: `/blog/${string}/`, event?: MouseEvent) {
	// When offline, return to an already visited list even if the article URL names a different category.
	if (!navigator.onLine && navigator.serviceWorker?.controller) {
		const origin = page.state.blogArticleOrigin?.list;
		const list = origin?.startsWith('/blog/') ? origin : '/blog/';
		return caches.match(list).then((saved) => location.assign(saved ? list : resolve(to)));
	}
	const request = { to: address(new URL(resolve(to), page.url)), keyboard: event?.detail === 0 };
	pendingClose = request;
	return goto(resolve(to), { keepFocus: true, noScroll: true }).finally(() => {
		if (pendingClose === request) pendingClose = undefined;
	});
}

export function restoredBlogArticleCount() {
	return browser && restoring?.list === address(page.url) ? (restoring.count ?? 24) : 24;
}

function findCard(origin: BlogArticleOrigin) {
	return Array.from(document.querySelectorAll<HTMLElement>('[data-blog-card]')).find(
		(card) => card.dataset.blogCard === origin.card && !card.closest('[inert]')
	);
}

function articleHeading() {
	return document.querySelector<HTMLElement>('[data-blog-article] [data-blog-title]');
}

function isVisible(element: HTMLElement | null | undefined) {
	const rect = element?.getBoundingClientRect();
	const viewport =
		element
			?.closest('.main-content, .drawer-panel, [data-blog-sidebar-card]')
			?.getBoundingClientRect() ?? document.documentElement.getBoundingClientRect();
	return !!(
		rect &&
		viewport &&
		rect.width > 0 &&
		rect.height > 0 &&
		rect.bottom > Math.max(0, viewport.top) &&
		rect.top < Math.min(window.innerHeight, viewport.bottom) &&
		rect.right > Math.max(0, viewport.left) &&
		rect.left < Math.min(window.innerWidth, viewport.right)
	);
}

function loadedCover(element: HTMLElement | null | undefined) {
	const image = element?.querySelector<HTMLImageElement>('[data-blog-cover] img');
	return image?.complete && image.naturalWidth > 0 && isVisible(image) ? image : undefined;
}

function setTransitionName(element: HTMLElement, name: string) {
	const prior = element.style.viewTransitionName;
	element.style.viewTransitionName = name;
	return () => {
		element.style.viewTransitionName = prior;
	};
}

function nameCover(image: HTMLImageElement) {
	const restoreName = setTransitionName(image, 'blog-article-cover');
	image.setAttribute('data-blog-transition-cover', '');
	return () => {
		restoreName();
		image.removeAttribute('data-blog-transition-cover');
	};
}

export function registerBlogArticleTransition() {
	beforeNavigate(() => {
		activeTransition?.skipTransition();
		reducedFade?.cancel();
	});
	onNavigate((navigation) => {
		// The previous blog page can still be in its outgoing fade when the next hook runs.
		if (activeNavigation === navigation) return;
		releaseTransition?.();
		activeNavigation = navigation;
		const { from, to, type } = navigation;
		if (!from || !to || to.url.hash) return;
		const fromAddress = address(from.url);
		const toAddress = address(to.url);
		const link =
			navigation.type === 'link' && navigation.event.target instanceof Element
				? navigation.event.target.closest<HTMLAnchorElement>('[data-blog-article-link]')
				: null;
		const key = link?.dataset.blogCard;
		const linked =
			link && key
				? {
						origin: {
							list: fromAddress,
							article: toAddress,
							card: key,
							scrollTop: pageScroller()?.scrollTop ?? 0
						},
						card: link,
						keyboard: navigation.type === 'link' && navigation.event.detail === 0
					}
				: undefined;
		const previous = page.state.blogArticleOrigin ?? linkOrigin;
		const opening =
			pendingOpen?.origin.list === fromAddress && pendingOpen.origin.article === toAddress
				? pendingOpen
				: linked;
		const returning =
			previous?.article === fromAddress &&
			previous.list === toAddress &&
			(type === 'popstate' || pendingClose?.to === toAddress);
		const replaying =
			type === 'popstate' &&
			navigation.delta > 0 &&
			lastReturn?.list === fromAddress &&
			lastReturn.article === toAddress;
		const origin = opening?.origin ?? (returning ? previous : replaying ? lastReturn : undefined);
		if (!origin) return;
		if (linked) linkOrigin = linked.origin;
		else if (returning) linkOrigin = undefined;
		const commit = opening && 'commit' in opening ? opening.commit : undefined;

		const oldArticle = document.querySelector<HTMLElement>('[data-blog-article]');
		const oldCard = opening?.card ?? (replaying ? findCard(origin) : undefined);
		const oldSurface = returning ? oldArticle : oldCard;
		const oldHeading = oldSurface?.querySelector<HTMLElement>(
			oldSurface.hasAttribute('data-blog-sidebar-card') ? '[role="group"]' : '[data-blog-title]'
		);
		const oldCover = loadedCover(oldSurface);
		const root = document.documentElement;
		const reduced = prefersReducedMotion.current;
		const start = !reduced && isVisible(oldHeading) ? getStartViewTransition() : null;
		root.dataset.blogArticleTransition = start ? 'active' : reduced ? 'reduced' : 'instant';
		root.toggleAttribute(
			'data-blog-article-keyboard',
			opening?.keyboard === true || (returning && pendingClose?.keyboard === true)
		);
		if (returning) restoring = origin;

		const cleanup = () => {
			if (activeNavigation !== navigation) return;
			delete root.dataset.blogArticleTransition;
			root.removeAttribute('data-blog-article-keyboard');
			restoring = undefined;
			releaseTransition = undefined;
		};
		releaseTransition = cleanup;
		const focusDestination = async () => {
			await tick();
			if (activeNavigation !== navigation || address(page.url) !== toAddress) return;
			if (returning) {
				lastReturn = origin;
				const scroll = pageScroller();
				if (scroll) scroll.scrollTop = origin.scrollTop;
				const card = findCard(origin);
				const listHeading = document.querySelector<HTMLElement>('[data-blog-list-heading]');
				const focusTarget = card ?? listHeading;
				focusTarget?.focus({ preventScroll: isVisible(focusTarget) });
				return card;
			}
			const article = document.querySelector<HTMLElement>('[data-blog-article]');
			articleHeading()?.focus({ preventScroll: true });
			return article;
		};
		const finishWithoutTransition = () => {
			void focusDestination().then(() => {
				if (reduced && activeNavigation === navigation) {
					reducedFade = mainContent()?.animate([{ opacity: 0 }, { opacity: 1 }], 150);
				}
				cleanup();
			});
		};
		if (!start || !oldHeading) {
			commit?.();
			return finishWithoutTransition;
		}

		const removeNames = [setTransitionName(oldHeading, 'blog-article-title')];
		if (oldCover && Number(getComputedStyle(oldCover).opacity) >= 0.95) {
			removeNames.push(nameCover(oldCover));
		}
		return new Promise<void | (() => void)>((resume) => {
			try {
				const transition = start(async () => {
					commit?.();
					resume();
					await navigation.complete;
					const destination = await focusDestination();
					const title = destination?.querySelector<HTMLElement>(
						destination.hasAttribute('data-blog-sidebar-card')
							? '[role="group"]'
							: '[data-blog-title]'
					);
					if (!title || !isVisible(title)) {
						transition.skipTransition();
						return;
					}
					removeNames.push(setTransitionName(title, 'blog-article-title'));
					const cover = removeNames.length > 1 && loadedCover(destination);
					if (cover && cover.currentSrc === oldCover?.currentSrc) {
						removeNames.push(nameCover(cover));
					}
				});
				activeTransition = transition;
				const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
				const stop = () => transition.skipTransition();
				motionPreference.addEventListener('change', stop);
				window.addEventListener('resize', stop);
				const finish = () => {
					motionPreference.removeEventListener('change', stop);
					window.removeEventListener('resize', stop);
					for (const remove of removeNames.splice(0)) remove();
					if (activeTransition === transition) activeTransition = undefined;
					cleanup();
				};
				releaseTransition = finish;
				void transition.ready.catch(() => {});
				void transition.finished.then(finish, finish);
			} catch {
				commit?.();
				for (const remove of removeNames) remove();
				root.dataset.blogArticleTransition = 'instant';
				resume(finishWithoutTransition);
			}
		});
	});
}
