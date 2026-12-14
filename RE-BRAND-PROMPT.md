# Re-brand Goal Prompt（契约驱动切线入口）

目标：把 `futuretea/kimi-code` 同步到指定上游官方 tag，产出可独立发布 `@futuretea/tea-code@<VER>` 的最小发行线（上游无需感知，不做长期功能分叉）。

## 本轮填空

填入：
- 上游官方 tag：`<TAG>`（解引用 commit `<SHA>`）
- 目标 Tea 版本：`<VER>`（必须等于 `<TAG>` 版本号，且确认 npm 尚未发布）
- 新发行分支：`tea/moonshot-<N>`
- 上一轮对照分支：`tea/moonshot-<PREV>`（最小 diff 与 5 个治理文件的迁移来源，**禁止**将新线合入旧线）

已发布对照：`2.10.0` / `tea/moonshot-2100`、`2.4.1` / `tea/moonshot-241`、`2.4.0` / `tea/moonshot-240`、`2.3.2` / `tea/moonshot-232`、`2.3.1` / `tea/moonshot-231`。

> **基线硬约束**：功能基线只使用 `<TAG>`（`<SHA>`）。fork `main` 和上游 `main` **都不是**基线，严禁合入 `main` 上 `<TAG>` 之后的提交。

---

## 单一事实源（执行前必读）

不要把架构规范或历史经验重新手写进临时提示词，直接消费本发行线根目录的 4 个文件：

1. **架构边界、原语与禁区**：`CONTRACT.md`（4 类允许差异 + 发行治理豁免、唯一入口原语表、明确非目标）
2. **历史踩坑、审查 Pass 与发版门禁**：`REVIEW.md`（先读消费协议与 11 条付过代价的坑，再按 4 道 Pass 验收）
3. **静态机械门禁**：`tea-guard.yaml`（零 plugin，`tea-guard check --all --format agent` 与 `--diff <TAG>`）
4. **动态基线/切线/diff 校验**：`scripts/check-rebrand.mjs`（校验 `<TAG>` 祖先、12 处切线字面量、Web/Desktop UI 零改动、共享包版本、changesets 改挂与精确 `+1` bump 裁剪、diff 归类）

---

## 标准 Rebase 5 步流

1. **建线并迁移最小 diff**
   - 从 `<TAG>`（`<SHA>`）切出新 worktree 与分支 `tea/moonshot-<N>`（不得从 `main` 切，不得把新线合进旧线）。
   - 将上一轮 `tea/moonshot-<PREV>` 的最小 re-brand 变更与 5 个治理文件（`CONTRACT.md`、`REVIEW.md`、`tea-guard.yaml`、`RE-BRAND-PROMPT.md`、`scripts/check-rebrand.mjs`）移植到新线。
   - 按 `CONTRACT.md` 同步 12 处切线字面量至 `tea/moonshot-<N>`，并确保 `.changeset/config.json` 使用 `"@changesets/cli/changelog"`（禁用 `@changesets/changelog-github`）；将上游 `apps/kimi-code/CHANGELOG.md` 中已存在的 `## <VER>` 重命名为 `## <VER> (upstream)`，避免发版后形成重复 `## <VER>` 标题导致 `changesets/action` 误发上游带 `@author` 的 Release Note；将 `apps/kimi-code/package.json` 置为距 `<VER>` 恰好 1 步的 pre-release 版本（连续迭代沿用上一已发布 Tea 版本；跨多版本跳跃如 `2.4.1 → 2.10.0` 则置为 `2.9.0`），并配置指向 `@futuretea/tea-code` 的 changeset 使其单次 `changeset version` 精确到达 `<VER>`（不改共享包版本，且文案严禁 `@` 上游作者）。
2. **机械门禁初筛（秒级定位上游变动）**
   - 运行 `tea-guard check --all --format agent`：用 `docs` 检查发现上游重构挪动的接缝文件，用 `graph`/`pattern` 发现上游新增的 `resolveKimiHome`、裸 `KIMI_CODE_HOME` / `.kimi-code`、复活的 CDN 更新器或非 npm-only release job。
   - 运行 `tea-guard check --diff <TAG> --format agent`：校验 12 处切线文件 `co-change` 同步。
   - 运行 `node scripts/check-rebrand.mjs --base <TAG> --branch tea/moonshot-<N> --version <VER> --pre-release`：校验祖先基线、12 处字面量、Web/Desktop UI 零改动、changesets 与 diff 归类。
3. **按契约修补并同步更新 `CONTRACT.md`**
   - 仅针对门禁暴露点及上游新增宿主/出站路径做最小修补；凡不属于 `CONTRACT.md` 允许范围的 diff 一律回归上游。
   - 若上游移动了接缝文件或新增了宿主入口，**在同一次改动内**更新 `CONTRACT.md`、`tea-guard.yaml`、`scripts/check-rebrand.mjs` 并重跑门禁至退出码 `0`。
4. **隔离环境验收（按 `REVIEW.md` 4 道 Pass）**
   - 在 `realpath` 规范化的 3 个独立临时目录（`HOME` / `TEA_CODE_HOME` / `KIMI_CODE_HOME`）下执行 `pnpm lint`、受影响的 typecheck 与测试、打包、smoke 及 4-home 矩阵 / 出站载荷 / 官方插件市场 ZIP 验证。
   - 提交后复核 `git diff <TAG>..HEAD` 未被 pre-commit `oxlint --fix` 污染。
5. **授权发版与安装核验**
   - 未获明确授权不执行提交、推送、打 tag 或发版。
   - 获授权后按 `REVIEW.md` 走 `changeset-release/tea/moonshot-<N>` → `tea/moonshot-<N>` version PR 触发 `release.yml`（`candidate` 自检 + npm 发布）；发布或编辑 GitHub Release Note 时严禁 `@` 上游作者；发布后重跑 `node scripts/check-rebrand.mjs --base <TAG> --branch tea/moonshot-<N> --version <VER>`，并在干净临时 `HOME` 实测 `npm install @futuretea/tea-code@<VER>`。

---

## 交付形式要求

每轮执行仅输出单一、边界清晰的执行摘要/验收回执：列出基线 `<TAG>`/`<SHA>`、相对 `<TAG>` 的差异归类结果、`tea-guard` 与 `check-rebrand.mjs` 输出、测试与打包证据、以及回滚边界。发现「最小 re-brand」与上游新行为冲突时，优先保留上游功能，将需人类拍板的产品取舍显式列出。
