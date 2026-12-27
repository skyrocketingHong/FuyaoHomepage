[English](./CONFIGURATION.md) | 简体中文

# 配置与部署

## 1. 数据边界

| 层级         | 权威来源                                        | 是否进入公开仓库           | 是否进入浏览器产物             |
| :----------- | :---------------------------------------------- | :------------------------- | :----------------------------- |
| 公开源码     | GitHub `main`                                   | 是                         | 按前端打包规则                 |
| 公开站点配置 | `shared/config/site.yaml`                       | 仅提交 `site.example.yaml` | 仅 Schema 白名单字段           |
| 公开根资产   | `shared/legacy/root-assets/favicon/`            | 否                         | 复制到 `/favicon/`             |
| 私有内容     | `shared/content/`                               | 否                         | 仅生成页面、公开索引及媒体 URL |
| 服务端密钥   | `shared/secrets/secrets.env` 或 Secret 管理平台 | 否                         | 否                             |

所有 `VITE_*` 均视为浏览器可见。本项目不再使用 `VITE_*` 保存站点配置、内容路径或密钥。

开发和 CI 使用 `site/config/*.example.yaml` 与 `site/fixtures/content/` 中的公开演示数据。生产构建从外部目录读取配置、内容和 favicon。

请在图标目录中提供宽高均不小于 512 像素的 `android-chrome-512x512.png`。完整构建和内容更新只调整公开副本的尺寸，优先保留已有的 512×512 `maskable-512.png`，缺失时自动生成。安装清单和截图取自 `site/static/favicon/`。在 HTTPS 或 localhost 环境下可启用安装和缓存。Service Worker 优先从网络获取公开页面，约 4 秒后可回退到已有缓存，跳过私有响应、API 和视频。

## 2. 服务器目录

下列 `/srv/fuyao` 是本项目部署模板约定的示例根目录，不是仓库检出后自动生成的目录，也不是 SvelteKit 的固定要求。服务器管理员需要手工创建它；使用其他根目录时，应同时修改 `FUYAO_*` 变量以及 systemd、Caddy 配置中的对应路径。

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

- 将 `shared` 作为内容和配置的持久化权威来源，独立备份。
- 将每个 `release` 设为只读站点版本，不包含指向 `shared` 的符号链接。
- 由 Web 服务器将 `/media/albums/photos/` 和 `/media/albums/thumbnails/` 映射到持久化媒体目录。
- 禁止对 `shared` 使用 `rsync --delete`、递归清理或随 release 删除。

## 3. 公开站点配置

以 [site/config/site.example.yaml](./site/config/site.example.yaml) 为字段模板。`schemaVersion` 当前为 `1`。

- `site`：站名、域名、运营日期、默认语言
- `profile`：公开姓名、生日、公开邮箱、头像、双语角色与签名
- `repository`：公开仓库名称、URL 和所有者
- `seo`：作者、描述、关键词和可选 Twitter ID
- `services.wallpaper.apiUrl`：日常壁纸图片端点。默认使用 `https://api.imyan.ren/bing/wallpaper`，接口直接返回 `image/jpeg` 二进制，不返回图片 URL 文本，前端不得对响应执行文本解析。桌面端、平板及横屏使用默认 `1920×1080` 图片；宽度小于 `768px` 的移动竖屏通过 `URL.searchParams` 增加 `type=mini`，使用 `768×1366` 图片。
- `services.wallpaper.metadataApiUrl`：可选 JSON 元数据端点，返回内容必须对应当前每日壁纸。背景信息视图保留既有查询参数，按界面语言设置 `mkt`，校验安全的 HTTP(S) 图片与版权链接，仅展示实际返回的标题、日期、版权和来源链接。默认图片接口不提供元数据，无法确认响应与当前壁纸一致时应保持未配置；元数据加载失败不阻塞原始壁纸。
- `services.wallpaper.defaultUrl`：本地或外部默认壁纸，仅在 Bing 图片端点加载失败时作为备用图片，不作为日常主图片来源；备用图片也失败时回退全局主题纯色背景。
- `services.amap`：浏览器 Key、安全码和代理地址；必须配置域名白名单与最小权限
- `services.*ProxyUrl`：不含秘密的统计与编程活动代理地址

生产校验拒绝未知字段、重复字段、错误类型、无效 URL、无效日期、无效邮箱、错误语言代码、秘密字段、空关键字段和示例占位值。

