#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const GOVERNANCE_FILES = new Set([
  'CONTRACT.md',
  'REVIEW.md',
  'tea-guard.yaml',
  'RE-BRAND-PROMPT.md',
  'scripts/check-rebrand.mjs',
]);

const RELEASE_PATTERNS = [
  /^\.changeset\//,
  /^\.github\/workflows\/(ci|release|_native-build)\.yml$/,
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^apps\/kimi-code\/package\.json$/,
  /^apps\/kimi-code\/CHANGELOG\.md$/,
  /^apps\/kimi-code\/scripts\//,
  /^scripts\/(release-trigger|release|version-release)(\.test)?\.mjs$/,
];

const DOC_PATTERNS = [
  /^README(\.zh-CN)?\.md$/,
  /^apps\/kimi-code\/README\.md$/,
  /^docs\//,
];

const RUNTIME_TEST_PATTERNS = [
  /^apps\/kimi-code\/(src|test)\//,
  /^apps\/vis\//,
  /^packages\/acp-server\/package\.json$/,
  /^packages\/(acp-server|agent-core-v2|kap-server|migration-legacy|node-sdk|testkit)\/(src|test)\//,
];

const STALE_BRANCH_EXEMPT = [
  /(^|\/)CHANGELOG\.md$/,
  /^docs\/.+\/changelog\.md$/,
];

const IGNORED_UNTRACKED_PREFIXES = ['.project/', '.tmp/', 'enhancements/'];
const BUMP_RANK = { patch: 1, minor: 2, major: 3 };

