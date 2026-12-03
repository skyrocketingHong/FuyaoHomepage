import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';

import { siteRoot, readSiteFile } from '#test-fixtures/site';
import type { BlogPost } from '#site/src/lib/utils/domain/blog';
import type { AlbumIndex, AlbumYearData } from '#site/src/lib/types/album';

import { getPrerenderEntries, handlePrerenderHttpError } from '#site/svelte.config';
import { formatBuildIdentifier, formatVersionDisplay } from '#site/scripts/update-version';

const buildContext: { assetsDir: string } = JSON.parse(readSiteFile('.fuyao/build-context.json'));
const preparedAssets = buildContext.assetsDir;

test('预渲染清单覆盖全部博客分类、文章和标签页面', () => {
	const posts: BlogPost[] = JSON.parse(
		fs.readFileSync(path.join(preparedAssets, 'posts/all.json'), 'utf8')
	);
	const entries = new Set(getPrerenderEntries());

	assert(entries.has('*'));
	assert(entries.has('/blog/'));
	assert(entries.has('/blog/search/'));

	for (const post of posts) {
		const categories = post.categories?.length ? post.categories : ['Uncategorized'];
		for (const category of categories) {
			assert(entries.has(`/blog/${category}/`));
			assert(entries.has(`/blog/${category}/${post.slug}/`));
			for (const tag of post.tags ?? []) {
				assert(entries.has(`/blog/${category}/tag/${encodeURIComponent(tag)}/`));
			}
		}
	}
});

test('预渲染只忽略由 Caddy 提供的持久化资源', () => {
	for (const requestPath of [
		'/wp-content/uploads/example.png',
		'/media/albums/photos/example.jpg',
		'/images/background.jpg'
	]) {
		assert.doesNotThrow(() =>
			handlePrerenderHttpError({
				status: 404,
				path: requestPath,
				referrer: '/blog/',
				referenceType: 'linked',
				message: `404 ${requestPath}`
			})
		);
	}

	assert.throws(
		() =>
			handlePrerenderHttpError({
				status: 404,
				path: '/missing.js',
				referrer: '/',
				referenceType: 'linked',
				message: '404 /missing.js'
			}),
		/404 \/missing\.js/
	);
});

test('开发和构建命令不修改版本文件，相册默认命令不重命名照片', () => {
	const packageJson = JSON.parse(readSiteFile('package.json'));
	const versionManifest = JSON.parse(readSiteFile('version.json'));
	const packageLock = JSON.parse(
		fs.readFileSync(path.join(siteRoot, '..', 'package-lock.json'), 'utf8')
	);

	assert.doesNotMatch(packageJson.scripts.dev, /update-build-num|bump-build/);
	assert.doesNotMatch(packageJson.scripts.build, /update-build-num|bump-build/);
	assert.match(packageJson.scripts['gen-album'], /--no-rename/);
	assert.equal(packageJson.version, versionManifest.version);
	assert.equal(packageLock.packages.site.version, versionManifest.version);
	assert.equal(packageLock.packages.site.name, packageJson.name);
	assert.equal(packageLock.packages['node_modules/' + packageJson.name].resolved, 'site');
	assert.equal(packageLock.packages['node_modules/' + packageJson.name].link, true);
	assert.equal(fs.existsSync(path.join(siteRoot, 'package-lock.json')), false);
	assert(Number.isSafeInteger(versionManifest.build));
	assert(versionManifest.build > 0);
	assert.match(versionManifest.buildTrain, /^[1-9]\d*[A-Z]+$/);
});

test('营销版本与 Build Train 独立显示', () => {
	assert.equal(formatBuildIdentifier('4B', 96), '4B96');
	assert.equal(formatVersionDisplay('27.1.0', '4B', 96), '27.1 (4B96)');
	assert.equal(formatVersionDisplay('27.1.1', '4B', 97), '27.1.1 (4B97)');
});

