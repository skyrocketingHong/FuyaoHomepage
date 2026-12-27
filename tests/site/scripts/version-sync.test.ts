import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
	formatBuildIdentifier,
	formatVersionDisplay,
	nextBeta,
	releaseVersion,
	syncDerivedVersions,
	validateManifest
} from '#site/scripts/update-version';

/** 构造最小 site 目录（package.json、theme.json、根锁文件）供版本同步测试。 */
function scaffold(
	root: string,
	{
		withThemeManifest = true,
		lockVersion = '27.0.0'
	}: { withThemeManifest?: boolean; lockVersion?: string } = {}
) {
	fs.mkdirSync(path.join(root, 'site'), { recursive: true });
	fs.writeFileSync(
		path.join(root, 'site', 'package.json'),
		`${JSON.stringify({ name: 'fuyao-homepage', version: '27.0.0' }, null, '\t')}\n`
	);
	if (withThemeManifest) {
		fs.writeFileSync(
			path.join(root, 'site', 'theme.json'),
			`${JSON.stringify(
				{ contract: 'fuyao.theme.manifest/v1', id: 'fuyao-homepage', version: '27.0.0' },
				null,
				'\t'
			)}\n`
		);
	}
	fs.writeFileSync(
		path.join(root, 'package-lock.json'),
		`${JSON.stringify(
			{ name: 'fuyao-homepage-workspace', packages: { '': {}, site: { version: lockVersion } } },
			null,
			'\t'
		)}\n`
	);
	return path.join(root, 'site');
}

test('版本命令同步 package.json、theme.json 与根锁文件', () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fuyao-version-sync-'));
	try {
		const siteRoot = scaffold(root);
		syncDerivedVersions(siteRoot, '27.2.0');

		const packageJson = JSON.parse(fs.readFileSync(path.join(siteRoot, 'package.json'), 'utf8'));
		assert.equal(packageJson.version, '27.2.0');
		assert.equal(packageJson.name, 'fuyao-homepage');

		const themeManifest = JSON.parse(fs.readFileSync(path.join(siteRoot, 'theme.json'), 'utf8'));
		assert.equal(themeManifest.version, '27.2.0');
		assert.equal(themeManifest.id, 'fuyao-homepage');
		assert.equal(themeManifest.contract, 'fuyao.theme.manifest/v1');

		const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
		assert.equal(lock.packages.site.version, '27.2.0');
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test('缺少 theme.json 时版本同步仅更新 package 与锁文件', () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fuyao-version-sync-notheme-'));
	try {
		const siteRoot = scaffold(root, { withThemeManifest: false });
		assert.doesNotThrow(() => syncDerivedVersions(siteRoot, '27.2.0'));
		assert.equal(
			JSON.parse(fs.readFileSync(path.join(siteRoot, 'package.json'), 'utf8')).version,
			'27.2.0'
		);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test('年度展示保留完整的预发布和元数据，拒绝有前导零的数字', () => {
	assert.equal(formatVersionDisplay('27.0.0', '1A', 9), '27 (1A9)');
	assert.equal(formatVersionDisplay('27.0.0-rc.1+001', '1A', 9, true), '27.0.0-rc.1+001 (1A99)');
	for (const version of ['27', '27.0.00', '27.0.0-beta.01', '27.1.0+x..y']) {
		assert.throws(() => formatVersionDisplay(version, '1A', 1));
	}
});

test('Beta 按正式基线计数，升段使用同一批次，不多计一次', () => {
	const base = { version: '27.0.0', buildTrain: '1A', build: 123 };
	const beta = nextBeta(base);
	assert.equal(formatBuildIdentifier(beta.buildTrain, beta.build, true), '1A9123');
	assert.equal(releaseVersion(beta, '27.0.1').build, 124);
	const last = nextBeta(nextBeta(beta));
	assert.equal(formatBuildIdentifier(last.buildTrain, last.build, true), '1A9125');
	assert.deepEqual(releaseVersion(last, '27.0.1'), {
		version: '27.0.1',
		buildTrain: '1A',
		build: 125
	});
	assert.deepEqual(releaseVersion(last, '27.1.0'), {
		version: '27.1.0',
		buildTrain: '1B',
		build: 3
	});
	assert.deepEqual(releaseVersion(last, '28.0.0'), {
		version: '28.0.0',
		buildTrain: '2A',
		build: 3
	});
	assert.equal(
		releaseVersion({ ...last, version: '27.25.0', buildTrain: '1Z' }, '27.26.0').buildTrain,
		'1AA'
	);
	assert.equal(formatBuildIdentifier('4B', 1000, true), '4B91000');
	assert.throws(() => releaseVersion(last, '26.1.0'));
	assert.throws(() => releaseVersion(last, '27.0.0+rebuild'));
	for (const invalid of ['27.1.3', '28.3.4', '28.1.0', '28.0.1-rc.1']) {
		assert.throws(() => releaseVersion(last, invalid), /归零/);
	}
	const rc = releaseVersion(last, '27.1.0-rc.2+001');
	assert.equal(releaseVersion(rc, '27.1.0-rc.10').version, '27.1.0-rc.10');
	assert.equal(releaseVersion(rc, '27.1.0').version, '27.1.0');
});

test('补丁修正历史 Train 并延续构建序号，跨次版本按目标 M 取字母', () => {
	const old = { version: '27.3.2', build: 128, buildTrain: '4B' };
	assert.throws(() => validateManifest(old), /4D/);
	const corrected = releaseVersion(nextBeta(old), '27.3.3');
	assert.deepEqual(corrected, { version: '27.3.3', build: 129, buildTrain: '4D' });
	assert.doesNotThrow(() => validateManifest(corrected));
	assert.equal(releaseVersion(old, '27.5.0').buildTrain, '4F');
	assert.equal(releaseVersion(old, '28.0.0').buildTrain, '5A');
	assert.throws(() => releaseVersion(old, '27.3.3', '4B'), /4D/);
});
