# AGENTS.md

项目约定与开发备忘，供开发参考。

## 2. 工程工作流

- 修改前核对分支。`main` 仅保留代码和最小配置样例，私有配置、文章与站点数据不得混入。
- 结构优先：新增或修改代码前，先阅读 README 的项目结构和相关工作区入口
- 组件复用：编写新功能前，强制检索现有组件。若存在相似组件，必须优先扩展现有组件，而非新建。新建组件必须在头部添加 JSDoc 文档注释
- 目录维护：目录职责或公共入口变化时，同步更新中英文 README 的项目结构和命令说明
- 迁移合并：合并旧目录上的开发修改时，按清单核对已有文件和新增文件到新目录的映射；已有文件自动完成重命名合并，不代表新增路由也已迁移。须在新目录布局中验证，并同步双语 README 中的项目结构。
- 开始前检查可用的项目技能与文档。
- 产品版本按“版本号与升级规则”执行。
- Build Number：构建标识直接拼接 Build Train 与十进制构建序号，不补前导零；例如 `4B` 与 `96` 组成 `4B96`
- Commit 规范：Commit Message 始终使用英文并遵循 Conventional Commits；发布提交固定为 `chore(release): <对外版本>`，例如 `chore(release): 27.3` 或 `chore(release): 27.2.1`。
- 推送边界：创建或修订 Commit 后默认不执行 push，由用户手动推送；仅在用户明确要求时推送远程

- 测试放在仓库根 `tests/site/`，按被测代码路径组织，跨套件共用的素材和辅助函数放入 `tests/fixtures/`。生产构建所需脚本与资源随 `site/` 分发，仓库维护工具放在根 `scripts/`。

## 版本号与升级规则

- 先核对真实版本和改动归属。产品 `Y.M.P` 为年度标识、年内大版本、该大版本补丁，十进制无前导零。
- 按项目阶段、成熟度、现有功能、累计未发布改动、实际代码与行为、架构、数据格式、兼容性、影响范围、风险及验证综合判定，不按行数、文件数、提交数或标签机械升级。
- 新项目 Y 取目标公历年加一的简写（2026 用 27）。既有项目仅用户明确要求首段加一、年度升级或指定新标识才改，跨年、重构、拆仓、依赖或破坏性变更均不触发。指定版本照办，年度加一默认 M、P 归零，不按日期重算。
- 需升 M 时先完成可审查工作，说明现版、拟版、项目与代码依据、变化及影响并提问。明确同意才 M 加一、P 归零，已指定升段或目标不重问。未获同意可继续授权开发和验证，保留版本，不转为补丁绕过。
- 可交付小修（缺陷、局部界面或文案、小范围性能和稳定性改进）自主 P 加一，项目明定例外优先。低段递增不改高段，9 后为 10。
- 每批按最高级别只升一次，编辑、提交、构建、测试和重试不单独计。仅开发文档、注释、格式、测试或规则变化且交付行为未改时不升。
- 权威版本文件保留三段，通过既有命令和单一源同步清单、锁和派生文件。旧脚本或 CI 强制升级、按提交数派生时先说明并按授权调整，不能代替确认。
- Build Number、Build Train、源码构建标识、versionCode、协议、API、词库、内容和依赖版本独立维护，不随产品升段重置或迁移。
- 对外仅 P 为零可省末段（27.3.0 可展示为 27.3，27.3.1 须写全）。新更新日志、Release 名称和发布提交统一展示，标签数字对应正式版本，不批量改写已发布历史。
- 交付说明“原版本 → 新版本”、升级类别、授权或自主判断依据及同步验证结果，未改明示。

## 3. 前端实现标准

