/**
 * 项目版本管理入口。
 *
 * `version.json` 是营销版本、Build Train 与构建序号的唯一人工维护入口；
 * 脚本在修改后同步 `package.json`、主题声明 `theme.json` 与根锁文件，
 * 并生成类似 `27.1 (4B96)` 的展示文本。
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import readline from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, '..');
const versionPath = path.join(projectRoot, 'version.json');
const semverPattern =
	/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

interface VersionManifest {
	version: string;
	buildTrain: string;
	build: number;
	betaFrom?: number;
}

/**
 * 解析并校验 SemVer。
 */
export function parseVersion(version: string) {
	const match = typeof version === 'string' && semverPattern.exec(version);
	if (!match) {
		throw new Error(`版本号必须符合 SemVer，例如 27.0.0；当前值：${version}`);
	}

	return {
		major: BigInt(match[1]),
		minor: BigInt(match[2]),
		patch: BigInt(match[3]),
		prerelease: match[4] ?? '',
		metadata: match[5] ?? ''
	};
}

/**
 * 生成 Build Train 标识，例如 4B + 96 => 4B96。
 */
export function formatBuildIdentifier(buildTrain: string, build: number, beta = false) {
	validateBuildTrain(buildTrain);
	validateBuild(build);
	return `${buildTrain}${beta ? '9' : ''}${build}`;
}

/**
 * 生成页面使用的完整版本文本。
 */
export function formatVersionDisplay(
	version: string,
	buildTrain: string,
	build: number,
	beta = false
) {
	const { prerelease, metadata } = parseVersion(version);
	const marketingVersion = prerelease || metadata ? version : version.replace(/(?:\.0){1,2}$/, '');
	return `${marketingVersion} (${formatBuildIdentifier(buildTrain, build, beta)})`;
}

function validateBuildTrain(buildTrain: string) {
	if (!/^[1-9]\d*[A-Z]+$/.test(buildTrain)) {
		throw new Error(`Build Train 必须由非零数字和大写字母组成，例如 4A；当前值：${buildTrain}`);
	}
}

function validateBuild(build: number) {
	if (!Number.isSafeInteger(build) || build < 1) {
		throw new Error(`构建序号必须是正安全整数；当前值：${build}`);
	}
}

export function validateManifest(manifest: VersionManifest) {
	validateBaseline(manifest);
	const { minor } = parseVersion(manifest.version);
	const expected = trainFor(manifest.buildTrain, minor);
	if (manifest.buildTrain !== expected)
		throw new Error(`版本 ${manifest.version} 应使用 Build Train ${expected}`);
}

function validateBaseline(manifest: VersionManifest) {
	validateBuild(manifest.build);
	if (manifest.betaFrom !== undefined) {
		validateBuild(manifest.betaFrom);
		if (manifest.betaFrom > manifest.build) throw new Error('开发序号低于上次正式构建');
	}
}

function readSource(): VersionManifest {
	return JSON.parse(fs.readFileSync(versionPath, 'utf8'));
}

export function readVersionManifest(): VersionManifest {
	const manifest = readSource();
	validateManifest(manifest);
	return manifest;
}

function writeVersionManifest(manifest: VersionManifest) {
	fs.writeFileSync(versionPath, `${JSON.stringify(manifest, null, '\t')}\n`);
}

/**
 * 同步派生版本文件：`package.json`、根锁文件的 site 工作区条目与主题声明
 * `theme.json`（主题版本与 `version.json` 严格绑定，遗漏会导致构建入口拒绝）。
 *
 * @param root 站点根目录（测试可注入临时目录）
 * @param version 已验证的 SemVer 版本
 */
