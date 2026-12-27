English | [简体中文](./CONFIGURATION_ZH.md)

# Configuration and Deployment

## 1. Data Boundaries

| Layer                     | Authoritative source                             | Stored in public repository | Included in browser artifacts                        |
| :------------------------ | :----------------------------------------------- | :-------------------------- | :--------------------------------------------------- |
| Public source             | GitHub `main`                                    | Yes                         | According to frontend bundling rules                 |
| Public site configuration | `shared/config/site.yaml`                        | Only `site.example.yaml`    | Schema-allowlisted fields only                       |
| Public root assets        | `shared/legacy/root-assets/favicon/`             | No                          | Copied to `/favicon/`                                |
| Private content           | `shared/content/`                                | No                          | Generated pages, public indexes, and media URLs only |
| Server secrets            | `shared/secrets/secrets.env` or a secret manager | No                          | No                                                   |

Treat every `VITE_*` value as browser-visible. Fuyao Homepage no longer uses `VITE_*` for site configuration, content paths, or secrets.

Development and CI use `site/config/*.example.yaml` and the public demo content in `site/fixtures/content/`. Production builds read configuration, content, and favicons from external directories.

Provide a PNG at least 512 pixels on each side as `android-chrome-512x512.png` in the favicon directory. Full builds and content updates normalize the public copy, preserve a supplied 512×512 `maskable-512.png` or generate one, and publish the theme’s installation manifest and screenshots from `site/static/favicon/`. Source files stay untouched. The service worker uses network-first HTML and falls back to an existing copy after four seconds. It skips private responses, APIs and video. Use HTTPS or localhost to enable installation and caching.

## 2. Server Layout

The `/srv/fuyao` tree below is the example root used by this repository's deployment templates. It is not created automatically after checkout and is not required by SvelteKit. A server administrator must create it. When using another root, update the relevant `FUYAO_*` variables and every matching path in the systemd and Caddy configuration.

```text
/srv/fuyao/
├── shared/
│   ├── config/
│   │   ├── site.yaml
│   │   └── content.yaml
│   ├── secrets/
│   │   └── secrets.env
│   ├── legacy/
│   │   └── root-assets/
│   │       └── favicon/
│   └── content/
│       ├── posts/
│       ├── data/
│       └── albums/
│           ├── photos/
│           ├── thumbnails/
│           └── metadata/
├── tooling/
│   ├── releases/<tooling-id>/
│   └── current -> releases/<tooling-id>
├── releases/<release-id>/
└── current -> releases/<release-id>
```

- Treat `shared` as the persistent source of truth for configuration and content, and back it up independently.
- Keep each `release` read-only and free of symbolic links into `shared`.
- Configure the web server to map `/media/albums/photos/` and `/media/albums/thumbnails/` to persistent media directories.
- Never apply `rsync --delete`, recursive cleanup, or release deletion to `shared`.

## 3. Public Site Configuration

Use [site/config/site.example.yaml](./site/config/site.example.yaml) as the field template. The current `schemaVersion` is `1`.

- `site`: site name, canonical URL, operating dates, and default locale
- `profile`: public name, birth date, optional public email, avatar, bilingual roles, and quotes
- `repository`: public repository name, URL, and owner
- `seo`: author, description, keywords, and optional Twitter ID
- `services.wallpaper.apiUrl`: the daily wallpaper image endpoint. The default endpoint, `https://api.imyan.ren/bing/wallpaper`, returns raw `image/jpeg` data rather than a text URL, so the frontend must not parse the response as text. Desktop, tablet, and landscape layouts use the default `1920×1080` image. Portrait mobile layouts narrower than `768px` add `type=mini` with `URL.searchParams` and request a `768×1366` image.
- `services.wallpaper.metadataApiUrl`: an optional JSON endpoint for metadata belonging to the same daily image. The background-information view preserves existing query parameters, sets `mkt` from the active locale, validates safe HTTP(S) image/copyright links, and displays only returned title, date, copyright, and source-link fields. The default image endpoint provides no metadata, so leave this unset unless the configured response describes the current wallpaper; metadata failure never blocks the original image.
- `services.wallpaper.defaultUrl`: a local or remote fallback image used only when the Bing endpoint fails. It is not the primary daily image. If this fallback also fails, the page uses the global solid theme background.
- `services.amap`: browser key, security code, and optional proxy address; configure an origin allowlist and minimum permissions.
- `services.*ProxyUrl`: public analytics and coding-activity proxy URLs with no embedded secrets.

