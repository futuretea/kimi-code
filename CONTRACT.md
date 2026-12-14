# Tea Code Fork Contract

本契约定义 `futuretea/kimi-code` 发行版（`@futuretea/tea-code` / `tea-code`）在每条发行线 `tea/moonshot-<N>` 上**已落地且必须守住**的最小化边界、唯一原语入口与不变量。

- **定位**：将 fork 收敛为上游无需感知的最小发行版，功能严格等同于目标上游 `@moonshot-ai/kimi-code@<VER>` tag。
- **自包含发行线**：每条 `tea/moonshot-<N>` 直接携带本契约、审查清单与门禁配置；下一轮切线直接以最新已发布的 `tea/moonshot-<PREV>` 为迁移与契约来源，不再维护额外中转分支。
- **变更约定**：当上游重构移动接缝路径、新增宿主入口或变更原语边界时，**MUST** 在同一次同步改动内更新本文件，避免契约与代码漂移（详见 `$[repo-contract]`）。
- **不改上游 `AGENTS.md`**：本仓保持上游 `AGENTS.md` 零改动以消除 rebase 冲突；发行治理与审查入口固定由根目录 `CONTRACT.md`、`REVIEW.md`、`tea-guard.yaml`、`RE-BRAND-PROMPT.md` 与 `scripts/check-rebrand.mjs` 承载。

---

## 1. 允许差异边界（4 类业务差异 + 1 类发行治理豁免）

对比目标上游 tag `@moonshot-ai/kimi-code@<VER>`，除下列 5 类外不得存在无归属 diff：

| 类别 | 允许范围 | 不可触碰的禁区 |
|------|----------|----------------|
| 1. 直接 CLI / 发行品牌 | npm 包名 `@futuretea/tea-code`、bin `tea-code`、CLI/TUI/ACP 直接面向用户的品牌文案与恢复命令、直接操作文档 | 浏览器 Web / Desktop UI（`apps/desktop` 与 `packages/app-*` 须与目标 tag 零差异；CLI `web-dist/` 随构建同步）、OpenAPI/AsyncAPI 标题、内置 skill ID、内部变量/函数名 |
| 2. 用户运行目录隔离 | `TEA_CODE_HOME` 优先、默认 `~/.tea-code`，忽略父进程 `KIMI_CODE_HOME`；插件子进程双写隔离；`packages/testkit` 测试隔离夹具同步隔离 `TEA_CODE_*` | 自动迁移/读写 `~/.kimi-code`、普通启动探测 `~/.kimi`、改名项目级 `.kimi-code/`、改名 `kimi-code.log` / `kimi-debug-*.zip` 等上游兼容文件名 |
| 3. 独立发行配置 | npm-only 发布配置（`.github/workflows/release.yml`、`.github/workflows/ci.yml`、`.github/workflows/_native-build.yml`、`.changeset/config.json`、`scripts/release-trigger.mjs`、`scripts/release-trigger.test.mjs`、`scripts/version-release.mjs`、`scripts/release.mjs`、`scripts/release.test.mjs`、`apps/kimi-code/package.json`、`package.json`）、npm registry 自更新；`.changeset/config.json` 固定使用 `@changesets/cli/changelog`（禁止 `@` 上游作者），并在发版前将上游 `apps/kimi-code/CHANGELOG.md` 中既有的 `## <VER>` 重命名为 `## <VER> (upstream)` 以防同名冲突 | 修改共享包（`packages/*/package.json`）版本、新增非 Changesets 发布旁路、恢复自动 desktop/native release / `vscode-publish.yml` / `deploy-docs`、新增 `UPSTREAM_VERSION` 映射、在 release note / CHANGELOG / `.changeset/*.md` 中 `@` 上游作者、在 `apps/kimi-code/CHANGELOG.md` 留下重复 `## <VER>` 标题或恢复 `@changesets/changelog-github` |
| 4. 上游 Kimi 出站身份 | 默认 Kimi 客户端身份版本 = Tea 发行版本 = 目标上游 tag 版本；保留上游产品 token、协议前缀与 Web 后缀；ACP 显示名与网络身份分离 | 篡改 Kimi 服务端协议/认证语义、覆盖 SDK 调用方自定义身份、把 Kimi 托管请求头泄漏给第三方 baseUrl |
| 5. 发行治理文件（豁免） | `CONTRACT.md`、`REVIEW.md`、`tea-guard.yaml`、`RE-BRAND-PROMPT.md`、`scripts/check-rebrand.mjs`（均不进入 `apps/kimi-code` npm 打包产物） | 不得修改上游 `AGENTS.md` 或在发行线提交 `.project/`、`.tmp/`、临时草稿 |