export function syncDerivedVersions(root: string, version: string) {
	const packageJson: { version: string } = JSON.parse(
		fs.readFileSync(path.join(root, 'package.json'), 'utf8')
	);
	packageJson.version = version;
	fs.writeFileSync(path.join(root, 'package.json'), `${JSON.stringify(packageJson, null, '\t')}\n`);

	const themeManifestPath = path.join(root, 'theme.json');
	if (fs.existsSync(themeManifestPath)) {
		const themeManifest: { version: string } = JSON.parse(
			fs.readFileSync(themeManifestPath, 'utf8')
		);
		if (themeManifest.version !== version) {
			themeManifest.version = version;
			fs.writeFileSync(themeManifestPath, `${JSON.stringify(themeManifest, null, '\t')}\n`);
		}
	}

	const rootLockPath = path.join(root, '..', 'package-lock.json');
	if (fs.existsSync(rootLockPath)) {
		const packageLock: { packages?: { site?: { version: string } } } = JSON.parse(
			fs.readFileSync(rootLockPath, 'utf8')
		);
		if (!packageLock.packages?.site) throw new Error('根锁文件缺少 site 工作区');
		packageLock.packages.site.version = version;
		fs.writeFileSync(rootLockPath, `${JSON.stringify(packageLock, null, '\t')}\n`);
	}
}

function syncPackageVersion(version: string) {
	syncDerivedVersions(projectRoot, version);
}

function saveVersion(manifest: VersionManifest) {
	validateManifest(manifest);
	writeVersionManifest(manifest);
	syncPackageVersion(manifest.version);
	printVersion(manifest);
}

function printVersion(manifest: VersionManifest) {
	console.log(`营销版本：${manifest.version}`);
	console.log(`Build Train：${manifest.buildTrain}`);
	console.log(`构建序号：${manifest.build}`);
	console.log(
		`构建标识：${formatBuildIdentifier(manifest.buildTrain, manifest.build, manifest.betaFrom !== undefined)}`
	);
	console.log(
		`页面显示：${formatVersionDisplay(manifest.version, manifest.buildTrain, manifest.build, manifest.betaFrom !== undefined)}`
	);
}

/** 每轮开发显式调用一次。重试和普通构建复用同一序号。 */
export function nextBeta(current: VersionManifest): VersionManifest {
	return {
		...current,
		build: current.betaFrom === undefined ? current.build : current.build + 1,
		betaFrom: current.betaFrom ?? current.build
	};
}

export function bumpBuild() {
	saveVersion(nextBeta(readVersionManifest()));
}

function compareIdentifier(a: string, b: string) {
	const numericA = /^\d+$/.test(a);
	const numericB = /^\d+$/.test(b);
	if (numericA !== numericB) return numericA ? -1 : 1;
	if (numericA && a.length !== b.length) return a.length - b.length;
	return a < b ? -1 : a > b ? 1 : 0;
}

function compareVersions(left: string, right: string) {
	const a = semverPattern.exec(left);
	const b = semverPattern.exec(right);
	if (!a || !b) return NaN;
	for (let i = 1; i <= 3; i++) {
		if (a[i] !== b[i]) return compareIdentifier(a[i], b[i]);
	}
	if (!a[4] || !b[4]) return Number(!a[4]) - Number(!b[4]);
	const x = a[4].split('.');
	const y = b[4].split('.');
	for (let i = 0; i < Math.min(x.length, y.length); i++) {
		if (x[i] !== y[i]) return compareIdentifier(x[i], y[i]);
	}
	return x.length - y.length;
}

/** Derive the suffix from M, including Z → AA, without trusting a stale release suffix. */
function trainFor(train: string, minor: bigint, annual = false) {
	validateBuildTrain(train);
	const generation = BigInt(train.replace(/[A-Z]+$/, '')) + BigInt(annual);
	let letters = '';
	for (let index = minor + 1n; index > 0n; index = (index - 1n) / 26n) {
		letters = String.fromCharCode(65 + Number((index - 1n) % 26n)) + letters;
	}
	return generation + letters;
}

export function releaseVersion(
	current: VersionManifest,
	version: string,
	train?: string
): VersionManifest {
	validateBaseline(current);
	const previous = parseVersion(current.version);
	const target = parseVersion(version);
	const annual = target.major !== previous.major;
	const minor = target.minor !== previous.minor;
	const released = current.betaFrom ?? current.build;
	if (!(compareVersions(version, current.version) > 0)) throw new Error('目标版本必须高于当前版本');
	if (annual && (target.minor !== 0n || target.patch !== 0n))
		throw new Error('切换年度时，次版本号和补丁号必须归零');
	if (minor && target.patch !== 0n) throw new Error('升级次版本时，补丁号必须归零');
	const buildTrain = trainFor(current.buildTrain, target.minor, annual);
	if (train && train !== buildTrain) throw new Error(`目标版本应使用 Build Train ${buildTrain}`);
	return {
		version,
		buildTrain,
		build: annual || minor ? current.build - released + 1 : Math.max(current.build, released + 1)
	};
}

