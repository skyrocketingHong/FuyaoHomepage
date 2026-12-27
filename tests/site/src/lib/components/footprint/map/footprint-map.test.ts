/** 足迹重合点、同中心缩放及减少动态效果的行为回归。 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { groupMarkersByPosition } from '#site/src/lib/components/footprint/map/core/markers';
import { MapViewController } from '#site/src/lib/components/footprint/map/core/viewController.svelte';
import type { AMapInstance, MarkerConfig } from '#site/src/lib/components/footprint/map/types';

function createMap() {
	const calls: Parameters<AMapInstance['setZoomAndCenter']>[] = [];
	const statuses: Record<string, boolean>[] = [];
	const setZoomAndCenter: AMapInstance['setZoomAndCenter'] = (...args) => {
		calls.push(args);
	};
	const setStatus: AMapInstance['setStatus'] = (status) => {
		statuses.push(status);
	};
	const unexpected = () => assert.fail('相机控制器调用了未预期的地图方法');
	return {
		destroy: unexpected,
		on: unexpected,
		plugin: unexpected,
		addControl: unexpected,
		setMapStyle: unexpected,
		calls,
		statuses,
		getCenter: () => ({ getLng: () => 120, getLat: () => 30 }),
		getZoom: () => 10,
		setZoomAndCenter,
		setStatus
	};
}

test('同一坐标的多条足迹均保留，其他坐标独立分组', () => {
	const first: MarkerConfig = { id: 'first', position: [120, 30] };
	const second: MarkerConfig = { id: 'second', position: [120, 30] };
	const third: MarkerConfig = { id: 'third', position: [121, 31] };
	const groups = groupMarkersByPosition([first, second, third]);
	assert.equal(groups.size, 2);
	assert.deepEqual([...groups.values()], [[first, second], [third]]);
});

test('中心未移动但缩放级别变化时仍调用高德相机方法', () => {
	const controller = new MapViewController();
	const map = createMap();
	controller.mapInstance = map;
	controller.updateMapView([120, 30], 14);
	assert.deepEqual(map.calls, [[14, [120, 30], false, 300]]);
});

test('连续选择地点直接重设原生相机目标，没有延迟队列', () => {
	const controller = new MapViewController();
	const map = createMap();
	controller.mapInstance = map;
	controller.updateMapView([100, 20], 12);
	controller.updateMapView([121, 31], 14);
	assert.deepEqual(map.calls, [
		[12, [100, 20], false, 450],
		[14, [121, 31], false, 300]
	]);
});

test('开启减少动态效果先停止当前相机过渡，之后直接定位并关闭惯性', () => {
	const controller = new MapViewController();
	const map = createMap();
	controller.mapInstance = map;
	controller.setReducedMotion(true);
	controller.updateMapView([121, 31], 14);
	assert.deepEqual(map.calls, [
		[10, [120, 30], false, 0],
		[14, [121, 31], true, 300]
	]);
	assert.deepEqual(map.statuses, [{ animateEnable: false, jogEnable: false }]);
});

test('侧栏切换只补偿可见宽度差，保留用户当前地图缩放和纬度', () => {
	const controller = new MapViewController();
	const map = createMap();
	controller.setSidebarWidth(256);
	controller.mapInstance = map;
	controller.setSidebarWidth(68);
	controller.setSidebarWidth(68);
	controller.setSidebarWidth(0);
	assert.deepEqual(map.calls, [
		[10, [120 + (94 * 360) / (256 * 2 ** 10), 30], false, 300],
		[10, [120 + (34 * 360) / (256 * 2 ** 10), 30], false, 300]
	]);
});