Production validation rejects unknown or duplicate fields, incorrect types, invalid URLs, invalid dates, invalid email addresses, unsupported locale codes, secret fields, empty required values, and example placeholders.

For AMap production deployments, set `services.amap.browserKey` to a Web JS API key and `services.amap.serviceHost` to `https://<site-domain>/_AMapService`. Keep the matching security code in Caddy's service environment as `FUYAO_AMAP_SECURITY_CODE`; omit `services.amap.securityCode` when using the proxy. The Caddy template strips the prefix once, forwards map styles to `webapi.amap.com`, vector maps to `fmap01.amap.com`, and other requests to `restapi.amap.com`. Add the actual site domain to the key's domain allowlist in the AMap console, including after a domain migration. Forward the browser's real `Referer`; `Referrer-Policy` is a response policy, not a required request header. Validate and reload Caddy after updating its configuration.

The footprint map uses AMap's default markers, cluster presentation, information windows, toolbar, and scale. The native logo and attribution are extracted for display in the site layout, with the map's duplicate hidden. Camera movement uses the SDK's interruptible nonlinear transitions; reduced-motion preferences disable camera animation.

Coding statistics use two optional public endpoints: `codingActivityProxyUrl` returns daily activity, while `codingLanguagesProxyUrl` returns the aggregate seven-day language distribution. The daily endpoint must preserve real per-day language seconds:

```json
{
	"data": [
		{
			"range": { "date": "2026-07-28", "text": "Today" },
			"grand_total": { "hours": 1, "minutes": 30, "total_seconds": 5400, "text": "1 hr 30 mins" },
			"languages": [
				{ "name": "Svelte", "total_seconds": 3600, "percent": 66.67, "color": "#ff3e00" },
				{ "name": "TypeScript", "total_seconds": 1800, "percent": 33.33, "color": "#3178c6" }
			]
		}
	]
}
```

- Map `languages[].total_seconds` and `percent` directly from each WakaTime daily summary. Do not copy the seven-day aggregate percentages into every day.
- When only daily `grand_total` values are available, the frontend renders neutral daily bars and displays the seven-day distribution from `codingLanguagesProxyUrl` in a separate segmented bar.
- `color` accepts valid hexadecimal colors only. When it is missing, the frontend uses its built-in language color and then falls back to a neutral “Other” category.
- Keep the WakaTime API key only in the proxy service's secret store. Neither browser URL may contain keys or signed parameters.

### Same-origin public data cache

Set `services.githubProxyUrl` to `https://<site-domain>/api/github/repos`; it serves up to six recently updated public repositories from the official GitHub REST API. Without a proxy, development uses the official API directly. The obsolete third-party pinned-repository service is not used. Keep the other public URLs at `/api/stats/cloudflare`, `/api/stats/wakatime/activity`, and `/api/stats/wakatime/languages` on the same site.

The standalone Python standard-library service at `site/scripts/serve-public-data.py` listens only on `127.0.0.1:3191`. Create `/srv/fuyao/shared/config/public-data.json` with mode `0600`, using the real upstream URLs in this structure:

```json
{
	"routes": {
		"/api/github/repos": "https://api.github.com/users/<owner>/repos?sort=updated&per_page=6",
		"/api/stats/cloudflare": "https://<analytics-worker>/",
		"/api/stats/wakatime/activity": "https://wakatime.com/<private-activity-path>",
		"/api/stats/wakatime/languages": "https://wakatime.com/<private-languages-path>"
	},
	"ttlSeconds": 300,
	"staleMaxSeconds": 86400,
	"cooldownSeconds": 30
}
```

Private upstream URLs are supplied through systemd `LoadCredential`; only public payloads enter `/srv/fuyao/cache/public-data`. The service validates responses, uses a six-second upstream network timeout and a 2 MiB response limit, coalesces refreshes, persists successful responses, and serves valid stale data immediately while refreshing in the background. Failures preserve the last valid result for at most 24 hours. `X-Data-Cache` and `X-Data-Updated-At` identify cache state and acquisition time. Unknown paths and client-supplied upstream URLs are rejected.

