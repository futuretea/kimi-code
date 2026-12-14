> **消费协议**：改代码或执行 rebase 前，从仓库根到当前包逐层读 `REVIEW.md`（命中的 `$[<skill-name>]` 按强制引用加载）；触及目录隔离、出站身份、发版切线或原语边界前再读 `CONTRACT.md`。

# Tea Code Fork Review Contract

**典型失败形态**：把「上游无需感知的最小发行版」漂移成混入未发 `main` 变更、泄漏 `~/.kimi-code` 用户态、改动 Web/Desktop UI 源码或漏改切线字面量的失控分叉。

---

## 1. 付过代价的坑（仅收真实返工/事故）

1. **切错上游基线（2.4.1 事故）**：`tea/moonshot-241` 曾将上游 `main` 提交（`a2afdbc7d`）而非官方 tag `@moonshot-ai/kimi-code@2.4.1` 合入发行线，额外带入 18 条未发布的 `main` changesets，导致发版 PR 误 bump 了 7 个共享包。**必须**从目标 tag 解引用 commit 切线，并用 `scripts/check-rebrand.mjs --base <TAG>` 校验祖先与共享包版本零变更。
2. **切线字面量与 bump 漏改（2.4.1 连续 4 个补丁）**：单靠人工替换 `tea/moonshot-<N>` 曾先后漏掉 pending changesets 改挂、minor→patch 降级裁剪，以及 `.github/workflows/ci.yml`、README、`apps/kimi-code/package.json`、`scripts/release-trigger.test.mjs`。`2.10.0+` 还新增了 `scripts/version-release.mjs`、`scripts/release.mjs` 与 `scripts/release.test.mjs` 参与切线，必须同时过 `tea-guard` 与 `scripts/check-rebrand.mjs`。
3. **跨多版本跳跃的 pre-release 版本号（2.3.1 / 2.10.0 经验）**：`pnpm changeset version` 单次只能 `+1`。连续迭代（如 `2.4.0 → 2.4.1`）可保持 `apps/kimi-code/package.json` 为上一已发布 Tea 版本；跳过多个上游版本（如 `2.1.1 → 2.3.1` 或 `2.4.1 → 2.10.0`）时，须将 pre-release `apps/kimi-code/package.json` 置为距 `<VER>` 恰好一步的版本（如 `2.9.0` + `minor` changeset → `2.10.0`），绝不改共享包版本。
4. **有状态测试污染真实 `~/.kimi-code` 与 macOS 路径别名（2.1.1 / 2.3.1 事故）**：`rotate-token` 测试曾在目录常量未切完前覆盖真实上游状态；macOS 上 `/tmp` → `/private/tmp`、`/var` → `/private/var` 别名导致路径断言失败；纯隐藏目录的临时 `HOME` 还会影响 shell 补全 fixture。跑任何测试前，必须创建 3 个 `realpath` 规范化的临时目录（含至少一个可见子目录）分别绑定 `HOME`、`TEA_CODE_HOME`、`KIMI_CODE_HOME`。
5. **Pre-commit `oxlint --fix` 静默改写与零注释门禁（2.1.1 / 2.10.0）**：`.husky/pre-commit` 的 `oxlint --fix` 曾顺手改写未动上游字节，提交后须复核 diff；`2.10.0+` 全仓 JS/TS 执行零注释检查（`scripts/check-comments.mjs`）且禁止测试直接写 `process.env`（改用 `vi.stubEnv`）。
6. **`pnpm exec changeset version --help` 直接写盘（2.3.1 踩坑）**：该命令会直接执行版本化而非打印帮助，严禁用于查帮助；需要预览版本化时必须在隔离副本中运行。
7. **ACP `clientIdentity` 不自动填充模型请求头（2.3.1 踩坑）**：只传 `bootstrap.clientIdentity` 只改认证身份，不改模型 HTTP 请求头；必须在 `packages/acp-server/src/start.ts` 同步注入带 `restrictToManagedBaseUrl: true` 的 `IHostRequestHeaders`，并直接断言出站请求载荷。
8. **官方插件市场 ZIP 直读 `KIMI_CODE_HOME`（2.3.1 踩坑）**：官方市场下发的是远程 ZIP 而非仅仓内源码，其 launcher 读取 `KIMI_CODE_HOME`。`packages/agent-core-v2/src/app/plugin/manager.ts` 必须同时将子进程 `KIMI_CODE_HOME` 和 `TEA_CODE_HOME` 覆写为 Tea home，且每轮发布须实测真实市场 ZIP 隔离。
9. **发版 PR 权限与 npm 缓存传播分离（2.3.1 / 2.3.2 踩坑）**：Actions 缺权限未自动建 PR 时，按同一头尾手工建 `changeset-release/tea/moonshot-<N>` → `tea/moonshot-<N>`（**禁止**把新线合进旧线）；npm metadata 与 tarball 传播存在数分钟延迟，必须以干净临时 `HOME` 实际 `npm install` 通过为准。
10. **上游基线超时/flaky 测试判归属（2.1.1 / 2.3.2 经验）**：本地复现并发 watcher 或 fake-clock 超时时，先在干净上游 tag 用相同规范化临时 `HOME` 复现对照；不得靠删改/弱化断言取绿。
11. **Release Note 严禁 `@` 上游作者与 `CHANGELOG.md` 同名标题冲突（2.10.0 事故）**：上游 `.changeset/config.json` 使用 `@changesets/changelog-github` 会生成 `Thanks [@upstream-author](...)!`；更重要的是，上游 tag 的 `apps/kimi-code/CHANGELOG.md` 原本就带有 `## <VER>`（含大量上游 `@author`），`changeset version` 在顶部追加新 `## <VER>` 后会形成两个同名标题，`changesets/action@v1` 解析时后出现的同名节会覆盖前面，导致 GitHub Release 误发上游带 `@` 的正文。**必须**将 `.changeset/config.json` 切为 `"@changesets/cli/changelog"`，并在发版前将上游 `apps/kimi-code/CHANGELOG.md` 中既有的 `## <VER>` 改名为 `## <VER> (upstream)`，确保 `## <VER>` 全文件唯一且零 `@username` 提及（由 `scripts/check-rebrand.mjs` pre/post-release 双阶段门禁强制校验）。