---

## 2. 系统级接缝与依赖视图

```mermaid
flowchart TD
  subgraph TeaHosts["Tea Code 宿主入口（忽略父环境 KIMI_CODE_HOME）"]
    CLI["apps/kimi-code/src/cli/main.ts<br/>run-shell / run-v2-print / acp / web / command-harness"]
    VIS["apps/vis/server/src/config.ts"]
    HOME["唯一目录原语<br/>apps/kimi-code/src/utils/data-dir.ts"]
    BRAND["唯一品牌/身份常量<br/>apps/kimi-code/src/constant/app.ts"]
    UPD["npm 自更新<br/>apps/kimi-code/src/cli/update/*"]
  end

  subgraph SharedPackages["共享包（保持上游默认兼容，按 flag 开启 Tea 行为）"]
    SDK["packages/node-sdk/src/sdk-rpc-client-v2.ts"]
    ACP["packages/acp-server/src/start.ts"]
    KAP["packages/kap-server/src/start.ts"]
    BOOT["packages/agent-core-v2/src/app/bootstrap/bootstrap.ts<br/>HostArgs.forwardTeaCodeHome"]
    PLUG["PluginManager<br/>packages/agent-core-v2/src/app/plugin/manager.ts"]
    RG["GlobTool / GrepTool / ProjectFsService → shareBinRg.ts"]
    SKILL["BuiltinSkillSource"]
    HDR["IHostRequestHeaders<br/>restrictToManagedBaseUrl"]
    OUT["ProviderCatalog / WebSearch / WebFetch / SessionTitle"]
  end

  CLI --> HOME
  CLI --> BRAND
  CLI --> UPD
  CLI -->|"homeDir + forwardTeaCodeHome: true"| SDK
  CLI -->|"homeDir + clientIdentity + forwardTeaCodeHome: true"| ACP
  CLI -->|"homeDir + forwardTeaCodeHome: true"| KAP
  CLI -->|"homeDir + forwardTeaCodeHome: true"| BOOT
  SDK --> BOOT
  ACP --> BOOT
  ACP --> HDR
  KAP --> BOOT
  BOOT --> PLUG
  BOOT --> RG
  BOOT --> SKILL
  HDR -->|"仅限 Kimi 托管域名"| OUT
```

---

## 3. 既有原语与唯一闸口表