- Lucide 和 Simple Icons 按需从包的 `lucide-svelte/icons/<name>`、`@icons-pack/svelte-simple-icons/icons/<name>` 公共子路径导入实际使用的图标。包根的汇总导出会让 Vite 转换数千个未使用的 Svelte 模块，显著增加静态构建的峰值内存。
- 样式管理：优先调用 `app.css` 中的全局样式。仅在无法满足需求时在组件内部实现样式
- 主题适配：所有 UI 组件必须实现日间/夜间模式自适应
- 国际化 (i18n)：严禁硬编码文本。必须使用 i18n 方案。i18n 文本切换时，强制应用 Crossfade 过渡效果（`<Crossfade key={$locale}>`）
- Crossfade 嵌套：`Crossfade` 默认输出 `div`；位于 `p`、`h1`~`h6`、`span`、`button`、`a` 内部时必须使用 `inline` 模式（`<Crossfade inline ...>`，输出 `span`），否则会造成无效 HTML 嵌套与水合不一致
- 玻璃材质：使用 `LiquidGlass` 的 `variant` 区分材质层级——`panel`（侧栏/抽屉等大面积常驻区域）、`card`（信息卡片，默认）、`chrome`（顶栏/移动端底栏等连续系统材质，以 `chromeEdge` 区分顶/底栏边缘）、`control`（按钮/搜索框等小面积控件）。玻璃颜色集中在 `theme.css` 的 `--glass-*` token，禁止硬编码玻璃颜色或以纯白作为玻璃主体色
- 模糊渲染：`panel`/`card` 自动注册到共享 `GlassCompositor`（WebGL2，全页面唯一实例），不可用时回退 CSS `backdrop-filter`，再回退静态材质 `.bg-frosted-static`；`control` 及浮于非背景内容之上的玻璃不注册 GPU（使用 `gpuBlur={false}` 显式关闭）
- 实时模糊：覆盖实时 DOM 内容的常驻区域（顶栏 chrome 背景层、移动端底栏）必须使用 `liveBackdrop` 模式——强制关闭 WebGL 合成与 SVG 折射，在最外层直接应用原生 `backdrop-filter`；WebGL 合成器只服务纯背景采样场景，不承担 DOM 实时模糊
- 边界规则：每个玻璃组件只保留一层常驻边界（`.liquid-glass-edge` 的 1px 半透明高光边，`panel` 不绘制四周边框）；禁止使用零偏移零模糊阴影模拟描边，禁止 RGB 分通道色散与青粉色彩边；按钮类控件通过 `contentLayout="center"` 统一内容居中，键盘聚焦仅显示 `focus-visible` 外环
- 滚动边缘：统一使用 `FadeEdge`/`ScrollContainer` 的 CSS Mask 渐隐（尺寸变量 `--edge-fade-size`），禁止叠加背景色渐变遮罩；mask 会建立 backdrop root，不要加到包含 `backdrop-filter` 组件的公共祖先上
- 内容圆角：内容表面通过 `.content-corners` 或 `LiquidGlass` 的 `contentCorners` 使用 G3 连续圆角，半径及浏览器回退由 `border-radius` 提供。贴满外框的图层共用裁切，内缩表面只计算邻接角。按钮、输入框、Tab 等控件保留各自轮廓。连续玻璃轮廓由原生 CSS 裁切。

- 足迹地图使用高德 SDK 原生标点、聚合样式、信息窗体、缩放控件；Logo 与版权继续提取后在站点布局中展示，隐藏地图内的原生副本。视角切换优先调用 SDK 自带的可中断非线性动画，并尊重系统减少动态效果设置。
- 排查高德 `INVALID_USER_DOMAIN` 时，用站点真实 `Referer` 验证 Key 的域名白名单；代理不得要求客户端发送 `Referrer-Policy` 请求头，不通过伪造旧域名掩盖白名单问题。

- 首页外部数据只使用校验通过的真实响应及有时限的成功缓存；可选语言汇总失败不得阻塞每日活动，键控列表先按日期或语言去重，`Other` 分组只能生成一次。

- 内容发布先取得部署锁再读取当前基础版本；事件原因在排队和执行期间均需持久保留，失败或锁冲突不得丢弃，自动重试采用有上限的退避。

### 主题契约消费（2026-11-12 项目拆分后）

