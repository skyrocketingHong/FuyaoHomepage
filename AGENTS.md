# AGENTS.md

按下列主题先读[专项约定](agent-guides/topics.md)相关二级节，含调用方、测试和构包。

- 图标、样式、主题、国际化、转场和玻璃材质
- 足迹与地图
- 文档及更新日志
- 移动端与 Bottom Bar
- 主题输入、时间与内容数据

项目约定与开发备忘，供开发参考。

## 2. 工程工作流

- 修改前核对分支。`main` 仅保留代码和最小配置样例，私有配置、文章与站点数据不得混入。
- 结构优先：新增或修改代码前，先阅读 README 的项目结构和相关工作区入口
- 组件复用：编写新功能前，强制检索现有组件。若存在相似组件，必须优先扩展现有组件，而非新建。新建组件必须在头部添加 JSDoc 文档注释
- 目录维护：目录职责或公共入口变化时，同步更新中英文 README 的项目结构和命令说明
- 迁移合并：合并旧目录上的开发修改时，按清单核对已有文件和新增文件到新目录的映射；已有文件自动完成重命名合并，不代表新增路由也已迁移。须在新目录布局中验证，并同步双语 README 中的项目结构。
- 开始前检查可用的项目技能与文档。
- 产品版本按“版本号与升级规则”执行。
- 每轮开发用 `npm run build:bump` 记录一次 Beta。发布前用 `npm run version:check` 核对清单，`npm run version:set -- Y.M.P` 按正式基线生成版本和构建号。
- 从次版本 M 推导 Train 字母（0=A，25=Z，26=AA），保留项目代数，换年加一。校正旧字母不重置补丁序号。发布前核对上次正式标签与版本清单，执行 `npm run lint` 和版本回归测试，禁止改写已发布版本。
- Commit 规范：Commit Message 始终使用英文并遵循 Conventional Commits；发布提交固定为 `chore(release): <对外版本>`，例如 `chore(release): 27.3` 或 `chore(release): 27.2.1`。
- 推送边界：创建或修订 Commit 后默认不执行 push，由用户手动推送；仅在用户明确要求时推送远程

- 测试放在仓库根 `tests/site/`，按被测代码路径组织，跨套件共用的素材和辅助函数放入 `tests/fixtures/`。生产构建所需脚本与资源随 `site/` 分发，仓库维护工具放在根 `scripts/`。

## 版本号与升级规则

- 核对最近正式发布、当前批次、指定目标、冻结与项目特例。声明公开 API，按 [SemVer 2.0.0](https://semver.org/) 校验 `Y.M.P[-预发布][+元数据]`，首段改用年度，首个稳定版确立公开 API。沿用传统 SemVer 的项目以 0.y.z 为初期开发，1.0.0 确立公开 API。新建或获准换年按目标发布日期取 Y，1–5 月取当年末两位，6–12 月取次年末两位。既有 Y 仅明确换年或指定目标才改，换年清零 M、P。破坏兼容须说明影响与迁移方案，确认新年度或保持兼容，不得降作 M/P。
- 三段非负十进制，不补零、不进位。后缀由非空标识以点分隔，仅含 ASCII 字母、数字、连字符，纯数字预发布段禁前导零。三段逐项按数值比较，同版本预发布低于正式，预发布逐段比较，数字按值且低于非数字，其余按 ASCII，同前缀段多者高，忽略元数据。仅无后缀的展示值逐级省略末尾零段，至少保留 Y。已发布内容不可覆盖。
- 按成熟度、累计未发布行为变化、架构与数据兼容性、影响、风险及验证定级，不按数量或标签。每批只升最高一级一次。兼容新增或弃用公开功能升 M，重大内部改进可提议升 M。先给可审查变更、前后版本、依据与影响，获准才 M+1、P 清零。已授权不重问，待批继续授权工作，保持原版，禁改升 P。仅兼容修复在发版或获准升版时自动 P+1。提交、构建、重试及非产品改动不触发升版。
- 发布后未要求发版或升版，修复、开发及提交只推进适用的构建编号。上次正式 Build Train T、序号 r，后续第 k 批（从 1 起，同批只计一次）n=r+k−1。Beta 的 Build Number 拼接 T、标记 9、n。正式版去标记，升 P 沿用 T 和 n（至少 r+1），升 M 字母递增（Z 后 AA），换年数字加一并回到 A，升 M 或换年序号为 n−r+1（至少 1）。
- 按渠道识别标记，不凭数字含 9 判断。Beta 用独立包名后缀 `.beta` 和应用名后缀 ` Beta`，仅替换 Debug 对外名称，保留调试能力、诊断与签名隔离。末版 Beta 和正式版使用同一份业务源码，正式版关闭调试。Android versionCode 后缀对应构建号数字部分（含 Beta 标记 9），同包递增，跨包不强求递增。
- 用项目权威工具同步清单、锁与派生文件，核对新发布标题、日志、提交与标签。项目特例优先，自动化冲突先说明。协议、API、数据、内容与依赖版本独立。交代前后版本或未改、依据与验证。

## 3. 前端实现标准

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

## 许可与安全

- 许可证：`AGPL-3.0-only`。
- 安全红线：私钥路径、密码、别名、令牌、订阅地址等敏感信息不得写进源码、文档、日志或长期记忆；生产构建拒绝秘密字段。

## 主题发布

- 通过平台登记公开主题，与站点内容隔离构建。以当前发布及公开 `/release.json` 的构建 ID 验证结果，保留既有服务和回退目录。

Public-safe rules only: relative paths, sanitized examples. Keep personal settings, credentials, device IDs, internal endpoints and ops notes out. Check diff and references before commit. Preserve safety checks.