| 原语名 | 唯一入口路径 | 守住的不变量 | 禁止绕过的底层方式与对应门禁 |
|--------|--------------|--------------|------------------------------|
| **Tea 用户目录解析** | `apps/kimi-code/src/utils/data-dir.ts`（`getDataDir`、`KIMI_CODE_HOME_ENV='TEA_CODE_HOME'`、`KIMI_CODE_DATA_DIR_NAME='.tea-code'`）；`apps/kimi-code/src/utils/paths.ts` 与 `apps/kimi-code/src/constant/app.ts` 仅重导出；`apps/vis/server/src/config.ts` 独立保持同语义 | 优先级严格为 `TEA_CODE_HOME` > `~/.tea-code`，完全忽略父环境 `KIMI_CODE_HOME`；`apps/kimi-code/src/cli/main.ts` 启动即钉死 `process.env['TEA_CODE_HOME'] = getDataDir()`；`apps/kimi-code/src/utils/region.ts`、`apps/kimi-code/src/utils/plugin-marketplace.ts`、`apps/kimi-code/src/cli/sub/doctor.ts`、`apps/kimi-code/src/cli/sub/web/rotate-token.ts` 等均显式使用 `getDataDir()` | 禁止在 `apps/kimi-code/src/**` 与 `apps/vis/server/src/**` 导入或调用 `resolveKimiHome`（`tea-guard`: `graph/forbid/no-resolve-kimi-home` 与 `pattern/no-resolve-kimi-home-subpath`）；禁止出现代码字面量 `KIMI_CODE_HOME` 或 `.kimi-code`（`tea-guard`: `pattern/no-raw-kimi-home-env`、`pattern/no-raw-kimi-dotdir`） |
| **引擎态目录透传** | `packages/agent-core-v2/src/app/bootstrap/bootstrap.ts` 的 `HostArgs.forwardTeaCodeHome`，由 11 处 Tea 宿主入口（`apps/kimi-code/src/cli/main.ts`、`apps/kimi-code/src/cli/run-shell.ts`、`apps/kimi-code/src/cli/v2/run-v2-print.ts`、`apps/kimi-code/src/cli/sub/acp.ts`、`apps/kimi-code/src/cli/sub/web/run.ts`、`apps/kimi-code/src/cli/sub/command-harness.ts`、`apps/kimi-code/src/cli/sub/login-flow.ts`、`apps/kimi-code/src/cli/sub/provider.ts`、`apps/kimi-code/src/cli/sub/session.ts`、`apps/kimi-code/src/cli/update/config-channel.ts`、`apps/kimi-code/src/session-import/command.ts`）经 `packages/node-sdk/src/types.ts`、`packages/node-sdk/src/sdk-rpc-client-v2.ts`、`packages/acp-server/src/start.ts`、`packages/kap-server/src/start.ts` 透传 | 共享包在未传该标志时维持上游默认行为；Tea 宿主开启 `forwardTeaCodeHome: true` 后统一驱动：① `packages/agent-core-v2/src/app/plugin/manager.ts`（经 `packages/agent-core-v2/src/app/plugin/pluginService.ts`）对插件 MCP 与 hook 子进程同时注入 `KIMI_CODE_HOME` 与 `TEA_CODE_HOME` 指向 Tea home；② `packages/agent-core-v2/src/agent/tools/os/glob/globTool.ts`、`packages/agent-core-v2/src/agent/tools/os/grep/grepTool.ts` 与 `packages/agent-core-v2/src/project/projectFs/fsService.ts`（经 `packages/agent-core-v2/src/program/programWorkdirs.ts`）向 `packages/agent-core-v2/src/environment/shareBinRg.ts`、`packages/agent-core-v2/src/os/backends/node-local/tools/rgLocator.ts`、`packages/agent-core-v2/src/project/projectFs/internal/rgLocator.ts`、`packages/agent-core-v2/src/os/backends/node-local/tools/fdLocator.ts` 传 `shareDir`；③ `packages/agent-core-v2/src/features/skill/catalog/builtinSkillSource.ts` 运行时改写内置 skill 目录提示；④ `packages/node-sdk/src/config/toml.ts` 写入 Tea 配置头 | 禁止在共享包里直接把默认目录硬改为 `~/.tea-code`（破坏上游 SDK 兼容）；禁止新增宿主入口漏传 `forwardTeaCodeHome: true`（`REVIEW.md` Pass 2 & Pass 3 人工/测试复核） |
| **显示品牌与 Kimi 出站身份分离** | `apps/kimi-code/src/constant/app.ts`（`PRODUCT_NAME='Tea Code'`、`CLI_COMMAND_NAME='tea-code'`、`NPM_PACKAGE_NAME='@futuretea/tea-code'`、`CLI_USER_AGENT_PRODUCT='kimi-code-cli'`、`ACP_NETWORK_PRODUCT='Kimi Code CLI'`）+ `packages/agent-core-v2/src/features/providerCatalog/catalog/model/host-request-headers.ts`（`restrictToManagedBaseUrl`） | 展示名与包名归 Tea Code（ACP 显示 `Tea Code CLI/<VER>`）；所有默认发往 Kimi 服务的请求头/UA/OAuth/遥测保留上游产品 token 与 Web 后缀、版本严格等于 `<VER>`（`apps/kimi-code/src/cli/main.ts` 设 `KIMI_MSH_VERSION ??= version`）；`packages/acp-server/src/start.ts`、`packages/acp-server/src/server.ts`、`packages/acp-server/src/auth-methods.ts` 分离显示与网络身份并由 `IHostRequestHeaders` 供 `packages/agent-core-v2/src/features/providerCatalog/catalog/providerCatalogService.ts`、`packages/agent-core-v2/src/features/web/app/webSearch/webSearchService.ts`、`packages/agent-core-v2/src/features/web/app/webService.ts`、`packages/agent-core-v2/src/features/sessionTitle/sessionTitleService.ts` 使用，非托管 baseUrl 不带 Kimi 托管头 | 禁止引入 `UPSTREAM_VERSION` / `getUpstreamVersion`（`tea-guard`: `pattern/no-upstream-version-mapping`）；禁止改写 `CLI_USER_AGENT_PRODUCT` / `CLI_MSH_PLATFORM`；禁止在 `apps/kimi-code/src/constant/app.ts` 与 `apps/kimi-code/package.json` 残留 `@moonshot-ai/kimi-code`（`tea-guard`: `pattern/no-upstream-pkg-name-in-app`） |
| **npm-only 自更新** | `apps/kimi-code/src/cli/update/cdn.ts`（`fetchNpmChannelFeed`）、`apps/kimi-code/src/cli/update/refresh.ts`、`apps/kimi-code/src/cli/update/cache.ts`、`apps/kimi-code/src/cli/update/types.ts`、`apps/kimi-code/src/cli/update/rollout.ts`、`apps/kimi-code/src/cli/update/preflight.ts` | 自更新只查询 npm registry 上的 `@futuretea/tea-code`，缓存 `source` 固定为 `'npm-registry'`，设备 ID 从 `getDataDir()` 读取；不下载上游原生发行包 | 禁止在 `apps/kimi-code/src/cli/update/**` 恢复 `source: 'cdn'` 或 `z.literal('cdn')`（`tea-guard`: `pattern/no-cdn-update-source`）；禁止恢复 `apps/kimi-code/package.json` 的 `postinstall`（`scripts/check-rebrand.mjs`） |
| **显式旧版迁移隔离** | `apps/kimi-code/src/cli/run-shell.ts`（仅 `runOptions.migrateOnly === true` 分支）+ `apps/kimi-code/src/migration/run-headless.ts` + `packages/migration-legacy/src/run-migration.ts`（`conflictNoticeHome`） | 普通启动绝不探测旧 Python `~/.kimi` 或 `~/.kimi-code`；仅用户显式执行 `tea-code migrate` 时探测旧 Python 目录，且冲突提示指向 Tea home | 禁止将 `detectPendingMigration` 放回普通启动路径，禁止扩展为读取 `~/.kimi-code`（`REVIEW.md` Pass 2 验证） |
| **发行切线与发布门禁** | 12 处切线文件：`.github/workflows/ci.yml`、`.github/workflows/release.yml`、`.changeset/config.json`、`scripts/release-trigger.mjs`、`scripts/release-trigger.test.mjs`、`scripts/version-release.mjs`、`scripts/release.mjs`、`scripts/release.test.mjs`、`apps/kimi-code/package.json`、`README.md`、`README.zh-CN.md`、`apps/kimi-code/README.md`；辅以 `.github/workflows/_native-build.yml`、`package.json` | 12 处切线字面量必须原子同步指向同一 `tea/moonshot-<N>`；`.github/workflows/release.yml` 保持 npm-only，由合并 `changeset-release/tea/moonshot-<N>` → `tea/moonshot-<N>` 触发 `candidate`（校验 `release-trigger.mjs`、`release.mjs check`、单测）后执行 npm 发布；`.changeset/config.json` 固定使用 `@changesets/cli/changelog`，发版前将上游 `apps/kimi-code/CHANGELOG.md` 既有的 `## <VER>` 改名为 `## <VER> (upstream)`，保证发版后全文件恰有 1 个 `## <VER>` 且 release note / 该小节 / pending changeset 严禁 `@` 上游作者；`apps/desktop` 与 `packages/app-*` 与目标 tag 零差异；共享包版本不变 | 禁止单改部分切线文件（`tea-guard`: `co-change/cutline-sync`）；禁止 `.github/workflows/release.yml` 复活 `desktop-build.yml` / `vscode-publish.yml` / `deploy-docs` / `publish-native-assets` / `native-artifacts` / `refs/heads/release/`（`tea-guard`: `pattern/no-upstream-release-jobs`）；禁止恢复 `@changesets/changelog-github` 或在 changeset / release note 中 `@` 上游作者（`tea-guard`: `pattern/no-github-changelog-author-mentions`、`pattern/no-author-mention-in-changesets`）；基线祖先、12 处字面量一致性、Web/Desktop UI 零改动、共享包版本、`CHANGELOG.md` `## <VER>` 唯一性与无 `@mention` 由 `scripts/check-rebrand.mjs` 强制校验 |