- 管理后台、管理契约和平台部署由独立的 FuyaoManager 仓库维护。这里仅处理主题及其公开接口。
- 契约权威在 FuyaoManager 的 `contracts/theme/`；本仓库的 `contracts/theme/` 是生成式副本，禁止手工编辑，由 `scripts/sync-theme-contracts.ts --source <FuyaoManager>/contracts/theme` 重建，`npm run contracts:check` 校验漂移（CI 强制）。修改契约的正确路径是先改 FuyaoManager，再同步副本。
- 主题构建解析契约：`FUYAO_THEME_CONTRACTS` 优先（平台构建注入），否则用仓库副本；契约缺失、损坏或不兼容一律失败，不静默回退。
- 枚举单一事实源是 `manifest.schema.json`：主题能力与 URL 约定枚举不在主题内重复定义；清单不得引用任意命令、脚本或 Git 主题源。
- 快照准备与冻结消费的唯一实现是 `site/scripts/lib/theme-input.ts`：`prepare-build-inputs.ts --frozen=<snapshot>`（或 `FUYAO_FROZEN_INPUT`）是平台受控执行的消费入口，冻结快照只读，主题身份、输入协议或摘要不匹配一律拒绝。修改摘要算法或校验必须同时更新 `tests/site/scripts/lib/theme-input.test.ts` 与契约 README 双语的算法规格。
- `version.json` 版本变更经 `update-version.ts` 同步 `package.json`、根锁文件与 `theme.json`（`syncDerivedVersions`）；手工改版本不经过该命令会导致 `theme.json` 与 `version.json` 不一致而构建失败。
- 验证日志必须捕获被测命令本身的退出码（如 `(cd dir && cmd > out 2>&1); rc=$?`），不得用管道后续 grep、tail 等命令的退出状态代替；预期失败的用例须记录非零真实退出码。

## 4. 文档编写规范

- 双语规划：根目录用户文档以英文版 `NAME.md` 为默认入口，简体中文版使用 `NAME_ZH.md`；当前包括 `README`、`CONFIGURATION` 和 `CHANGELOG`
- 同步要求：新增、修改、删除上述文档的内容、章节、示例、命令、链接或事实时，必须在同一次修改中同步更新中英文两份；两种语言的信息范围、章节结构和技术结论必须保持一致，不得只更新单一语言版本
- 语言链接：每份英文文档链接对应 `_ZH` 文件，每份中文文档链接对应默认英文文件；英文文档内部优先链接英文文档，中文文档内部优先链接 `_ZH` 文档
- `README.md`：作为完整项目入口，包含项目定位、核心特性、技术栈、环境要求、快速开始、配置边界、命令索引、构建验证、架构、自动化部署、项目结构、隐私、文档索引、鸣谢和许可证；`README_ZH.md` 保持同等内容
- `CONFIGURATION.md`：独立存放环境变量表及配置说明；`CONFIGURATION_ZH.md` 保持同等内容
- 文档精简：项目结构并入双语 README，现用配置与导入操作归入双语配置文档。生成的契约文档、测试内容及许可按各自用途保留。
- `CHANGELOG.md`：遵循 Keep a Changelog 格式（去 Emoji 版），仅保留版本号、日期、分类描述；`CHANGELOG_ZH.md` 保持同等内容
- 范围排除：`AGENTS.md`、演示博客文章、第三方文档和许可证不自动纳入上述双语规则，除非用户明确要求
- 排版：标题用标准 Markdown 层级；列表用短横线 `-`，动词开头；代码块注明执行环境；不解释常识

---

## 移动端页面底部避开 Bottom Bar

本节适用于公开前台 `site/` 包（管理台位于独立的 FuyaoManager 仓库，不适用本节）。

### 问题

移动端底部为独立悬浮导航胶囊 (`MobileNav`)，使用 `position: fixed` 定位 (左右各 12px、底部 `max(10px, env(safe-area-inset-bottom))`、高度 64px)。如果页面内容不处理底部间距，末尾内容会被遮挡。

### 正确做法

公开前台 site 包的 `MainContent` 组件 (`site/src/lib/components/layout/content/MainContent.svelte`) 内部集成了 `ScrollContainer`，并在布局层 (`+layout.svelte`) 的 children 之后依次渲染移动端页脚 (`BottomInfo`，普通文档流，仅可滚动页面) 与底部占位元素：

```html
<!-- +layout.svelte 中 MainContent 内部 -->
{@render children()}
{#if contentScrollable}
	<footer class="w-full shrink-0 px-2 pt-6 pb-2 md:hidden">...BottomInfo...</footer>
{/if}
<div class="h-[var(--mobile-nav-clearance)] w-full shrink-0 md:h-4"></div>
```