---

## 2. 本仓库审查 Pass 与项目级 Skill 接线

### 强制审查 Pass（同步/发版前逐项闭合）

- **Pass 1 — 机械门禁、基线与切线一致性**：
  - `tea-guard check --all --format agent` 退出码 `0`（同时校验 `CONTRACT.md` / `REVIEW.md` 中所有接缝路径未因上游重构而失配）。
  - `tea-guard check --diff <TAG> --format agent` 退出码 `0`（触发 `co-change/cutline-sync`）。
  - `node scripts/check-rebrand.mjs --base <TAG> --branch tea/moonshot-<N> --version <VER>`（发版 PR 合并前加 `--pre-release`）退出码 `0`：确认 `<TAG>` 祖先关系、12 处切线字面量一致（含 `.changeset/config.json` 使用 `@changesets/cli/changelog`）、无旧线残留、`apps/desktop` 与 `packages/app-*` 零差异、共享包版本 0 变更、pending changeset 已改挂 `@futuretea/tea-code` 且精确 `+1` 到达 `<VER>`、`apps/kimi-code/CHANGELOG.md` 不存在重复 `## <VER>` 冲突（pre-release 为 0 个、post-release 恰为 1 个）且 changesets / `## <VER>` 段落无 `@` 上游作者、无未归属 diff。
- **Pass 2 — 四目录隔离矩阵与共存**：
  - 在规范化临时 `HOME` 下验证 4 种组合（均未设 / 仅 `TEA_CODE_HOME` / 仅 `KIMI_CODE_HOME` / 同时设置）：确认只读写 Tea home、上游测试目录内容 0 改动、普通启动不探测 `~/.kimi`、显式 `tea-code migrate` 正常、官方市场插件 ZIP 遵守隔离。
- **Pass 3 — 出站 Kimi 身份与显示品牌载荷**：
  - 覆盖 CLI/TUI、v2 print、ACP、Web/kap-server、SDK 自定义身份；直接断言发往 Kimi 的请求/遥测载荷中 `version`/`client_version`/Host identity/UA 版本等于 `<VER>` 且保留上游产品 token 与 Web 后缀，SDK 自定义身份保持原值，第三方 baseUrl 不泄漏 Kimi 托管头。
- **Pass 4 — 打包、版本与提交快照复核**：
  - 运行 `pnpm lint`、受影响的 `typecheck`、隔离环境 `test`、`node --test scripts/release.test.mjs scripts/release-trigger.test.mjs`、`apps/kimi-code` 构建与 `smoke`、打包并实测 `tea-code --version` 与安装入口；提交后核对 `git diff <TAG>..HEAD` 未被 pre-commit autofix 污染。

### 项目级 Skill 接线（来源：`.agents/skills/`）

- 改动 `apps/kimi-code/src/tui/**` 前 **MUST** 加载 `$[write-tui]`。
- 改动或裁剪 `.changeset/**` 前 **MUST** 加载 `$[gen-changesets]`。
- 创建或更新 PR 前 **MUST** 加载 `$[write-pr]`；执行 PR 审查时加载 `$[review-pr]`。
- 改动 `docs/**` 用户文档时按需加载 `$[gen-docs]` / `$[translate-docs]`；发版前预览 changelog 可加载 `$[pre-changelog]`。

---

## 3. 仓库级严重级校准（仅列与通用 P0/P1/P2 的差异）

| 级别 | 本仓库特定判定标准 |
|------|--------------------|
| **P0（阻断）** | 任何读写 `~/.kimi-code` 或继承父环境 `KIMI_CODE_HOME` 的泄漏；改动 `apps/desktop/**` 或 `packages/app-*/**`；合入非 `<TAG>` 基线（如 `main`）或误改共享包版本；12 处切线文件任一残留旧 `tea/moonshot-*`；发往 Kimi 的版本/产品 token 错误或向第三方 baseUrl 泄漏 Kimi 托管头；`.github/workflows/release.yml` 复活 desktop/native/vscode/docs-deploy；将新发行线合入旧发行线；在 release note、新发 CHANGELOG 段落或 pending changeset 中 `@` 上游作者、在 `apps/kimi-code/CHANGELOG.md` 留下重复 `## <VER>` 标题，或在 `.changeset/config.json` 恢复 `@changesets/changelog-github` |
| **P1（显著缺陷）** | 相对 `<TAG>` 存在无法归入 `CONTRACT.md` 4 类 + 治理白名单的 diff；新增宿主入口漏传 `forwardTeaCodeHome: true`；测试只断言辅助函数而未验证真实出站载荷或未隔离 3 个临时目录；上游挪动接缝路径后未同步更新 `CONTRACT.md` |
| **P2（可延后）** | 仅注释/文档措辞微调；不改变隔离、身份、发布与最小 diff 边界的局部整洁度建议 |

---

## 4. 跳过路径（不报常规 code-review finding）

- `apps/desktop/**`、`packages/app-*/**`（上游 Web/Desktop UI，只校验相对 `<TAG>` 零差异）
- `pnpm-lock.yaml`
- `apps/vscode/**`（非 Tea Code 发行范围，不要求做 Tea re-brand）