高德生产部署使用 Web JS API Key 配置 `services.amap.browserKey`，将 `services.amap.serviceHost` 设为 `https://<站点域名>/_AMapService`。对应安全码通过 Caddy 服务环境变量 `FUYAO_AMAP_SECURITY_CODE` 提供；代理模式下不填写 `services.amap.securityCode`。Caddy 模板只剥离一次代理前缀，将地图样式转发至 `webapi.amap.com`、矢量地图转发至 `fmap01.amap.com`、其他请求转发至 `restapi.amap.com`。必须在高德控制台的 Key 域名白名单中添加实际站点域名，域名迁移后同步更新。代理保留浏览器真实 `Referer`；`Referrer-Policy` 是响应策略，不是必需的请求头。修改配置后校验并重载 Caddy。

足迹地图使用高德默认标点、聚合样式、信息窗体、工具条和比例尺。Logo 与版权继续提取到站点布局中展示，隐藏地图内的原生副本。视角移动调用 SDK 自带的可中断非线性动画；系统启用减少动态效果时关闭相机动画。

编程统计使用两个可选公开端点：`codingActivityProxyUrl` 返回每日活动，`codingLanguagesProxyUrl` 返回七日总语言分布。每日活动端点需要保留真实的逐日语言秒数，响应契约如下：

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

- 从 WakaTime 每日 summary 直接映射 `languages[].total_seconds` 与 `percent`，不得把七日总比例复制到每一天。
- 仅返回每日 `grand_total` 时，前端将日柱显示为中性色，并把 `codingLanguagesProxyUrl` 的七日分布放在独立分段条中。
- `color` 仅接受合法十六进制颜色；缺失时前端使用内置语言颜色，仍无法识别时归入中性“其他”。
- WakaTime API Key 只保存在代理服务的 Secret 中，两个浏览器端 URL 均不得包含密钥或签名参数。

### 同源公开数据缓存

将 `services.githubProxyUrl` 设为 `https://<站点域名>/api/github/repos`，通过 GitHub 官方 REST API 提供最多六个最近更新的公开仓库。开发环境未配置代理时直接使用官方 API，不再访问失效的第三方置顶仓库服务。其他公开地址统一使用本站的 `/api/stats/cloudflare`、`/api/stats/wakatime/activity` 和 `/api/stats/wakatime/languages`。

独立 Python 标准库服务 `site/scripts/serve-public-data.py` 只监听 `127.0.0.1:3191`。创建权限为 `0600` 的 `/srv/fuyao/shared/config/public-data.json`，按以下结构填写真实上游地址：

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

私有上游地址通过 systemd `LoadCredential` 提供，`/srv/fuyao/cache/public-data` 只保存公开响应。服务校验响应，设置六秒上游网络超时及 2 MiB 响应上限，合并并发刷新，持久化成功结果，并在缓存过期时立即返回有效旧数据、同时后台刷新。失败时保留最近一次有效结果，最长 24 小时。`X-Data-Cache` 和 `X-Data-Updated-At` 分别标识缓存状态和获取时间。未知路径及客户端指定的上游地址均被拒绝。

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

启用浏览器端地址前，先合并 Caddy 模板中的 API 路由。正常接口返回 JSON 及 `X-Data-Cache` 头；首次加载且上游失败时返回 503，不生成虚构数据。安装失败时检查 `systemctl status fuyao-public-data`，停用服务前先恢复原 Caddy 配置。浏览器侧另设八秒请求时限、一次临时故障重试、五分钟成功响应缓存和 24 小时回退上限。无效数据不覆盖成功缓存，可选语言汇总不阻塞每日活动。

