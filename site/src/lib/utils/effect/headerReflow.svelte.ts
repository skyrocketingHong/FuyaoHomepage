import { onMount, tick } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';

function routeOwnsGeometry(capturedByRoute: boolean) {
	const root = document.documentElement;
	return (
		root.hasAttribute('data-background-detail-motion') ||
		(capturedByRoute &&
			Boolean(
				root.dataset.mainNavigationMotion ||
				root.dataset.blogSearchMotion ||
				root.dataset.blogArticleTransition === 'active' ||
				root.hasAttribute('data-blog-list-motion')
			))
	);
}

/** Projects a header row change after the responsive layout has committed its final geometry. */
export function animateHeaderReflow(
	extended: () => boolean,
	element: () => HTMLElement | undefined,
	measure: (node: HTMLElement, presented: boolean) => number,
	transform: (before: number, after: number) => string | undefined,
	capturedByRoute = false
) {
	let last: boolean | undefined;
	let animation: Animation | undefined;
	let revision = 0;
	const stop = () => animation?.cancel();
	onMount(() => {
		window.addEventListener('resize', stop);
		return () => {
			revision++;
			stop();
			window.removeEventListener('resize', stop);
		};
	});

	$effect.pre(() => {
		const node = element();
		const next = extended();
		const reduced = prefersReducedMotion.current;
		if (reduced) stop();
		if (!node) return;
		const previous = last;
		last = next;
		if (
			previous === undefined ||
			previous === next ||
			!node.animate ||
			!matchMedia('(width < 1024px)').matches ||
			routeOwnsGeometry(capturedByRoute)
		)
			return;

		const width = window.innerWidth;
		const before = measure(node, true);
		const current = ++revision;
		const duration = document.activeElement?.matches(':focus-visible')
			? 160
			: width < 768
				? 300
				: 200;
		stop();
		void tick().then(() => {
			if (
				current !== revision ||
				!node.isConnected ||
				window.innerWidth !== width ||
				routeOwnsGeometry(capturedByRoute)
			)
				return;
			if (prefersReducedMotion.current) {
				const opacity = Number(getComputedStyle(node).opacity);
				if (opacity > 0) animation = node.animate([{ opacity: opacity * 0.85 }, { opacity }], 150);
				return;
			}
			const start = transform(before, measure(node, false));
			if (start)
				animation = node.animate([{ transform: start }, { transform: 'none' }], {
					duration,
					easing: 'ease-in-out'
				});
		});
	});
}