function escapeRegex(value) {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseArgs(argv) {
  const opts = { root: process.cwd(), preRelease: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--pre-release') {
      opts.preRelease = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--base' || arg === '--branch' || arg === '--version' || arg === '--root') {
      const value = argv[++i];
      if (!value || value.startsWith('-')) throw new Error(`Missing or invalid value for ${arg}`);
      opts[arg.slice(2)] = value;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  for (const key of ['base', 'branch', 'version']) {
    if (!opts[key]) throw new Error(`Missing required option --${key}`);
  }
  opts.root = resolve(opts.root);
  return opts;
}

function git(root, args, allowFailure = false) {
  try {
    return {
      ok: true,
      stdout: execFileSync('git', ['-C', root, ...args], {
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trimEnd(),
    };
  } catch (error) {
    if (allowFailure) return { ok: false, stdout: '', stderr: String(error.stderr ?? error.message) };
    throw new Error(`git ${args.join(' ')} failed: ${String(error.stderr ?? error.message).trim()}`, { cause: error });
  }
}

function readText(root, relPath) {
  const full = join(root, relPath);
  if (!existsSync(full)) return null;
  return readFileSync(full, 'utf-8');
}

function parseJsonSafe(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

function parseSemver(version) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function expectedBumpLevel(fromVer, toVer) {
  const a = parseSemver(fromVer);
  const b = parseSemver(toVer);
  if (!a || !b) return null;
  if (b[0] === a[0] + 1 && b[1] === 0 && b[2] === 0) return 'major';
  if (b[0] === a[0] && b[1] === a[1] + 1 && b[2] === 0) return 'minor';
  if (b[0] === a[0] && b[1] === a[1] && b[2] === a[2] + 1) return 'patch';
  return null;
}

function listUntracked(root, pathspecs = []) {
  const args = ['ls-files', '--others', '--exclude-standard'];
  if (pathspecs.length > 0) args.push('--', ...pathspecs);
  return git(root, args)
    .stdout.split('\n')
    .filter((p) => p && !IGNORED_UNTRACKED_PREFIXES.some((prefix) => p.startsWith(prefix)));
}

function resolveBase(root, base) {
  const resolved = git(root, ['rev-parse', '--verify', `${base}^{commit}`], true);
  if (!resolved.ok) return { ok: false, sha: null };
  return { ok: true, sha: resolved.stdout.trim() };
}

function checkBaseAncestry(root, base, baseSha) {
  if (!baseSha) {
    return { id: 'base-ancestry', ok: false, detail: `Cannot resolve --base ref '${base}'` };
  }
  const isAnc = git(root, ['merge-base', '--is-ancestor', baseSha, 'HEAD'], true);
  return {
    id: 'base-ancestry',
    ok: isAnc.ok,
    detail: isAnc.ok
      ? `${base} (${baseSha.slice(0, 10)}) is an ancestor of HEAD`
      : `${base} (${baseSha.slice(0, 10)}) is NOT an ancestor of HEAD (wrong upstream base, e.g. merged main instead of tag)`,
  };
}

function checkCutlineLiterals(root, branch) {
  const esc = escapeRegex(branch);
  const errors = [];
  const mustMatch = (relPath, check, desc) => {
    const text = readText(root, relPath);
    if (text === null) {
      errors.push(`${relPath}: missing file`);
      return;
    }
    const outcome = check(text);
    if (outcome !== true) errors.push(`${relPath}: ${typeof outcome === 'string' ? outcome : desc}`);
  };

  mustMatch('.github/workflows/ci.yml', (t) => new RegExp(`^\\s*-\\s+${esc}\\s*$`, 'm').test(t), `missing push branch '${branch}'`);
  mustMatch(
    '.github/workflows/ci.yml',
    (t) => new RegExp(`^\\s*group:.*refs/heads/${esc}'`, 'm').test(t),
    `missing refs/heads/${branch} in concurrency.group`,
  );
  mustMatch(
    '.github/workflows/release.yml',
    (t) => new RegExp(`branches:\\s*\\['${esc}'\\]`).test(t),
    `missing push branches: ['${branch}']`,
  );
  mustMatch(
    '.github/workflows/release.yml',
    (t) => (t.match(new RegExp(`github\\.ref == 'refs/heads/${esc}'`, 'g')) ?? []).length >= 2,
    `expected at least 2 job if-guards matching refs/heads/${branch} (version + candidate)`,
  );
  mustMatch(
    '.changeset/config.json',
    (t) => {
      const parsed = parseJsonSafe(t);
      if (!parsed.ok) return `invalid JSON (${parsed.error})`;
      const changelog = parsed.value.changelog;
      const usesLocalChangelog =
        changelog === '@changesets/cli/changelog' ||
        (Array.isArray(changelog) && changelog.length === 2 && changelog[0] === '@changesets/cli/changelog');
      return parsed.value.baseBranch === branch && usesLocalChangelog;
    },
    `baseBranch must be '${branch}' and changelog must be '@changesets/cli/changelog' (never '@changesets/changelog-github')`,
  );
  mustMatch('scripts/release-trigger.mjs', (t) => t.includes(`branch !== '${branch}'`), `missing branch !== '${branch}' guard`);
  mustMatch('scripts/release-trigger.test.mjs', (t) => t.includes(`const branch = '${branch}';`), `missing const branch = '${branch}';`);
  mustMatch('scripts/version-release.mjs', (t) => t.includes(`branch !== '${branch}'`), `missing branch !== '${branch}' guard`);
  mustMatch('scripts/release.mjs', (t) => t.includes(`branch !== '${branch}'`), `missing branch !== '${branch}' guard`);
  mustMatch('scripts/release.test.mjs', (t) => t.includes(`const branch = '${branch}';`), `missing const branch = '${branch}';`);
  mustMatch(
    'apps/kimi-code/package.json',
    (t) => {
      const parsed = parseJsonSafe(t);
      if (!parsed.ok) return `invalid JSON (${parsed.error})`;
      const pkg = parsed.value;
      return (
        pkg.name === '@futuretea/tea-code' &&
        pkg.bin?.['tea-code'] === 'dist/main.mjs' &&
        !pkg.bin?.kimi &&
        pkg.scripts?.postinstall === undefined &&
        typeof pkg.homepage === 'string' &&
        pkg.homepage.includes(`/tree/${branch}/apps/kimi-code`)
      );
    },
    `package.json must set @futuretea/tea-code, bin.tea-code, no postinstall, and homepage pointing to ${branch}`,
  );
  mustMatch('README.md', (t) => new RegExp(`git clone --branch ${esc}\\s`).test(t), `missing git clone --branch ${branch}`);
  mustMatch('README.zh-CN.md', (t) => new RegExp(`git clone --branch ${esc}\\s`).test(t), `missing git clone --branch ${branch}`);
  mustMatch('apps/kimi-code/README.md', (t) => t.includes(`/blob/${branch}/docs/`), `missing /blob/${branch}/docs/ links`);

  return {
    id: 'cutline-literals',
    ok: errors.length === 0,
    detail: errors.length === 0 ? `All 12 cut-line files match ${branch}` : errors.join('; '),
  };
}

function isStaleBranchExempt(relPath, content) {
  if (GOVERNANCE_FILES.has(relPath) || STALE_BRANCH_EXEMPT.some((re) => re.test(relPath))) return true;
  if (
    (relPath === 'scripts/release-trigger.test.mjs' || relPath === 'scripts/release.test.mjs') &&
    (/\bGITHUB_REF(_NAME)?\s*:/.test(content) || /\bbranch:\s*'tea\/moonshot-/.test(content))
  ) {
    return true;
  }
  return false;
}

function collectStaleLiterals(relPath, lineNo, content, branch, stale) {
  if (isStaleBranchExempt(relPath, content)) return;
  const matches = content.match(/tea\/moonshot-[a-zA-Z0-9_-]+/g) ?? [];
  for (const m of matches) {
    if (m !== branch) stale.push(`${relPath}:${lineNo} (${m})`);
  }
}

function checkStaleBranchLiterals(root, branch) {
  const stale = [];
  const grep = git(root, ['grep', '-n', 'tea/moonshot-'], true);
  if (!grep.ok || !grep.stdout) {
    return { id: 'no-stale-branch-literals', ok: false, detail: 'No tea/moonshot- references found in tracked files' };
  }
  for (const line of grep.stdout.split('\n')) {
    const first = line.indexOf(':');
    const second = line.indexOf(':', first + 1);
    if (first === -1 || second === -1) continue;
    collectStaleLiterals(line.slice(0, first), line.slice(first + 1, second), line.slice(second + 1), branch, stale);
  }
  for (const relPath of listUntracked(root)) {
    if (GOVERNANCE_FILES.has(relPath)) continue;
    const text = readText(root, relPath);
    if (!text || !text.includes('tea/moonshot-')) continue;
    text.split(/\r?\n/).forEach((content, idx) => collectStaleLiterals(relPath, String(idx + 1), content, branch, stale));
  }
  return {
    id: 'no-stale-branch-literals',
    ok: stale.length === 0,
    detail: stale.length === 0 ? `Zero stale tea/moonshot-* literals outside exempt files` : `Stale literals: ${stale.join(', ')}`,
  };
}

function checkWebUiUnchanged(root, baseSha) {
  if (!baseSha) return { id: 'web-ui-unchanged', ok: false, detail: 'Skipped: --base ref could not be resolved' };
  const specs = ['apps/desktop', 'packages/app-*'];
  const diff = git(root, ['diff', '--name-only', baseSha, '--', ...specs]).stdout;
  const untracked = listUntracked(root, specs);
  const changed = [...diff.split('\n').filter(Boolean), ...untracked];
  return {
    id: 'web-ui-unchanged',
    ok: changed.length === 0,
    detail:
      changed.length === 0
        ? 'apps/desktop and packages/app-* are unchanged vs base'
        : `Web/Desktop UI differs from base (${changed.length} file(s)): ${changed.slice(0, 5).join(', ')}`,
  };
}

function parseChangesetFrontmatter(content) {
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(content);
  if (!m) return { ok: false, entries: [], error: 'missing or unclosed YAML frontmatter' };
  const entries = [];
  for (const rawLine of m[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const kv = /^['"]?([^'":\s]+)['"]?\s*:\s*['"]?(patch|minor|major)['"]?(?:\s+#.*)?$/.exec(line);
    if (!kv) return { ok: false, entries: [], error: `unparseable frontmatter line '${line}'` };
    entries.push({ pkg: kv[1], bump: kv[2] });
  }
  return { ok: true, entries };
}

function listPendingChangesets(root) {
  const csDir = join(root, '.changeset');
  if (!existsSync(csDir)) return [];
  return readdirSync(csDir).filter((f) => f.endsWith('.md') && f !== 'README.md');
}

function findAuthorMentions(text) {
  const hits = [];
  const re = /(?:^|[^A-Za-z0-9_./@`])@([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)(?=$|[^A-Za-z0-9_/-])/g;
  for (const match of text.matchAll(re)) {
    hits.push(`@${match[1]}`);
  }
  return [...new Set(hits)];
}

function extractChangelogSections(changelog, version) {
  const heading = `## ${version}`;
  const sections = changelog.split(/(?=^## )/m);
  return sections.filter((section) => section.split(/\r?\n/, 1)[0]?.trim() === heading);
}

function checkChangelogForVersion(root, targetVersion, preRelease, errors) {
  const changelogText = readText(root, 'apps/kimi-code/CHANGELOG.md');
  if (!changelogText) {
    errors.push('Missing apps/kimi-code/CHANGELOG.md');
    return;
  }
  const sections = extractChangelogSections(changelogText, targetVersion);
  if (preRelease) {
    if (sections.length > 0) {
      errors.push(
        `apps/kimi-code/CHANGELOG.md already contains ${sections.length} '## ${targetVersion}' section(s); rename upstream heading to '## ${targetVersion} (upstream)' before release`,
      );
    }
    return;
  }
  if (sections.length === 0) {
    errors.push(`apps/kimi-code/CHANGELOG.md is missing section '## ${targetVersion}'`);
    return;
  }
  if (sections.length > 1) {
    errors.push(
      `apps/kimi-code/CHANGELOG.md has ${sections.length} duplicate '## ${targetVersion}' sections; rename upstream heading to '## ${targetVersion} (upstream)'`,
    );
  }
  const mentions = [...new Set(sections.flatMap((section) => findAuthorMentions(section)))];
  if (mentions.length > 0) {
    errors.push(`apps/kimi-code/CHANGELOG.md ## ${targetVersion} contains @mentions: ${mentions.join(', ')}`);
  }
}

function checkVersionAndChangesets(root, targetVersion, preRelease) {
  const pkgText = readText(root, 'apps/kimi-code/package.json');
  if (!pkgText) return { id: 'version-and-changesets', ok: false, detail: 'Missing apps/kimi-code/package.json' };
  const parsedPkg = parseJsonSafe(pkgText);
  if (!parsedPkg.ok) return { id: 'version-and-changesets', ok: false, detail: `Invalid apps/kimi-code/package.json (${parsedPkg.error})` };
  const pkgVersion = parsedPkg.value.version;
  const files = listPendingChangesets(root);

  if (!preRelease) {
    const errors = [];
    if (pkgVersion !== targetVersion) {
      errors.push(`Expected version ${targetVersion}, got ${pkgVersion} (pass --pre-release before version PR merge)`);
    }
    if (files.length > 0) {
      errors.push(`Residual pending changeset(s) on released branch: ${files.join(', ')}`);
    }
    checkChangelogForVersion(root, targetVersion, false, errors);
    return {
      id: 'version-and-changesets',
      ok: errors.length === 0,
      detail: errors.length === 0 ? `apps/kimi-code/package.json version matches ${targetVersion} with 0 pending changesets` : errors.join('; '),
    };
  }

  const maxBump = expectedBumpLevel(pkgVersion, targetVersion);
  if (!maxBump) {
    return {
      id: 'version-and-changesets',
      ok: false,
      detail: `Pre-release version ${pkgVersion} cannot reach ${targetVersion} in a single +1 changeset bump`,
    };
  }

  const errors = [];
  checkChangelogForVersion(root, targetVersion, true, errors);
  let maxSeenRank = 0;
  for (const file of files) {
    const rawContent = readFileSync(join(root, '.changeset', file), 'utf-8');
    const parsed = parseChangesetFrontmatter(rawContent);
    if (!parsed.ok) {
      errors.push(`.changeset/${file}: ${parsed.error}`);
      continue;
    }
    const body = rawContent.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '');
    const mentions = findAuthorMentions(body);
    if (mentions.length > 0) {
      errors.push(`.changeset/${file}: contains forbidden author @mentions: ${mentions.join(', ')}`);
    }
    for (const { pkg, bump } of parsed.entries) {
      if (pkg === '@moonshot-ai/kimi-code') {
        errors.push(`.changeset/${file}: still targets @moonshot-ai/kimi-code`);
      } else if (pkg === '@futuretea/tea-code') {
        const rank = BUMP_RANK[bump];
        if (rank > BUMP_RANK[maxBump]) {
          errors.push(`.changeset/${file}: bump '${bump}' exceeds allowed '${maxBump}' (${pkgVersion} -> ${targetVersion})`);
        }
        if (rank > maxSeenRank) maxSeenRank = rank;
      } else {
        errors.push(`.changeset/${file}: unexpected shared package bump '${pkg}: ${bump}'`);
      }
    }
  }
  if (maxSeenRank === 0) errors.push('No pending .changeset/*.md targeting @futuretea/tea-code');
  else if (maxSeenRank < BUMP_RANK[maxBump]) {
    errors.push(`Pending changesets max bump is too low to reach ${targetVersion} from ${pkgVersion} (need '${maxBump}')`);
  }

  return {
    id: 'version-and-changesets',
    ok: errors.length === 0,
    detail:
      errors.length === 0
        ? `Pre-release ${pkgVersion} -> ${targetVersion} valid (expected bump=${maxBump}, ${files.length} changeset file(s))`
        : errors.join('; '),
  };
}

function checkSharedPackageVersions(root, baseSha) {
  if (!baseSha) return { id: 'shared-package-versions', ok: false, detail: 'Skipped: --base ref could not be resolved' };
  const pkgFiles = git(root, ['ls-files', 'packages/*/package.json']).stdout.split('\n').filter(Boolean);
  const changed = [];
  for (const relPath of pkgFiles) {
    const baseShow = git(root, ['show', `${baseSha}:${relPath}`], true);
    if (!baseShow.ok) continue;
    const curText = readText(root, relPath);
    if (!curText) continue;
    const baseJson = parseJsonSafe(baseShow.stdout);
    const curJson = parseJsonSafe(curText);
    if (!baseJson.ok || !curJson.ok) {
      changed.push(`${relPath} (invalid JSON)`);
      continue;
    }
    if (baseJson.value.version !== curJson.value.version) {
      changed.push(`${relPath} (${baseJson.value.version} -> ${curJson.value.version})`);
    }
  }
  return {
    id: 'shared-package-versions',
    ok: changed.length === 0,
    detail:
      changed.length === 0
        ? `All ${pkgFiles.length} shared packages keep base version`
        : `Shared package versions changed: ${changed.join(', ')}`,
  };
}

function classifyPath(relPath) {
  if (GOVERNANCE_FILES.has(relPath)) return 'governance';
  if (RELEASE_PATTERNS.some((re) => re.test(relPath))) return 'release';
  if (DOC_PATTERNS.some((re) => re.test(relPath))) return 'docs';
  if (RUNTIME_TEST_PATTERNS.some((re) => re.test(relPath))) return 'runtime-and-tests';
  return 'unexpected';
}

function checkDiffClassification(root, baseSha) {
  if (!baseSha) return { id: 'diff-classification', ok: false, detail: 'Skipped: --base ref could not be resolved' };
  const diffFiles = git(root, ['diff', '--name-only', baseSha, '--']).stdout.split('\n').filter(Boolean);
  const all = [...new Set([...diffFiles, ...listUntracked(root)])].toSorted((a, b) => a.localeCompare(b));
  const buckets = { governance: 0, release: 0, docs: 0, 'runtime-and-tests': 0, unexpected: [] };

  for (const file of all) {
    const bucket = classifyPath(file);
    if (bucket === 'unexpected') buckets.unexpected.push(file);
    else buckets[bucket] += 1;
  }

  const summary = `total=${all.length} (runtime=${buckets['runtime-and-tests']}, docs=${buckets.docs}, release=${buckets.release}, governance=${buckets.governance}, unexpected=${buckets.unexpected.length})`;
  return {
    id: 'diff-classification',
    ok: buckets.unexpected.length === 0,
    detail:
      buckets.unexpected.length === 0
        ? summary
        : `${summary}; unexpected: ${buckets.unexpected.slice(0, 15).join(', ')}${buckets.unexpected.length > 15 ? ` (+${buckets.unexpected.length - 15} more)` : ''}`,
  };
}

function printUsage() {
  process.stdout.write(
    'Usage: node scripts/check-rebrand.mjs --base <TAG_OR_SHA> --branch <tea/moonshot-N> --version <VER> [--root <dir>] [--pre-release] [--json]\n',
  );
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n`);
    printUsage();
    process.exit(2);
  }
  if (opts.help) {
    printUsage();
    process.exit(0);
  }

  const base = resolveBase(opts.root, opts.base);
  const results = [
    checkBaseAncestry(opts.root, opts.base, base.sha),
    checkCutlineLiterals(opts.root, opts.branch),
    checkStaleBranchLiterals(opts.root, opts.branch),
    checkWebUiUnchanged(opts.root, base.sha),
    checkVersionAndChangesets(opts.root, opts.version, opts.preRelease),
    checkSharedPackageVersions(opts.root, base.sha),
    checkDiffClassification(opts.root, base.sha),
  ];

  const failed = results.filter((r) => !r.ok);
  if (opts.json) {
    process.stdout.write(`${JSON.stringify({ ok: failed.length === 0, options: opts, checks: results }, null, 2)}\n`);
  } else {
    for (const r of results) {
      process.stdout.write(`${r.ok ? 'PASS' : 'FAIL'} ${r.id} | ${r.detail}\n`);
    }
    process.stdout.write(`SUMMARY passed=${results.length - failed.length}/${results.length} exit=${failed.length === 0 ? 0 : 1}\n`);
  }
  process.exit(failed.length === 0 ? 0 : 1);
}

main();
