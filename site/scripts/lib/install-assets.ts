import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

/** Apply the theme's installation metadata to the public copy, never the supplied icon directory. */
export async function prepareInstallAssets(output: string) {
	const template = new URL('../../static/favicon/', import.meta.url);
	for (const name of ['site.webmanifest', 'phone.webp', 'wide.webp']) {
		fs.copyFileSync(new URL(name, template), path.join(output, name));
	}
	const large = 'android-chrome-512x512.png';
	const source = fs.readFileSync(path.join(output, large));
	const image = sharp(source);
	const { width, height } = await image.metadata();
	if (!width || !height || Math.min(width, height) < 512)
		throw new Error('安装图标需要至少 512×512 像素');
	if (width !== 512 || height !== 512)
		await image.clone().resize(512, 512).png().toFile(path.join(output, large));
	const small = path.join(output, 'android-chrome-192x192.png');
	const smallMeta = fs.existsSync(small) ? await sharp(small).metadata() : null;
	if (smallMeta?.width !== 192 || smallMeta.height !== 192)
		await image.clone().resize(192, 192).png().toFile(small);
	const apple = path.join(output, 'apple-touch-icon.png');
	const meta = fs.existsSync(apple) ? await sharp(apple).metadata() : null;
	if (meta?.width !== 180 || meta.height !== 180 || meta.hasAlpha) {
		await image.clone().resize(180, 180).flatten({ background: '#fff' }).png().toFile(apple);
	}
	const mask = path.join(output, 'maskable-512.png');
	if (!fs.existsSync(mask)) {
		const bundled = fs.readFileSync(new URL(large, template));
		if (fs.readFileSync(path.join(output, large)).equals(bundled)) {
			fs.copyFileSync(new URL('maskable-512.png', template), mask);
		} else {
			// A square inside the 80% safe circle also protects marks with filled corners.
			await image
				.clone()
				.resize(288, 288, { fit: 'contain', background: '#fff' })
				.flatten({ background: '#fff' })
				.extend({ top: 112, bottom: 112, left: 112, right: 112, background: '#fff' })
				.png()
				.toFile(mask);
		}
	}
}
