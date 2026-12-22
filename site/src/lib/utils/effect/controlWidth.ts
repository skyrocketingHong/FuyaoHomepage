/** Measure after the label changes. Natural sizing resumes when the animation ends. */
export function easeControlWidth(node: HTMLElement, before: number) {
	node
		.getAnimations()
		.find((animation) => animation.id === 'control-width')
		?.cancel();
	if (!before || !node.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches)
		return;
	const after = node.getBoundingClientRect().width;
	if (!after || Math.abs(after - before) < 0.5) return;
	// Production CSS may serialize 240ms as .24s.
	const time = getComputedStyle(node).getPropertyValue('--control-resize-duration').trim();
	const duration = parseFloat(time) * (time.endsWith('ms') ? 1 : 1000);
	if (!Number.isFinite(duration) || duration <= 0) return;
	node.animate([{ width: before + 'px' }, { width: after + 'px' }], {
		id: 'control-width',
		duration,
		easing: 'ease-out'
	});
}
