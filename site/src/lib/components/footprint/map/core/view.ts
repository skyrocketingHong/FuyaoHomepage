/** Shift the map's camera by half the occupied inline space in Mercator pixels. */
export function getOffsetCenter(
	target: [number, number],
	targetZoom: number,
	sidebarWidth: number
): [number, number] {
	if (!sidebarWidth) return target;
	const degreesPerPixel = 360 / (256 * Math.pow(2, targetZoom));
	return [target[0] - (sidebarWidth * degreesPerPixel) / 2, target[1]];
}