Caddy 将 `.webmanifest` 作为 `application/manifest+json` 返回，避免回退到 SPA HTML。默认 `Cache-Control: no-cache, no-transform` 按 [Cloudflare 官方说明](https://developers.cloudflare.com/web-analytics/faq/) 阻止自动注入 beacon，已有显式缓存策略继续保留。Service Worker 对页面导航和动态 API 直接放行，不再将网络故障改写为 HTTP 408。浏览器懒加载提示和扩展日志不属于应用故障。

## 4. 内容目录映射

以 [site/config/content.example.yaml](./site/config/content.example.yaml) 为模板。所有 `paths` 均相对于 `FUYAO_CONTENT_ROOT`，不能填写绝对路径。构建端使用 `realpath` 验证每个目录仍位于内容根目录内，符号链接越界会阻止发布。

相册媒体采用 `external` 模式：元数据进入构建快照，原图和缩略图不复制到 Git 仓库或 release。

## 5. 服务端变量与密钥

`site/.env.example` 只列出非秘密的常规部署参数。生产部署和内容服务支持的外部变量如下：

| 变量                          | 必需条件                 | 用途                                                |
| :---------------------------- | :----------------------- | :-------------------------------------------------- |
| `FUYAO_CONFIG_ROOT`           | 生产构建、部署           | 外部 `site.yaml` 与 `content.yaml` 所在目录         |
| `FUYAO_CONTENT_ROOT`          | 生产构建、迁移、内容准备 | 外部持久化内容根目录                                |
| `FUYAO_FAVICON_ROOT`          | 生产构建、部署           | 外部持久化 favicon 目录                             |
| `FUYAO_SHARED_ROOT`           | 部署                     | 配置、内容和密钥的持久化根目录                      |
| `FUYAO_RELEASE_ROOT`          | 部署                     | 独立 release 保存目录                               |
| `FUYAO_CURRENT_LINK`          | 部署                     | 当前线上 release 的符号链接                         |
| `FUYAO_DEPLOY_LOCK`           | 可选                     | 构建与部署互斥锁路径                                |
| `FUYAO_SECRETS_FILE`          | 可选                     | 为最终产物泄漏扫描提供需禁止出现的服务端秘密值      |
| `FUYAO_REPOSITORY_URL`        | 未设置本地源码目录时部署 | 公开源码仓库地址                                    |
| `FUYAO_SOURCE_ROOT`           | 可选                     | 使用包含 `site/` 的仓库根目录部署，避免重新克隆     |
| `FUYAO_RELEASE_KEEP`          | 可选                     | 成功部署后保留的 release 数量，默认 `5`             |
| `FUYAO_HEALTHCHECK_URL`       | 可选                     | 切换后用于验证 `release.json` 的站点地址            |
| `FUYAO_POSTS_WATCH_DIR`       | 内容监听                 | 文章监听目录                                        |
| `FUYAO_DATA_WATCH_DIR`        | 内容监听                 | YAML 数据监听目录                                   |
| `FUYAO_FAVICON_WATCH_DIR`     | 内容监听                 | 持久化 favicon 监听目录                             |
| `FUYAO_STATIC_WATCH_DIRS`     | 内容监听                 | 以平台路径分隔符连接的持久化静态资源监听目录        |
| `FUYAO_ALBUM_PHOTOS_DIR`      | 相册生成、内容监听       | 相册原图目录                                        |
| `FUYAO_ALBUM_THUMBNAILS_DIR`  | 相册生成、内容准备       | 相册缩略图目录                                      |
| `FUYAO_ALBUM_METADATA_DIR`    | 相册生成、内容准备       | 相册索引输出目录                                    |
| `FUYAO_ALBUM_COORD_TYPE`      | 可选                     | 原始 EXIF 坐标系，`wgs84` 或 `gcj02`                |
| `FUYAO_CONTENT_PENDING_FILE`  | 内容准备                 | 待发布状态文件                                      |
| `FUYAO_WATCH_MODE`            | 可选                     | 内容监听模式，`content-only`、`prepare` 或 `deploy` |
| `FUYAO_WATCH_DEBOUNCE_MS`     | 可选                     | 连续文件事件合并时间，默认 `5000` 毫秒              |
| `FUYAO_WATCH_RETRY_MS`        | 可选                     | 发布失败后的首次重试延迟，默认 `30000` 毫秒         |
| `FUYAO_CONTENT_DEPLOY_SCRIPT` | 可选                     | 内容监听器调用的准备或部署脚本路径                  |
| `FUYAO_LEGACY_ROOT`           | 内容导入                 | 包含旧版 `static/` 目录的独立源文件树               |
| `FUYAO_MIGRATION_TYPES`       | 可选                     | 逗号分隔的迁移内容类型                              |
| `FUYAO_MIGRATION_MANIFEST`    | 执行迁移                 | SHA-256 迁移清单输出路径                            |
| `FUYAO_PRIVACY_TERMS_FILE`    | 可选                     | 隐私扫描的外部敏感词文件，每行一项                  |

`FUYAO_SKIP_LOCK`、`FUYAO_SKIP_INSTALL`、`FUYAO_FAST_DEPLOY`、`FUYAO_DEPLOY_REASON` 以及构建快照相关变量由部署和内容脚本内部传递，不作为常规人工配置入口。

项目不使用 `.env.build`、`.env.dev` 或 `.env.local`；所有非 `.env.example` 文件继续由 Git 忽略，不得作为待发布文件提交。历史中已确认的高熵演示值仅通过 SHA-256 指纹消除误报；任何新增高熵值仍会阻止审计。

GitHub Token、部署令牌、私钥、密码和 Webhook Secret 只能进入服务端 Secret 管理。Cloudflare API Token 与 Zone ID 继续使用独立代理服务的 Secret，不在本仓库维护 Worker 部署配置。含不可公开令牌的 WakaTime 或统计 URL 必须放在服务器代理之后。

如果秘密曾进入 Git 历史，必须先在对应平台轮换或撤销，再使用专用历史重写工具清理所有引用；仅删除最新提交不构成清理完成。重写后重新运行：

```bash
npm run audit:privacy
npm run audit:history
```

个人姓名、域名、邮箱、用户名和坐标使用外部 `FUYAO_PRIVACY_TERMS_FILE` 逐行列出，扫描时只报告命中文件，不输出词值。

## 6. 构建模式

### 6.1 开发与 CI

在仓库根目录执行命令。根 npm 工作区统一安装依赖，将站点命令转发到 `site/`；站点构建输出位于 `site/build/`。

```bash
npm ci
npm run check
npm test
npm run build
```

命令使用 `site/config/*.example.yaml` 与 `site/fixtures/content/`，将输入复制到 `site/.fuyao/build-inputs/current/`，生成索引后冻结为只读快照。生成物不回写 `site/static`。

### 6.2 生产

```bash
export FUYAO_CONFIG_ROOT=/srv/fuyao/shared/config
export FUYAO_CONTENT_ROOT=/srv/fuyao/shared/content
export FUYAO_FAVICON_ROOT=/srv/fuyao/shared/legacy/root-assets/favicon
export FUYAO_DEPLOY_LOCK="$PWD/site/.fuyao/production-build.lock"
npm run build:production
```

本地构建时应把 `FUYAO_DEPLOY_LOCK` 指向当前工作区内的临时锁文件；服务器部署服务继续使用 `/srv/fuyao/deploy.lock`。生产模式不接受缺失目录、示例配置或不兼容 Schema。相册公开元数据保留 EXIF GPS，位置会进入浏览器可读取的 JSON；最终构建再次扫描秘密和服务器绝对路径。

## 7. 原子部署与回滚

生产部署模板位于 `deploy/systemd/` 和 `deploy/caddy/`。`npm run deploy` 执行以下事务：

1. 获取部署锁。
2. 使用 `FUYAO_SOURCE_ROOT` 指定的仓库根目录，未配置时从公开 `main` 克隆到临时目录；按根锁文件安装工作区依赖。
3. 从仓库内 `site/` 执行站点流程，只读使用外部配置和内容，准备构建快照。
4. 执行检查、测试、生产构建和产物扫描。
5. 将 `site/build/` 复制到新的 `releases/<release-id>/`。
6. 原子切换 `current`，随后执行可选健康检查。
7. 健康检查失败时恢复旧指针；成功后按保留数量清理旧 release。

回滚命令：

```bash
node --experimental-strip-types site/scripts/deploy.ts --rollback=<release-id>
```

回滚仅切换 release 指针，不修改持久化内容。

`npm run deploy:content` 是低内存内容发布事务。它获取同一部署锁，按需扫描相册，校验全部可变公开内容，以硬链接把当前应用 release 复制为暂存 release，替换 `posts/`、`data/`、`albums/`、`favicon/`、RSS 和 Sitemap，移除过期博客预渲染 HTML，最后原子切换 `current`。校验或健康检查失败时不切换或恢复旧 release。完整代码发布仍负责重建应用 bundle 并恢复博客预渲染 HTML。

## 8. 内容目录监控

生产环境使用 `fuyao-content-watcher.service` 的 `content-only` 模式统一监听以下权威目录：

- 监听 `/srv/fuyao/shared/content/posts/` 下的文章及附件变更并安排内容 release。
- 监听 `/srv/fuyao/shared/content/albums/photos/` 下的图片变更，导入根目录新照片、按日期重命名归档、生成响应式 WebP 缩略图和保留 GPS 的公开 EXIF 元数据，再发布更新后的相册索引。
- 监听 `/srv/fuyao/shared/content/data/` 下的 YAML，以及 `/srv/fuyao/shared/legacy/root-assets/favicon/` 下的文件，并纳入同一原子内容 release。
- 监听由 Caddy 直接提供的 `/srv/fuyao/shared/content/images/` 和 `/srv/fuyao/shared/content/wp-content/`；变更时触发 release 刷新，但不把这些持久化文件复制进 release。
- 使用 5 秒防抖合并连续文件事件；处理期间产生的新事件会排队，不并行修改内容。
- 将待发布原因持久化到 `/srv/fuyao/shared/content/state/pending-deploy.json`；服务重启后自动恢复，发布成功后仅清除已完成原因。监听器另用 `.watcher.json` 附属文件记录排队和执行中的原因。发布失败或部署锁冲突后恢复队列，指数退避重试最多五次；达到上限后仍保留记录，等待新事件、reload 或服务重启恢复。

新增照片时，将 `jpg`、`jpeg`、`png`、`heic`、`webp`、`tiff` 或 `tif` 文件直接上传到 `albums/photos/` 根目录。不要手工写入 `thumbnails/` 或 `metadata/`。

`/srv/fuyao/tooling/current` 保存已验证的完整仓库与工作区依赖；服务工作目录为 `/srv/fuyao/tooling/current/site`，通过 `/opt/fuyao/node/bin/node` 执行站点脚本。代码版本发布后必须同步更新 tooling；内容变更不克隆仓库，也不运行 Vite。

首次启用 `content-only` 前，必须使用本版本完成一次完整代码发布，将 `200.html` SPA 回退、Service Worker 绕过规则和浏览器 release 轮询写入当前应用 bundle。完成该引导发布后，后续内容事件不再需要完整构建。

Caddy 模板优先读取已经存在的博客预渲染 `index.html`，不存在时回退到 `200.html`。内容 release 会主动移除过期博客 HTML，使新增和修改文章从最新 Markdown 与 JSON 渲染；完整代码 release 继续保留预渲染 HTML。Caddy 对可变内容、持久化 `images/`、`wp-content/` 及外部相册媒体发送浏览器与 CDN `no-store` 头，Service Worker 不拦截这些路径。已打开页面每 30 秒轮询 `/release.json`，原子切换后自动刷新。

```bash
systemctl reload fuyao-content-watcher.service
systemctl kill -s SIGUSR2 fuyao-content-watcher.service
journalctl -u fuyao-content-watcher.service -f
```

- `reload`：手工安排并发布文章内容 release。
- `SIGUSR2`：手工扫描相册并发布更新内容。
- `journalctl`：查看内容准备、校验、原子切换和失败恢复日志。

完成引导代码发布并更新 tooling 后，将 `deploy/caddy/FuyaoHomepage.caddy.example` 的规则合并到实际站点配置，验证并重载 Caddy，再替换和重启 watcher unit：

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
sudo install -m 0644 deploy/systemd/fuyao-content-watcher.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now fuyao-content-watcher.service
```

## 9. 导入已有内容

`FUYAO_LEGACY_ROOT` 指向包含旧版 `static/posts/`、`static/data/` 或 `static/albums/` 的独立源目录。导入前备份目标内容目录。以下示例预检文章和足迹。省略 `FUYAO_MIGRATION_TYPES` 时，工具会选择全部六类内容，即 `posts`、`footprints`、`friends`、`payments`、`social-links` 和 `albums`。

```bash
export FUYAO_LEGACY_ROOT=/srv/fuyao/migration-source
export FUYAO_CONTENT_ROOT=/srv/fuyao/shared/content
export FUYAO_MIGRATION_TYPES=posts,footprints
npm run content:migrate:plan
```

预检只统计待复制文件及字节数。核对结果后，在同一终端指定新的清单文件并执行复制：

```bash
export FUYAO_MIGRATION_MANIFEST="/srv/fuyao/shared/backups/content-$(date +%Y%m%d-%H%M%S).json"
npm run content:migrate:apply
```

工具保留源文件，复制后逐文件校验 SHA-256，遇到同名但内容不同的目标文件会停止。成功后，JSON 清单包含源路径、目标路径、文件数、总字节数及各文件摘要。按第 6 节运行生产构建，核对导入后的内容。

## 10. 版本与 Build Train

`site/version.json` 是版本与构建基线的唯一来源。版本遵循 SemVer，首段使用年度。正式版展示依次去掉末尾零段，`27.0.0` 显示为 `27`。预发布和元数据保留完整版本。每轮开发只运行一次 `build:bump`，将正式序号保存在 `betaFrom`。从 `4D126` 开始，前三个 Beta 为 `4D9126`、`4D9127`、`4D9128`。此时升补丁得到 `4D128`，升次版本得到 `4E3`。

Train 字母由次版本号决定（0 对应 A，25 对应 Z，26 对应 AA）。补丁版校正历史字母时继续原有序号，换年才增加代数。升版前核对上一正式标签和源码基线。`version:check` 和 `lint` 都会拦截字母与次版本不匹配的清单。

```bash
npm run version:show
npm run build:bump
npm run version:check
```

检查、测试和构建复用同批构建号。发布时从最后一版 Beta 的源码执行 `npm run version:set -- Y.M.P`，同步站点 `package.json`、`theme.json` 与根锁文件的 `packages['site']`。仅在校正基线时使用 `build:set` 指定不含标记的开发序号或 `train:set` 校正 Train。

## 11. 主题契约与管理平台

管理平台（FuyaoManager）位于独立仓库，将本项目的 `site/` 作为外部主题登记；其
环境变量（`FUYAO_ADMIN_*`）在彼处文档维护。本仓库经 `contracts/theme` 下的
生成式副本消费主题契约（由 `scripts/sync-theme-contracts.ts` 维护，来源与
摘要记录于 `contracts/theme/PROVENANCE.json`）。主题构建优先使用平台注入的
`FUYAO_THEME_CONTRACTS`，否则使用仓库副本；契约缺失或损坏时构建直接失败。

```bash
node --experimental-strip-types scripts/sync-theme-contracts.ts --source /path/to/FuyaoManager/contracts/theme
npm run contracts:check   # 依 PROVENANCE 摘要校验副本（CI 使用）
```

### 液态玻璃

在 FuyaoManager 的站点工作区打开「部署 → 主题」，选择支持液态玻璃的版本。空配置 `{}` 沿用扶摇默认值，也可从预设开始，只覆盖需要调整的参数。下面的配置选用磨砂玻璃，并单独调整浅色模糊半径和深色浓度。

```json
{ "glass": { "preset": "frosted", "light": { "blur": 18 }, "dark": { "opacity": 0.85 } } }
```

`opacity` 是染色倍率，1 表示 100%。长按或右键点击站点的主题按钮，也可以聚焦后按 Alt + ↓，分别调节当前浏览器的浅深色浓度。「恢复站点默认」只清除对应模式的本机设置。站点优先保证文字可读，可能提高实际浓度或改用安全底色。纯白染色会转换为冷灰白，色散固定为 0。

预览和发布均从冻结的 `themeConfig.glass` 读取参数。字段、范围和预设见 [glassConfig.ts](site/src/lib/utils/effect/glassConfig.ts)。维护参数后在仓库根运行 `node scripts/generate-glass-schema.ts` 生成 [主题配置 Schema](site/theme.config.schema.json)，用 `npm test` 检查一致性。

## 12. 相册、旅行与赞赏

使用 FuyaoManager 构建时，先在管理台选择内容来源并保存，构建后检查私有预览。旅行使用同一份足迹数据。照片和文章在冻结时解析到公开路径。未公开的旅行、隐藏照片、草稿文章和失效关联不会显示。没有旅行记录的旧站点仍可使用地图与相册。

受管照片使用管理端生成的发布副本，拍摄日期和相册链接按 UTC 解析。管理端的原始内容库可能保留精确坐标、设备信息和私有旅行，请勿直接作为静态站点目录或媒体根目录。独立构建检测到未经处理的管理字段时会停止。

赞赏页面读取 `data/payments.yaml`。旧的 `name`、`url`、`icon`、`color` 仍可使用。可选的 `nameZh`、`nameEn` 提供双语名称，`mode` 可选 `qr` 或 `both`。停用渠道不会写入新的公开配置。请使用测试数据核对二维码，切勿把真实收款配置提交到仓库。