function annualTarget() {
	const date = new Date();
	return (date.getFullYear() + Number(date.getMonth() >= 5)) % 100;
}

function bumpVersion(type: 'major' | 'minor' | 'patch') {
	const current = readVersionManifest();
	const { major, minor, patch } = parseVersion(current.version);
	const versions = {
		major: `${annualTarget()}.0.0`,
		minor: `${major}.${minor + 1n}.0`,
		patch: `${major}.${minor}.${patch + 1n}`
	};
	saveVersion(releaseVersion(current, versions[type]));
}

function setVersion(input: string | undefined, buildTrainInput: string | undefined) {
	if (!input) throw new Error('缺少版本号');
	// Only a new release may migrate an immutable baseline with a legacy suffix.
	saveVersion(releaseVersion(readSource(), input, buildTrainInput));
}

function setBuild(input: string | undefined) {
	const build = Number(input);
	validateBuild(build);
	const beta = nextBeta(readVersionManifest());
	if (build < beta.build) throw new Error(`开发序号不得低于 ${beta.build}`);
	saveVersion({ ...beta, build });
}

function setBuildTrain(input: string | undefined) {
	if (!input) throw new Error('缺少 Build Train');
	const current = readSource();
	const expected = trainFor(current.buildTrain, parseVersion(current.version).minor);
	if (input !== expected) throw new Error(`目标版本应使用 Build Train ${expected}`);
	if (input === current.buildTrain) throw new Error(`Build Train 已经是 ${input}`);
	saveVersion({ ...current, buildTrain: input });
}

function checkVersion() {
	const manifest = readVersionManifest();
	for (const name of ['package.json', 'theme.json']) {
		const data = JSON.parse(fs.readFileSync(path.join(projectRoot, name), 'utf8'));
		if (data.version !== manifest.version) throw new Error(`${name} 版本与 version.json 不一致`);
	}
	const lock = JSON.parse(fs.readFileSync(path.join(projectRoot, '../package-lock.json'), 'utf8'));
	if (lock.packages?.site?.version !== manifest.version) throw new Error('工作区锁文件版本不一致');
	printVersion(manifest);
}

function syncVersion() {
	const current = readVersionManifest();
	syncPackageVersion(current.version);
	printVersion(current);
}

async function promptForVersion() {
	const current = readVersionManifest();
	const { major, minor, patch } = parseVersion(current.version);
	printVersion(current);
	console.log('');
	console.log(`1. 补丁版本：${major}.${minor}.${patch + 1n}`);
	console.log(`2. 次版本：${major}.${minor + 1n}.0`);
	console.log(`3. 年度版本：${annualTarget()}.0.0`);
	console.log('4. 仅递增构建号');
	console.log('5. 指定营销版本与可选 Build Train');

	const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
	try {
		const answer = (await terminal.question('请选择操作（1—5）：')).trim();
		if (answer === '1') bumpVersion('patch');
		else if (answer === '2') bumpVersion('minor');
		else if (answer === '3') bumpVersion('major');
		else if (answer === '4') bumpBuild();
		else if (answer === '5') {
			const version = (await terminal.question('请输入 SemVer：')).trim();
			const buildTrain = (await terminal.question(`请输入 Build Train（留空按版本推算）：`)).trim();
			setVersion(version, buildTrain || undefined);
		} else throw new Error(`无效选项：${answer}`);
	} finally {
		terminal.close();
	}
}

async function main() {
	const [command = 'show', value, buildTrain] = process.argv.slice(2);
	if (command === 'show') printVersion(readVersionManifest());
	else if (command === 'build') bumpBuild();
	else if (command === 'build-set') setBuild(value);
	else if (command === 'patch' || command === 'minor' || command === 'major') bumpVersion(command);
	else if (command === 'set') setVersion(value, buildTrain);
	else if (command === 'train-set') setBuildTrain(value);
	else if (command === 'sync') syncVersion();
	else if (command === 'check') checkVersion();
	else if (command === 'prompt') await promptForVersion();
	else throw new Error(`未知命令：${command}`);
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
	main().catch((error) => {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	});
}