底部占位高度统一取自 `theme.css` 的 `--mobile-nav-clearance` (导航高度 + 底部安全距离 + 16px 内容间距)，页面禁止再使用 `h-30`、`bottom-24`、`pb-30` 等硬编码值避让导航。

滚动能力由路由配置派生：`site/src/lib/config/index.ts` 中 `NavItem.contentScrollable` 默认为 `true`，仅固定视口页面（如足迹地图）配置为 `false`。根布局通过 `getContentScrollable(page.url.pathname)` 派生并作为 prop 传给 `MainContent`，占位元素自动生效。

**页面代码示例**：

```svelte
<!-- 直接渲染内容，无需额外的滚动容器、底部 padding 或任何滚动状态 API -->
<div>页面内容</div>
```

页面禁止再通过 `onMount/onDestroy` 修改全局滚动状态（该全局布尔值已移除，避免页面切换顺序导致的状态残留）。

### 错误做法

```svelte
<!-- 错误：自己创建滚动容器，会导致布局层的底部占位被裁切 -->
<div class="h-full overflow-y-auto">
  <内容 />
</div>
```

### 原因

- `MainContent` 在 `isScrollable=true` 时使用 `overflow-y-auto`，底部占位 `--mobile-nav-clearance` 作为滚动内容的一部分自然显示
- `MainContent` 在 `isScrollable=false` 时使用 `overflow-hidden` + `h-full`，子元素的 `h-full` 会撑满容器，底部占位被裁切不可见

### 注意事项

- `svelte:window onscroll` 不会捕获内部滚动容器的事件（scroll 事件不冒泡到 window），需要将 scroll handler 绑定到具体滚动元素上
- 需要禁用滚动的页面（固定视口）在路由配置中设置 `contentScrollable: false`，不要在页面组件内自行管理

---

## 许可与安全

- 对外发布仓库 README 惯例：英文 `README.md` + 简体中文 `README_ZH.md`，顶部语言切换行、居中标题、shields.io 徽章行；中英文信息范围、章节结构和技术结论必须一致。
- 许可证：`AGPL-3.0-only`。
- 安全红线：私钥路径、密码、别名、令牌、订阅地址等敏感信息不得写进源码、文档、日志或长期记忆；生产构建拒绝秘密字段。

## 主题输入与内容语义（平台拆分后保留）

- 前台与 TypeScript 脚本统一从 `site/src/lib/utils/datetime/temporal.ts` 使用 Temporal，优先使用原生实现，按需加载 `@js-temporal/polyfill`。自然日使用 `PlainDate`，时间戳使用 `Instant`；相册分组与深链接使用 UTC，照片详情按浏览器时区展示。缓存与发布元数据维持既有毫秒格式。
- 内容权威源在 FuyaoManager（文章/友链/社交链接/相册/足迹/site.yaml 的管理端写入只经其 `internal/content`）；主题构建经 `FUYAO_{CONTENT,CONFIG,FAVICON}_ROOT` 消费同一目录，本仓库不另起写入流程。
- 文章路径参数是 `category/slug.md`；文章草稿门控是 frontmatter 的 `draft`（布尔），不是 `status`；`status`/`layout` 字段未被主题消费，不要写入。
- 相册索引 `years` 是数字数组（非字符串）；年文档编辑必须按 `filename` 配对条目，禁止按下标；主题索引器再生成必须按 filename 回填人工字段并保留已保存顺序（含 `--metadata-only`）。
- `site.yaml` 的 AMap 安全码只写不读；站点 favicon 默认集来自主题 `static/favicon`，生产构建校验依赖它。
- `svelte.config.ts` 的 `handleUnseenRoutes` 回调入参是 `{routes, message}`（routes 为 id 数组），选择性容忍需自行抛错；`verify-build.ts` 必须容忍零文章站点。

## 主题发布

- 通过平台登记公开主题，与站点内容隔离构建。以当前发布及公开 `/release.json` 的构建 ID 验证结果，保留既有服务和回退目录。

## 规则维护

- 只记录可公开的项目约定，使用仓库相对路径和脱敏示例。个人设置、真实设备标识、凭据、内部地址及现场运维记录留在仓库外。提交前核对差异及引用文件，保留必要的验证与安全约束。