test('RSS 与 Sitemap 使用单一静态产物并保持可发布', () => {
	const rssPath = path.join(preparedAssets, 'blog/rss.xml');
	const sitemapPath = path.join(preparedAssets, 'sitemap.xml');

	assert(fs.existsSync(rssPath));
	assert.match(fs.readFileSync(rssPath, 'utf8'), /<rss\b[\s\S]*<channel>/);
	assert(fs.existsSync(sitemapPath));
	assert.match(fs.readFileSync(sitemapPath, 'utf8'), /<urlset\b/);
	assert(!fs.existsSync(path.join(siteRoot, 'src/routes/blog/rss.xml/+server.ts')));
	assert(!fs.existsSync(path.join(siteRoot, 'src/routes/sitemap.xml/+server.ts')));
});

test('相册生成器按 UTC 归档照片，生成缩略图并移除公开索引中的位置字段', async (t) => {
	const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fuyao-album-test-'));
	t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));

	const albumsRoot = path.join(tempRoot, 'content/albums');
	const photoDir = path.join(albumsRoot, 'photos/2026/07/21');
	const thumbnailsDir = path.join(albumsRoot, 'thumbnails');
	const metadataDir = path.join(albumsRoot, 'metadata');
	fs.mkdirSync(photoDir, { recursive: true });
	const image = sharp({
		create: { width: 800, height: 600, channels: 3, background: '#336699' }
	});
	await image.clone().jpeg().toFile(path.join(photoDir, 'fixture-2026-07-21.jpg'));
	await image
		.clone()
		.withExif({ IFD2: { DateTimeOriginal: '2026:01:01 00:05:03' } })
		.jpeg()
		.toFile(path.join(photoDir, 'exif-2026-07-21.jpg'));
	const undatedFile = path.join(photoDir, 'invalid-2026-02-30.jpg');
	await image.clone().jpeg().toFile(undatedFile);
	const mtimeSeconds = 1784505600; // 2026-07-20T00:00:00Z
	fs.utimesSync(undatedFile, mtimeSeconds, mtimeSeconds);

	execFileSync(
		process.execPath,
		[
			'--experimental-strip-types',
			path.join(siteRoot, 'scripts/generate-album-index.ts'),
			'--no-rename',
			'--strip-gps'
		],
		{
			cwd: tempRoot,
			stdio: 'pipe',
			env: {
				...process.env,
				TZ: 'Asia/Shanghai',
				FUYAO_ALBUM_PHOTOS_DIR: path.join(albumsRoot, 'photos'),
				FUYAO_ALBUM_THUMBNAILS_DIR: thumbnailsDir,
				FUYAO_ALBUM_METADATA_DIR: metadataDir
			}
		}
	);

	const index: AlbumIndex = JSON.parse(
		fs.readFileSync(path.join(metadataDir, 'index.json'), 'utf8')
	);
	assert.equal(index.totalPhotos, 3);
	assert.deepEqual(index.years, [2026, 2025]);
	assert.match(index.generatedAt, /\.\d{3}Z$/);

	const yearData: AlbumYearData = JSON.parse(
		fs.readFileSync(path.join(metadataDir, `${index.years[0]}.json`), 'utf8')
	);
	assert.deepEqual(
		yearData.photos.map(({ date }) => date),
		['2026-07-21T00:00:00.000Z', '2026-07-20T00:00:00.000Z']
	);
	const previousYear: AlbumYearData = JSON.parse(
		fs.readFileSync(path.join(metadataDir, '2025.json'), 'utf8')
	);
	assert.equal(previousYear.photos[0].date, '2025-12-31T16:05:03.000Z');
	const [photo] = yearData.photos;
	assert.equal(photo.gps, undefined);
	assert.equal(photo.altitude, undefined);
	assert.equal(photo.gpsDirection, undefined);
	assert(photo.variants && photo.variants.length > 0);

	for (const variant of photo.variants) {
		assert(fs.existsSync(path.join(thumbnailsDir, variant.path)));
		assert.equal(variant.type, 'image/webp');
	}
});
