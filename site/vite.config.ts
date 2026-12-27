import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import blogWatcher from './src/lib/plugins/vite-plugin-blog-watcher';
import { formatVersionDisplay, readVersionManifest } from './scripts/update-version.ts';
import { Temporal } from './src/lib/utils/datetime/temporal.ts';

import { resolveGlass } from './src/lib/utils/effect/glassConfig.ts';

const versionManifest = readVersionManifest();
const buildContextPath = path.resolve('.fuyao/build-context.json');

if (!fs.existsSync(buildContextPath)) {
	throw new Error('缺少 .fuyao/build-context.json，请先运行 npm run inputs:prepare');
}

const buildContext = JSON.parse(fs.readFileSync(buildContextPath, 'utf8')) as {
	siteConfigFile: string;
	inputMetadataFile: string;
	albumPublicBase: string;
};
const publicConfig = JSON.parse(fs.readFileSync(buildContext.siteConfigFile, 'utf8'));

// Both prepare modes point at the validated snapshot. Never expose its other metadata.
const glass = resolveGlass(
	JSON.parse(fs.readFileSync(buildContext.inputMetadataFile, 'utf8')).themeConfig?.glass
);

export default defineConfig({
	plugins: [blogWatcher(), tailwindcss(), sveltekit()],
	ssr: {
		noExternal: ['@icons-pack/svelte-simple-icons']
	},
	define: {
		__FUYAO_GLASS__: JSON.stringify(glass),
		__FUYAO_PUBLIC_CONFIG__: JSON.stringify(publicConfig),
		__FUYAO_ALBUM_PUBLIC_BASE__: JSON.stringify(buildContext.albumPublicBase),
		__APP_VERSION__: JSON.stringify(versionManifest.version),
		__BUILD_TIME__: JSON.stringify(Temporal.Now.instant().toString({ fractionalSecondDigits: 3 })),
		__BUILD_NUMBER__: JSON.stringify(versionManifest.build),
		__APP_VERSION_DISPLAY__: JSON.stringify(
			formatVersionDisplay(
				versionManifest.version,
				versionManifest.buildTrain,
				versionManifest.build,
				versionManifest.betaFrom !== undefined
			)
		)
	}
});
