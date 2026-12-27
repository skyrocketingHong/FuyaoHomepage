<p align="center">
  English | <a href="README_ZH.md">简体中文</a>
</p>

<p align="center">
  <img src="https://fuyaoskyrocket.ing/favicon/android-chrome-512x512.png" alt="Fuyao Homepage icon" width="128">
</p>

<h1 align="center">Fuyao Homepage</h1>

<p align="center">
  A static personal homepage and content site built with SvelteKit, Svelte 5, and TypeScript.
</p>

<p align="center">
  <a href="https://github.com/skyrocketingHong/FuyaoHomepage/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/skyrocketingHong/FuyaoHomepage/ci.yml?branch=main&amp;label=CI" alt="CI status"></a>
  <img src="https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&amp;logoColor=white" alt="Svelte 5">
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&amp;logoColor=white" alt="Node.js 22 or later">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-blue" alt="AGPL-3.0-only license"></a>
</p>

Fuyao Homepage is a static personal website with six sections: home, blog, travel footprint, photo albums, friend links, and support. It supports English and Simplified Chinese, light and dark themes, and separate desktop and mobile layouts.

This repository only holds the source code, sample configs, and demo content, so you can run or build it locally without any personal data. The site works on its own as plain static files and also serves as the first theme (`fuyao-homepage`) for [FuyaoManager](https://github.com/skyrocketingHong/FuyaoManager).

## Features

- **Six pages**: Home profile, Markdown blog, travel footprint map, photo albums, friend links, and support page, with navigation tailored for desktop and mobile.
- **Responsive navigation** works with the keyboard. Press Alt+Shift+B or use the sidebar button to switch to an icon rail. The browser remembers your choice and folds the sidebar temporarily on narrow screens. On phones, open the current page’s contents or filters from the header. The bottom bar hides while the drawer is open. Back closes the drawer first.
- **Install Fuyao** from a supported browser to open it in a standalone window. Phone navigation folds while scrolling. Articles link to the previous and next posts in publication order, wrapping at both ends. Cached public pages can reopen offline. Maps, external media and live data still need a connection.
- **Themes, languages, and backgrounds**: Light and dark themes, English and Simplified Chinese with smooth transitions, plus four background modes (flowing gradient, Hong Kong MTR mosaic, Bing daily wallpaper, and solid color).
- **Liquid glass** supports separate light and dark materials, adaptive tint and rim refraction. SVG or a shared WebGL2 renderer handles readable backgrounds, live overlays use native blur, and reduced transparency selects solid surfaces.
- **Markdown blog**: Generates post lists, categories, tags, full-text search, table of contents, syntax highlighting, KaTeX math, RSS, and Sitemap from Markdown files.
- **Photo albums**: Reads photo EXIF metadata, generates WebP thumbnails and yearly indexes, and serves originals and thumbnails from a separate media path.
- **Travel footprint**: Displays visited cities and places on AMap with list views, place search, and YAML data helpers.
- **Travel timeline**. Browse published trips by year and city and follow links to photos, places and articles. Saved places remain searchable when the map fails.
- **Contributions**. Copy links, save QR codes and open a channel from its wallet card. Site owners configure channels in FuyaoManager.
- **Optional external stats**: Shows GitHub repositories, visitor stats, and WakaTime coding activity through public proxy URLs so API tokens never reach the browser.
- **Code and content separation**: Production configs, articles, albums, and favicons stay outside the repository and are validated before the static site is built.

## Requirements

- Node.js 22 or later and npm
- A modern browser with WebGL2, CSS Mask, and `backdrop-filter` support (effects degrade gracefully on older browsers)
- Any static file host for deployment (no database or server runtime required; optional Linux systemd and Caddy templates are included)

## Quick Start

Run all commands from the repository root:

```bash
git clone https://github.com/skyrocketingHong/FuyaoHomepage.git
cd FuyaoHomepage
npm ci
npm run dev
```

The dev server boots with the sample configs in `site/config/` and demo content in `site/fixtures/content/`. Open the local URL shown by Vite.

To build and preview the demo site locally:

```bash
npm run build
npm run preview
```

Static files are written to `site/build/`.

## Configuration and Deployment

Development and CI run on the built-in sample configs and demo content. Do not put personal data into `site/config/*.example.yaml` or `site/fixtures/content/`.

To build your own site, keep your real files outside the repository and point three environment variables at them:

| Variable             | Contents                                         |
| :------------------- | :----------------------------------------------- |
| `FUYAO_CONFIG_ROOT`  | Directory holding `site.yaml` and `content.yaml` |
| `FUYAO_CONTENT_ROOT` | Directory holding posts, YAML data, and albums   |
| `FUYAO_FAVICON_ROOT` | Directory holding site favicons                  |

Then run `npm run build:production`. Everything in `site.yaml` is sent to the browser, so keep API tokens, passwords, and private keys out of it and put services such as Cloudflare or WakaTime behind your own proxy.

The build outputs static files to `site/build/` that can be served by any static host. For full config schemas, photo import, Caddy and systemd templates, low-memory content publishing, rollback, and FuyaoManager integration, see [CONFIGURATION.md](./CONFIGURATION.md).

## Commands

| Command                    | Purpose                                                  |
| :------------------------- | :------------------------------------------------------- |
| `npm run version:check`    | Verify the product version, build baseline and manifests |
| `npm run dev`              | Start the local dev server with demo data                |
| `npm run build`            | Build and verify the demo site                           |
| `npm run build:production` | Build from external production inputs and check output   |
| `npm run preview`          | Preview the built static site locally                    |
| `npm run check`            | Run Svelte and TypeScript type checks                    |
| `npm run lint`             | Check formatting with Prettier and lint with ESLint      |
| `npm run format`           | Format files with Prettier                               |
| `npm test`                 | Run the Node.js test suite                               |
| `npm run gen-album:import` | Import photos and generate thumbnails and metadata       |
| `npm run audit:privacy`    | Scan working and staged files for leaked secrets         |

Before pushing changes, run the same checks as CI: `npm run audit:privacy`, `npm run contracts:check`, `npm run check`, `npm run lint`, `npm test`, and `npm run build`.

## Tech Stack

| Area               | Tools                                                                                |
| :----------------- | :----------------------------------------------------------------------------------- |
| Framework          | SvelteKit, Svelte 5, Vite                                                            |
| Language           | TypeScript                                                                           |
| Styling and icons  | Tailwind CSS 4, Lucide, Simple Icons                                                 |
| Content and search | Unified, Remark, Rehype, Gray Matter, KaTeX, Highlight.js, Fuse.js                   |
| Images             | Sharp, Exifr                                                                         |
| Output and tooling | `@sveltejs/adapter-static`, AJV, Svelte Check, ESLint, Prettier, Node.js Test Runner |

## Architecture

```mermaid
flowchart LR
  Source["Public source (site/)"] --> Prep["prepare-build-inputs"]
  External["External inputs (config, content, favicon)"] --> Prep
  Prep --> Snapshot["Read-only snapshot (site/.fuyao/)"]
  Snapshot --> Build["SvelteKit static build"]
  Build --> Output["Static output (site/build/)"]
  Media["External album media"] -. "Served directly" .-> Caddy["/media/albums/*"]
```

Source code and personal content stay separate. Each build assembles a read-only input snapshot under `site/.fuyao/` before running SvelteKit, so building never modifies your original content directory, and rolling back a release never touches your posts or photos. When used inside [FuyaoManager](https://github.com/skyrocketingHong/FuyaoManager), the platform drives builds through the shared theme contracts in `contracts/theme/`.

## Project Structure

```text
├── contracts/theme/        # Theme contracts synced from FuyaoManager
├── deploy/                 # Optional systemd and Caddy templates
├── scripts/                # Contract sync and verification scripts
├── site/                   # Main SvelteKit workspace and theme root
│   ├── config/             # Sample YAML configs for development
│   ├── fixtures/content/   # Demo posts, site data, and albums
│   ├── scripts/            # Build, album, validation, and deploy scripts
│   ├── src/lib/            # Components, config loaders, styles, and i18n
│   ├── src/routes/         # SvelteKit pages and routes
│   └── static/             # Fonts, favicons, and static assets
└── tests/
    ├── fixtures/           # Shared test fixtures and helpers
    └── site/               # Automated tests mirroring site/
```

## Documentation

| Document                                                 | Contents                                                                 |
| :------------------------------------------------------- | :----------------------------------------------------------------------- |
| [CONFIGURATION.md](./CONFIGURATION.md)                   | Config schema, environment variables, photo import, deploy, and rollback |
| [CHANGELOG.md](./CHANGELOG.md)                           | Release history                                                          |
| [contracts/theme/README.md](./contracts/theme/README.md) | Theme contract specification (synced copy from FuyaoManager)             |

## Acknowledgements

- Material, sampling and refraction adapted from [Glasswork](https://github.com/kubai087/glasswork/tree/4f0b6744b898b3a9b98fbd913ab24fdb83c53162) by Kubai087 under the [MIT license](site/static/licenses/glasswork.txt).
- [imyan.ren](https://github.com/Yanren1225/imyan.ren) for early visual and interaction inspiration.
- [hongkong-mtr-mosaic](https://github.com/sayidhe/hongkong-mtr-mosaic) for inspiring the Hong Kong MTR mosaic background.
- [MTR-Sung](https://github.com/wobebebe/MTR-Sung) for the MTR-inspired typeface reference.

## License

Licensed under the [GNU Affero General Public License v3.0 only](./LICENSE) (`AGPL-3.0-only`). If you run a modified version over a network, you must make the corresponding source code available under AGPL-3.0.

## AI-Assisted Development

This project was developed with assistance from generative AI.

[![Vibe PR](https://raw.githubusercontent.com/fenxer/llm-things/main/stickers/vibe-pr.svg)](https://github.com/fenxer/llm-things/blob/main/stickers/vibe-pr.svg)
