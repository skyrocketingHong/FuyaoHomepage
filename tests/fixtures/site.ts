import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const siteRoot = fileURLToPath(new URL('../../site/', import.meta.url));

export function readSiteFile(relativePath: string): string {
	return fs.readFileSync(path.join(siteRoot, relativePath), 'utf8');
}
