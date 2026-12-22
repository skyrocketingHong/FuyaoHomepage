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
- Build Number：构建标识直接拼接 Build Train 与十进制构建序号，不补前导零；例如 `4B` 与 `96` 组成 `4B96`
- Commit 规范：Commit Message 始终使用英文并遵循 Conventional Commits；发布提交固定为 `chore(release): <对外版本>`，例如 `chore(release): 27.3` 或 `chore(release): 27.2.1`。
- 推送边界：创建或修订 Commit 后默认不执行 push，由用户手动推送；仅在用户明确要求时推送远程

- 测试放在仓库根 `tests/site/`，按被测代码路径组织，跨套件共用的素材和辅助函数放入 `tests/fixtures/`。生产构建所需脚本与资源随 `site/` 分发，仓库维护工具放在根 `scripts/`。

## 版本号与升级规则

Verify baseline, batch & repo exceptions. Explicit target wins. Unpadded decimal Y.M.P. New Y=(target year+1)%100. Existing Y changes only by explicit annual/target request. Annual +1 resets M,P. Judge maturity, cumulative unreleased behavior, architecture/data compatibility, impact, risk & checks, never counts/labels.
M: present reviewable changes, old/new, basis & impact. Ask unless preapproved. Only with approval M+1,P=0. Pending: continue authorized work without bump or patch substitution. Small deliverable fix: auto P+1. Highest bump once/batch, higher fields unchanged, 9→10. No bumps for builds, retries, commits or non-product changes.
Sync manifests/locks via canonical tools. Flag conflicting automation, never bypass approval. Keep build counters/trains, versionCode, protocol/API, content and dependency versions independent. Align new release titles/commits/logs and tags. Display may omit only zero P. Preserve history. Report before/after or unchanged, authority/rationale & verification.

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
