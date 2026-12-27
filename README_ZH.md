<p align="center">
  <a href="README.md">English</a> | 简体中文
</p>

<p align="center">
  <img src="https://fuyaoskyrocket.ing/favicon/android-chrome-512x512.png" alt="Fuyao Homepage 图标" width="128">
</p>

<h1 align="center">Fuyao Homepage</h1>

<p align="center">
  基于 SvelteKit、Svelte 5 和 TypeScript 的静态个人主页与内容站点。
</p>

<p align="center">
  <a href="https://github.com/skyrocketingHong/FuyaoHomepage/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/skyrocketingHong/FuyaoHomepage/ci.yml?branch=main&amp;label=CI" alt="CI 状态"></a>
  <img src="https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&amp;logoColor=white" alt="Svelte 5">
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&amp;logoColor=white" alt="Node.js 22 或更高版本">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-blue" alt="AGPL-3.0-only 许可证"></a>
</p>

Fuyao Homepage 是一个静态个人站点，包含首页、博客、足迹、相册、友链和赞赏六个页面，支持中英文切换、浅色和深色主题，以及桌面端和移动端两套布局。

本仓库只保留源码、配置样例和演示数据，克隆下来不用准备个人资料就能直接运行和构建。站点既可以作为纯静态网站独立部署，也同时作为 [FuyaoManager](https://github.com/skyrocketingHong/FuyaoManager) 的首个主题（`fuyao-homepage`）使用。

## 功能特点

- **六个页面**：首页简介、Markdown 博客、旅行足迹地图、摄影相册、友链和赞赏页，桌面端和移动端分别适配导航与布局。
- **响应式导航**：桌面按 Alt+Shift+B 或点击侧栏按钮可切换到图标栏。浏览器记住手动选择，窗口变窄时自动收起。手机从顶栏打开当前页面的目录或筛选，底栏随之隐藏，返回时优先关闭抽屉。
- 在支持的浏览器中**添加到主屏**，即可在独立窗口打开网站。手机导航随滚动收起，文章按发布时间排序，支持上一篇、下一篇和首尾循环。断网时可重新打开已缓存的公开页面，地图、外部媒体和实时数据仍需联网。
- **主题、语言与背景**：支持浅色和深色主题、中英文平滑切换，提供流动渐变、港铁马赛克、Bing 每日壁纸和纯色四种背景。
- **液态玻璃界面**支持浅深色独立调节、背景自适应与边缘折射。可采样背景支持 SVG 或共享 WebGL2 渲染，实时内容使用浏览器原生模糊，减少透明度时切换为实色。
- **Markdown 博客**：直接从 Markdown 文件生成文章列表、分类、标签、全文搜索、目录、代码高亮、KaTeX 数学公式、RSS 和 Sitemap。
- **相册整理**：自动读取照片 EXIF 信息、生成 WebP 缩略图和年度索引，原图和缩略图走独立媒体路径提供访问。
- **足迹地图**：基于高德地图展示去过的城市和地点，支持列表切换、地点搜索和 YAML 数据辅助生成。
- **旅行时间线**按年份和城市浏览公开行程，照片、地点和游记可以互相跳转。地图无法连接时仍能查找已保存的地点。
- **赞赏**沿用钱包卡片，支持复制链接、保存二维码和主动打开渠道。渠道由站点所有者在 FuyaoManager 中管理。
- **可选统计卡片**：通过公开代理地址展示 GitHub 仓库、访问统计和 WakaTime 编程时长，不把 API Token 暴露到浏览器端。
- **代码与内容分离**：正式站点的配置、文章、相册和图标都放在仓库外，构建前会自动校验配置与数据，再输出静态文件。

## 环境要求

- Node.js 22 或更高版本，以及 npm
- 支持 WebGL2、CSS Mask 和 `backdrop-filter` 的现代浏览器（不支持的效果会自动降级）
- 任意静态托管环境即可运行构建产物，不需要数据库或服务端常驻进程（仓库另附可选的 Linux systemd 和 Caddy 模板）

## 快速开始

以下命令均在仓库根目录执行：

```bash
git clone https://github.com/skyrocketingHong/FuyaoHomepage.git
cd FuyaoHomepage
npm ci
npm run dev
```

开发服务器会自动读取 `site/config/` 中的样例配置和 `site/fixtures/content/` 中的演示内容，打开终端里 Vite 输出的本地地址即可预览。

本地构建并预览演示站点：

```bash
npm run build
npm run preview
```

静态构建产物会输出到 `site/build/`。

## 配置与部署

本地开发和 CI 默认使用仓库自带的样例配置和演示数据，请勿把真实个人内容写进 `site/config/*.example.yaml` 或 `site/fixtures/content/`。

构建自己的正式站点时，把真实文件放在仓库外，通过三个环境变量传入目录路径：

| 变量                 | 目录内容                           |
| :------------------- | :--------------------------------- |
| `FUYAO_CONFIG_ROOT`  | 存放 `site.yaml` 和 `content.yaml` |
| `FUYAO_CONTENT_ROOT` | 存放文章、YAML 数据和相册          |
| `FUYAO_FAVICON_ROOT` | 存放站点 favicon 图标              |

配置好后运行 `npm run build:production` 即可。`site.yaml` 中的内容会直接进入浏览器，不要在里面填写密钥、Token 或密码；Cloudflare、WakaTime 等接口凭据应放在你自己的代理服务端。

构建完成后，`site/build/` 里就是可直接托管的静态文件。仓库也附带了可选的 Caddy、systemd 模板和低内存内容发布脚本。完整的配置字段、照片导入、部署回滚以及配合 FuyaoManager 使用的方法，见 [CONFIGURATION_ZH.md](./CONFIGURATION_ZH.md)。

## 常用命令

| 命令                       | 用途                                     |
| :------------------------- | :--------------------------------------- |
| `npm run version:check`    | 校验产品版本、构建基线和派生清单         |
| `npm run dev`              | 用演示数据启动本地开发服务器             |
| `npm run build`            | 构建并校验演示站点                       |
| `npm run build:production` | 使用外部正式数据构建并检查产物           |
| `npm run preview`          | 本地预览已构建的静态站点                 |
| `npm run check`            | 运行 Svelte 和 TypeScript 类型检查       |
| `npm run lint`             | 用 Prettier 检查格式、用 ESLint 检查代码 |
| `npm run format`           | 用 Prettier 格式化项目文件               |
| `npm test`                 | 运行 Node.js 自动化测试                  |
| `npm run gen-album:import` | 导入照片并生成缩略图和相册元数据         |
| `npm run audit:privacy`    | 扫描工作区和暂存区，防止误提交隐私或密钥 |

提交代码前建议按 CI 顺序跑一遍检查：`npm run audit:privacy`、`npm run contracts:check`、`npm run check`、`npm run lint`、`npm test`、`npm run build`。

## 技术栈

| 领域       | 主要工具                                                                             |
| :--------- | :----------------------------------------------------------------------------------- |
| 应用框架   | SvelteKit、Svelte 5、Vite                                                            |
| 开发语言   | TypeScript                                                                           |
| 样式与图标 | Tailwind CSS 4、Lucide、Simple Icons                                                 |
| 内容与搜索 | Unified、Remark、Rehype、Gray Matter、KaTeX、Highlight.js、Fuse.js                   |
| 图片处理   | Sharp、Exifr                                                                         |
| 构建与工具 | `@sveltejs/adapter-static`、AJV、Svelte Check、ESLint、Prettier、Node.js Test Runner |

## 架构

```mermaid
flowchart LR
  Source["公开源码（site/）"] --> Prep["prepare-build-inputs"]
  External["外部输入（配置、内容、图标）"] --> Prep
  Prep --> Snapshot["只读输入快照（site/.fuyao/）"]
  Snapshot --> Build["SvelteKit 静态构建"]
  Build --> Output["静态产物（site/build/）"]
  Media["外部相册原图与缩略图"] -. "直接托管" .-> Caddy["/media/albums/*"]
```

源码和个人数据彼此独立。每次构建都会先把输入整理成 `site/.fuyao/` 下的只读快照，再交给 SvelteKit 生成静态页面，因此构建不会改动你的原始文章和照片，回滚代码版本也不会影响已有内容。接入 [FuyaoManager](https://github.com/skyrocketingHong/FuyaoManager) 时，平台通过 `contracts/theme/` 中的主题契约调度构建。

## 项目结构

```text
├── contracts/theme/        # 从 FuyaoManager 同步的主题契约
├── deploy/                 # 可选的 systemd 和 Caddy 部署模板
├── scripts/                # 主题契约同步与校验脚本
├── site/                   # SvelteKit 站点工作区，也是主题根目录
│   ├── config/             # 开发用 YAML 配置样例
│   ├── fixtures/content/   # 演示文章、站点数据和相册
│   ├── scripts/            # 构建、相册处理、校验与部署脚本
│   ├── src/lib/            # 组件、配置加载、样式和国际化文本
│   ├── src/routes/         # SvelteKit 页面与路由
│   └── static/             # 字体、favicon 等基础静态资源
└── tests/
    ├── fixtures/           # 测试共用夹具与辅助函数
    └── site/               # 对应 site/ 目录结构的自动化测试
```

## 相关文档

| 文档                                                           | 内容                                               |
| :------------------------------------------------------------- | :------------------------------------------------- |
| [CONFIGURATION_ZH.md](./CONFIGURATION_ZH.md)                   | 配置字段、环境变量、照片导入、服务器部署与回滚说明 |
| [CHANGELOG_ZH.md](./CHANGELOG_ZH.md)                           | 版本更新记录                                       |
| [contracts/theme/README_ZH.md](./contracts/theme/README_ZH.md) | 主题契约规范（同步自 FuyaoManager）                |

## 鸣谢

- 玻璃材质、采样和折射算法改编自 Kubai087 的 [Glasswork](https://github.com/kubai087/glasswork/tree/4f0b6744b898b3a9b98fbd913ab24fdb83c53162)，保留 [MIT 许可证](site/static/licenses/glasswork.txt)。
- [imyan.ren](https://github.com/Yanren1225/imyan.ren)：早期视觉与交互设计参考。
- [hongkong-mtr-mosaic](https://github.com/sayidhe/hongkong-mtr-mosaic)：港铁马赛克背景灵感来源。
- [MTR-Sung](https://github.com/wobebebe/MTR-Sung)：港铁风格字体参考。

## 许可证

本项目采用 [GNU Affero General Public License v3.0 only](./LICENSE)（`AGPL-3.0-only`）许可协议。如果将修改后的版本通过网络向他人提供服务，须按 AGPL-3.0 协议公开对应源代码。

## AI 辅助开发

本项目在开发过程中使用生成式 AI 协助编码。

[![Vibe PR](https://raw.githubusercontent.com/fenxer/llm-things/main/stickers/vibe-pr.svg)](https://github.com/fenxer/llm-things/blob/main/stickers/vibe-pr.svg)
