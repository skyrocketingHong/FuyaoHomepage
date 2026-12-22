# FuyaoHomepage 专项约定

路径相对仓库根。各节为项目约束，任务跨主题时合并适用。

## 图标、样式、主题、国际化、转场和玻璃材质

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

## 足迹与地图

- 足迹地图使用高德 SDK 原生标点、聚合样式、信息窗体、缩放控件；Logo 与版权继续提取后在站点布局中展示，隐藏地图内的原生副本。视角切换优先调用 SDK 自带的可中断非线性动画，并尊重系统减少动态效果设置。

- 排查高德 `INVALID_USER_DOMAIN` 时，用站点真实 `Referer` 验证 Key 的域名白名单；代理不得要求客户端发送 `Referrer-Policy` 请求头，不通过伪造旧域名掩盖白名单问题。

## 文档及更新日志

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

- 对外发布仓库 README 惯例：英文 `README.md` + 简体中文 `README_ZH.md`，顶部语言切换行、居中标题、shields.io 徽章行；中英文信息范围、章节结构和技术结论必须一致。

## 移动端与 Bottom Bar

本节适用于公开前台 `site/` 包（管理台位于独立的 FuyaoManager 仓库，不适用本节）。

#### 问题

移动端底部为独立悬浮导航胶囊 (`MobileNav`)，使用 `position: fixed` 定位 (左右各 12px、底部 `max(10px, env(safe-area-inset-bottom))`、高度 64px)。如果页面内容不处理底部间距，末尾内容会被遮挡。

#### 正确做法

公开前台 site 包的 `MainContent` 组件 (`site/src/lib/components/layout/content/MainContent.svelte`) 内部集成了 `ScrollContainer`，并在布局层 (`+layout.svelte`) 的 children 之后依次渲染移动端页脚 (`BottomInfo`，普通文档流，仅可滚动页面) 与底部占位元素：

```svelte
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

#### 错误做法

```svelte
<!-- 错误：自己创建滚动容器，会导致布局层的底部占位被裁切 -->
<div class="h-full overflow-y-auto">
  <内容 />
</div>
```

#### 原因

- `MainContent` 在 `isScrollable=true` 时使用 `overflow-y-auto`，底部占位 `--mobile-nav-clearance` 作为滚动内容的一部分自然显示
- `MainContent` 在 `isScrollable=false` 时使用 `overflow-hidden` + `h-full`，子元素的 `h-full` 会撑满容器，底部占位被裁切不可见

#### 注意事项

- `svelte:window onscroll` 不会捕获内部滚动容器的事件（scroll 事件不冒泡到 window），需要将 scroll handler 绑定到具体滚动元素上
- 需要禁用滚动的页面（固定视口）在路由配置中设置 `contentScrollable: false`，不要在页面组件内自行管理

---

## 主题输入、时间与内容数据

- 前台与 TypeScript 脚本统一从 `site/src/lib/utils/datetime/temporal.ts` 使用 Temporal，优先使用原生实现，按需加载 `@js-temporal/polyfill`。自然日使用 `PlainDate`，时间戳使用 `Instant`；相册分组与深链接使用 UTC，照片详情按浏览器时区展示。缓存与发布元数据维持既有毫秒格式。
- 内容权威源在 FuyaoManager（文章/友链/社交链接/相册/足迹/site.yaml 的管理端写入只经其 `internal/content`）；主题构建经 `FUYAO_{CONTENT,CONFIG,FAVICON}_ROOT` 消费同一目录，本仓库不另起写入流程。
- 文章路径参数是 `category/slug.md`；文章草稿门控是 frontmatter 的 `draft`（布尔），不是 `status`；`status`/`layout` 字段未被主题消费，不要写入。
- 相册索引 `years` 是数字数组（非字符串）；年文档编辑必须按 `filename` 配对条目，禁止按下标；主题索引器再生成必须按 filename 回填人工字段并保留已保存顺序（含 `--metadata-only`）。
- `site.yaml` 的 AMap 安全码只写不读；站点 favicon 默认集来自主题 `static/favicon`，生产构建校验依赖它。
- `svelte.config.ts` 的 `handleUnseenRoutes` 回调入参是 `{routes, message}`（routes 为 id 数组），选择性容忍需自行抛错；`verify-build.ts` 必须容忍零文章站点。