```bash
sudo install -d -m 0755 /srv/fuyao/services/public-data
sudo install -m 0644 site/scripts/serve-public-data.py /srv/fuyao/services/public-data/
sudo install -d -o caddy -g caddy -m 0700 /srv/fuyao/cache/public-data
sudo install -m 0644 deploy/systemd/fuyao-public-data.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now fuyao-public-data.service
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Merge the Caddy template's API handlers before enabling the browser URLs. A healthy API returns JSON and an `X-Data-Cache` header; a cold upstream failure returns 503 rather than fabricated data. On an installation failure, inspect `systemctl status fuyao-public-data` and restore the previous Caddy configuration before disabling the service. The browser additionally uses an eight-second request deadline, one retry for transient failures, five-minute successful-response caching, and a 24-hour fallback limit. Invalid data never replaces a successful cache; optional language summaries do not block daily activity.

Caddy serves `.webmanifest` as `application/manifest+json` instead of SPA HTML. Its default `Cache-Control: no-cache, no-transform` prevents Cloudflare's automatic beacon injection, as described in the [Cloudflare FAQ](https://developers.cloudflare.com/web-analytics/faq/); existing explicit cache policies are preserved. Service Worker navigation and dynamic API requests pass directly to the browser, and network failures are not rewritten as HTTP 408. Browser lazy-loading notices and extension logs are not application failures.

## 4. Content-Path Mapping

Use [site/config/content.example.yaml](./site/config/content.example.yaml) as the template. Every value under `paths` is relative to `FUYAO_CONTENT_ROOT`; absolute paths are not allowed. The build resolves each path with `realpath` and rejects symbolic links or paths that escape the content root.

Album media uses `external` mode. Metadata enters the build snapshot, while originals and thumbnails remain outside the Git repository and release.

## 5. Server Variables and Secrets

`site/.env.example` lists only routine, non-secret deployment parameters. Production builds, deployments, migrations, and content services support the following external variables:

| Variable                      | Required for                                     | Purpose                                                                      |
| :---------------------------- | :----------------------------------------------- | :--------------------------------------------------------------------------- |
| `FUYAO_CONFIG_ROOT`           | Production build, deployment                     | Directory containing external `site.yaml` and `content.yaml`                 |
| `FUYAO_CONTENT_ROOT`          | Production build, migration, content preparation | Persistent external content root                                             |
| `FUYAO_FAVICON_ROOT`          | Production build, deployment                     | Persistent external favicon directory                                        |
| `FUYAO_SHARED_ROOT`           | Deployment                                       | Persistent root containing configuration, content, and secrets               |
| `FUYAO_RELEASE_ROOT`          | Deployment                                       | Directory containing independent releases                                    |
| `FUYAO_CURRENT_LINK`          | Deployment                                       | Symbolic link to the active release                                          |
| `FUYAO_DEPLOY_LOCK`           | Optional                                         | Build and deployment mutex path                                              |
| `FUYAO_SECRETS_FILE`          | Optional                                         | Secret values that final artifact scanning must reject                       |
| `FUYAO_REPOSITORY_URL`        | Deployment without a local source root           | Public source repository URL                                                 |
| `FUYAO_SOURCE_ROOT`           | Optional                                         | Existing repository root containing `site/`, avoiding a fresh clone          |
| `FUYAO_RELEASE_KEEP`          | Optional                                         | Number of successful releases to retain; default `5`                         |
| `FUYAO_HEALTHCHECK_URL`       | Optional                                         | Site URL used to validate `release.json` after switching                     |
| `FUYAO_POSTS_WATCH_DIR`       | Content watcher                                  | Article directory to watch                                                   |
| `FUYAO_DATA_WATCH_DIR`        | Content watcher                                  | YAML data directory to watch                                                 |
| `FUYAO_FAVICON_WATCH_DIR`     | Content watcher                                  | Persistent favicon directory to watch                                        |
| `FUYAO_STATIC_WATCH_DIRS`     | Content watcher                                  | Platform-delimited persistent static directories to watch                    |
| `FUYAO_ALBUM_PHOTOS_DIR`      | Album generation, content watcher                | Album-originals directory                                                    |
| `FUYAO_ALBUM_THUMBNAILS_DIR`  | Album generation, content preparation            | Album-thumbnail directory                                                    |
| `FUYAO_ALBUM_METADATA_DIR`    | Album generation, content preparation            | Album-index output directory                                                 |
| `FUYAO_ALBUM_COORD_TYPE`      | Optional                                         | Source EXIF coordinate system: `wgs84` or `gcj02`                            |
| `FUYAO_CONTENT_PENDING_FILE`  | Content preparation                              | Pending-deployment state file                                                |
| `FUYAO_WATCH_MODE`            | Optional                                         | Content-watcher mode: `content-only`, `prepare`, or `deploy`                 |
| `FUYAO_WATCH_DEBOUNCE_MS`     | Optional                                         | File-event debounce in milliseconds; default `5000`                          |
| `FUYAO_WATCH_RETRY_MS`        | Optional                                         | Initial retry delay after a failed publication; default `30000` milliseconds |
| `FUYAO_CONTENT_DEPLOY_SCRIPT` | Optional                                         | Preparation or deployment script invoked by the watcher                      |
| `FUYAO_LEGACY_ROOT`           | Content import                                   | Separate source tree containing the old `static/` directory                  |
| `FUYAO_MIGRATION_TYPES`       | Optional                                         | Comma-separated content types to migrate                                     |
| `FUYAO_MIGRATION_MANIFEST`    | Migration apply                                  | SHA-256 migration-manifest output path                                       |
| `FUYAO_PRIVACY_TERMS_FILE`    | Optional                                         | External privacy-term file, one term per line                                |

`FUYAO_SKIP_LOCK`, `FUYAO_SKIP_INSTALL`, `FUYAO_FAST_DEPLOY`, `FUYAO_DEPLOY_REASON`, and snapshot-related variables are passed internally by deployment and content scripts. They are not routine operator configuration.

The project does not use `.env.build`, `.env.dev`, or `.env.local`. Git continues to ignore every environment file except `.env.example`; do not stage them for release. Previously reviewed high-entropy demonstration values are suppressed only by SHA-256 fingerprints. Any new high-entropy value still fails the audit.

GitHub tokens, deployment tokens, private keys, passwords, and webhook secrets belong only in server-side secret management. Cloudflare API tokens and Zone IDs remain in a separate proxy service; this repository does not maintain Worker deployment configuration. WakaTime or analytics URLs containing non-public credentials must be placed behind a server-side proxy.

If a secret ever entered Git history, rotate or revoke it at the provider before using a dedicated history-rewriting tool to remove every reference. Deleting only the latest copy is insufficient. Run the audits again after rewriting:

```bash
npm run audit:privacy
npm run audit:history
```

List personal names, domains, email addresses, usernames, and coordinates in an external `FUYAO_PRIVACY_TERMS_FILE`, one term per line. The scanner reports matching file paths without printing the sensitive terms.

## 6. Build Modes

### 6.1 Development and CI

Run commands from the repository root. The root npm workspace installs dependencies together and forwards site commands to `site/`; the site build output is `site/build/`.

```bash
npm ci
npm run check
npm test
npm run build
```

These commands use `site/config/*.example.yaml` and `site/fixtures/content/`, copy the inputs to `site/.fuyao/build-inputs/current/`, generate indexes, and freeze the result as a read-only snapshot. Generated files are never written back to `site/static`.

### 6.2 Production

```bash
export FUYAO_CONFIG_ROOT=/srv/fuyao/shared/config
export FUYAO_CONTENT_ROOT=/srv/fuyao/shared/content
export FUYAO_FAVICON_ROOT=/srv/fuyao/shared/legacy/root-assets/favicon
export FUYAO_DEPLOY_LOCK="$PWD/site/.fuyao/production-build.lock"
npm run build:production
```

For a local build, point `FUYAO_DEPLOY_LOCK` to a temporary file inside the current workspace. The server deployment service continues to use `/srv/fuyao/deploy.lock`. Production mode rejects missing directories, sample configuration, and incompatible schemas. Public album metadata retains EXIF GPS coordinates, which become browser-readable JSON. The final build scans again for secrets and server-only absolute paths.

## 7. Atomic Deployment and Rollback

Production templates live in `deploy/systemd/` and `deploy/caddy/`. `npm run deploy` performs the following transaction:

1. Acquire the deployment lock.
2. Use the repository root in `FUYAO_SOURCE_ROOT`, or clone public `main` into a temporary directory when it is unset; install workspace dependencies from the root lockfile.
3. Run site operations from `site/`, read external configuration and content without modifying them, and prepare a build snapshot.
4. Run checks, tests, the production build, and artifact scanning.
5. Copy `site/build/` into a new `releases/<release-id>/` directory.
6. Atomically switch `current`, then run the optional health check.
7. Restore the old target if the health check fails; otherwise remove excess old releases according to the retention setting.

Rollback command:

```bash
node --experimental-strip-types site/scripts/deploy.ts --rollback=<release-id>
```

Rollback switches only the release pointer. It does not modify persistent content.

`npm run deploy:content` is the low-memory content transaction. It acquires the same deployment lock, scans albums when requested, validates all mutable public content, hard-links the active application release into a staging release, replaces `posts/`, `data/`, `albums/`, `favicon/`, RSS, and Sitemap, removes stale blog prerendered HTML, and atomically switches `current`. A failed validation or health check leaves or restores the previous release. Full code deployment remains responsible for rebuilding application bundles and restoring prerendered blog HTML.

## 8. Content Watching

Production uses `fuyao-content-watcher.service` in `content-only` mode to watch the authoritative content directories:

- Any article or attachment change under `/srv/fuyao/shared/content/posts/` schedules a content release.
- Image changes under `/srv/fuyao/shared/content/albums/photos/` import new root-level photos, rename and archive them by date, generate responsive WebP thumbnails and public EXIF metadata with GPS, then publish the updated album indexes.
- YAML changes under `/srv/fuyao/shared/content/data/` and files under `/srv/fuyao/shared/legacy/root-assets/favicon/` schedule the same atomic content release.
- Changes under the externally served `/srv/fuyao/shared/content/images/` and `/srv/fuyao/shared/content/wp-content/` trees schedule a release refresh without copying those persistent files into the release.
- A five-second debounce coalesces rapid events. Events received during processing remain queued rather than starting a concurrent operation.
- Pending reasons are persisted in `/srv/fuyao/shared/content/state/pending-deploy.json`; service restart resumes them, and successful publication removes only completed reasons. The watcher also journals queued and active reasons in the `.watcher.json` sidecar. Failed jobs, including deployment-lock conflicts, restore their reasons and retry with exponential backoff up to five times; exhausted jobs remain durable until another event, reload, or restart.

Upload `jpg`, `jpeg`, `png`, `heic`, `webp`, `tiff`, or `tif` files directly to the root of `albums/photos/`. Do not write manually to `thumbnails/` or `metadata/`.

`/srv/fuyao/tooling/current` contains the verified repository and workspace dependencies. The service uses `/srv/fuyao/tooling/current/site` as its working directory and runs site scripts through `/opt/fuyao/node/bin/node`. Update tooling after releasing new code. Content changes neither clone the repository nor run Vite.

Before enabling `content-only` for the first time, perform one full code release with this version. That bootstrap installs the `200.html` SPA fallback, Service Worker bypass rules, and browser release polling into the active application bundle. Subsequent content events do not require a full build.

The Caddy template tries an existing prerendered blog `index.html` first and otherwise serves `200.html`. Content releases intentionally remove stale blog HTML so new and modified articles render from current Markdown and JSON. Full code releases retain prerendered HTML. Caddy sends browser and CDN `no-store` headers for mutable content, persistent `images/` and `wp-content/`, and external album media; the Service Worker bypasses those paths. Open pages poll `/release.json` every 30 seconds and reload after an atomic switch.

```bash
systemctl reload fuyao-content-watcher.service
systemctl kill -s SIGUSR2 fuyao-content-watcher.service
journalctl -u fuyao-content-watcher.service -f
```

- `reload`: manually schedule and publish an article content release.
- `SIGUSR2`: manually scan albums and publish updated content.
- `journalctl`: follow preparation, validation, atomic switching, and recovery output.

After completing the bootstrap code release and installing updated tooling, merge `deploy/caddy/FuyaoHomepage.caddy.example` into the active site configuration, validate and reload Caddy, then replace and restart the watcher unit:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
sudo install -m 0644 deploy/systemd/fuyao-content-watcher.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now fuyao-content-watcher.service
```

## 9. Import Existing Content

Point `FUYAO_LEGACY_ROOT` at a separate source directory containing the old `static/posts/`, `static/data/`, or `static/albums/` layout. Back up the destination content directory before importing. The following example previews posts and footprints. Omitting `FUYAO_MIGRATION_TYPES` selects all six types: `posts`, `footprints`, `friends`, `payments`, `social-links`, and `albums`.

```bash
export FUYAO_LEGACY_ROOT=/srv/fuyao/migration-source
export FUYAO_CONTENT_ROOT=/srv/fuyao/shared/content
export FUYAO_MIGRATION_TYPES=posts,footprints
npm run content:migrate:plan
```

The preview reports the file count and total bytes without copying files. After checking those totals, set a new manifest path in the same shell and run the import:

```bash
export FUYAO_MIGRATION_MANIFEST="/srv/fuyao/shared/backups/content-$(date +%Y%m%d-%H%M%S).json"
npm run content:migrate:apply
```

The importer preserves the source files, verifies each copy with SHA-256, and stops if a destination file has different content. On success, the JSON manifest records the source and destination paths, file count, total bytes, and per-file digests. Run the production build in section 6 to verify the imported content.

## 10. Version and Build Train

`site/version.json` is the authoritative source for the annual SemVer and build baseline. A stable `27.0.0` displays as `27`. Prerelease and metadata suffixes keep the full version. Run `build:bump` once per development batch. It records the last release serial in `betaFrom`. After `4D126`, the next three Beta builds are `4D9126`, `4D9127` and `4D9128`. A patch release then uses `4D128`, while a minor release uses `4E3`.

The train suffix follows the minor version (0 = A, 25 = Z, 26 = AA). A patch preserves the serial progression even if the previous release used a legacy suffix. Only a new annual version advances the numeric generation. Compare the last published tag with the source baseline before promotion. Both `version:check` and `lint` reject a mismatched suffix.

```bash
npm run version:show
npm run build:bump
npm run version:check
```

Checks, tests and rebuilds reuse the same build. For release, run `npm run version:set -- Y.M.P` on the final Beta source to synchronize the site package, `theme.json` and `packages['site']` in the root lockfile. Reserve `build:set` for correcting the unmarked development serial and `train:set` for correcting the train.

## 11. Theme Contracts and the Management Platform

The management platform (FuyaoManager) lives in its own repository and
registers this project's `site/` as an external theme; its environment
variables (`FUYAO_ADMIN_*`) are documented there. This repository consumes
the theme contracts through the generated copy under `contracts/theme`
(maintained by `scripts/sync-theme-contracts.ts`, recorded in
`contracts/theme/PROVENANCE.json`). Theme builds resolve the contracts from
`FUYAO_THEME_CONTRACTS` when the platform sets it, otherwise from the
repository copy; a missing or broken contract directory fails the build.

```bash
node --experimental-strip-types scripts/sync-theme-contracts.ts --source /path/to/FuyaoManager/contracts/theme
npm run contracts:check   # verify the copy against PROVENANCE digests (CI)
```

### Liquid glass

In the FuyaoManager site workspace, open Deployments → Theme and select a version with glass support. An empty object `{}` keeps the Fuyao defaults. Start from a preset and override individual values. This example applies frosted glass with a custom light blur radius and dark tint strength.

```json
{ "glass": { "preset": "frosted", "light": { "blur": 18 }, "dark": { "opacity": 0.85 } } }
```

`opacity` is a multiplier, with 1 representing 100%. Hold or right-click the theme button, or focus it and press Alt + Down Arrow, to adjust either mode in this browser. Restore site default clears only that mode's override. For legibility the renderer may increase the strength or fall back to a safe tint. Pure white is mapped to a cool off-white and dispersion stays at zero.

Previews and releases both use the frozen `themeConfig.glass`. See [glassConfig.ts](site/src/lib/utils/effect/glassConfig.ts) for fields, ranges and presets. After changing parameters, run `node scripts/generate-glass-schema.ts` from the repository root to regenerate the [theme configuration schema](site/theme.config.schema.json) and `npm test` to verify consistency.

## 12. Albums, trips and contributions

For managed builds, select and save content sources in FuyaoManager and review the private preview. Trips share the footprint document. Photo and article references resolve to public paths when inputs are frozen. Unpublished trips, hidden photos, draft articles and missing references are excluded. Older sites with no trips retain the map and albums.

Managed photos use copies prepared for publication. Album dates and links use UTC. A raw library can contain precise coordinates, device metadata and private trips. Keep it outside the static site and public media roots. Standalone builds stop if they detect unprocessed management fields.

The contribution page reads `data/payments.yaml`. Existing `name`, `url`, `icon` and `color` values remain supported. Optional `nameZh` and `nameEn` provide localized names. Choose `qr` or `both` for `mode`. New public configurations exclude disabled channels. Verify QR codes with test data and keep real payment settings out of Git.
