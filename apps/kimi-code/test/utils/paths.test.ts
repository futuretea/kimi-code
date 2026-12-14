import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  abbreviateHome,
  getBinDir,
  getDataDir,
  getInputHistoryFile,
  getUpdateInstallStateFile,
  getUpdateStateFile,
} from '#/utils/paths';

beforeEach(() => {
  vi.stubEnv('TEA_CODE_HOME', undefined);
  vi.stubEnv('KIMI_CODE_HOME', undefined);
});

describe('getDataDir', () => {
  it.each([
    { tea: undefined, kimi: undefined, expected: join(homedir(), '.tea-code') },
    { tea: '/tmp/tea-test-data', kimi: undefined, expected: resolve('/tmp/tea-test-data') },
    { tea: undefined, kimi: '/tmp/kimi-test-data', expected: join(homedir(), '.tea-code') },
    { tea: '/tmp/tea-test-data', kimi: '/tmp/kimi-test-data', expected: resolve('/tmp/tea-test-data') },
  ])('resolves Tea home and ignores KIMI_CODE_HOME for tea=$tea kimi=$kimi', ({ tea, kimi, expected }) => {
    vi.stubEnv('TEA_CODE_HOME', tea);
    vi.stubEnv('KIMI_CODE_HOME', kimi);
    expect(getDataDir()).toBe(expected);
  });

  it('resolves relative TEA_CODE_HOME against cwd', () => {
    vi.stubEnv('TEA_CODE_HOME', 'relative/path');
    expect(getDataDir()).toBe(resolve('relative/path'));
  });
});

describe('getBinDir', () => {
  it('returns <dataDir>/bin', () => {
    expect(getBinDir()).toBe(join(homedir(), '.tea-code', 'bin'));
  });

  it('respects TEA_CODE_HOME', () => {
    vi.stubEnv('TEA_CODE_HOME', '/custom-bin-home');
    expect(getBinDir()).toBe(join(resolve('/custom-bin-home'), 'bin'));
  });
});

describe('getUpdateStateFile', () => {
  it('returns <dataDir>/updates/latest.json', () => {
    expect(getUpdateStateFile()).toBe(join(homedir(), '.tea-code', 'updates', 'latest.json'));
  });

  it('respects TEA_CODE_HOME', () => {
    vi.stubEnv('TEA_CODE_HOME', '/updates-home');
    expect(getUpdateStateFile()).toBe(join(resolve('/updates-home'), 'updates', 'latest.json'));
  });
});

describe('getUpdateInstallStateFile', () => {
  it('returns <dataDir>/updates/install.json', () => {
    expect(getUpdateInstallStateFile()).toBe(
      join(homedir(), '.tea-code', 'updates', 'install.json'),
    );
  });

  it('respects TEA_CODE_HOME', () => {
    vi.stubEnv('TEA_CODE_HOME', '/updates-home');
    expect(getUpdateInstallStateFile()).toBe(join(resolve('/updates-home'), 'updates', 'install.json'));
  });
});

describe('getInputHistoryFile', () => {
  it('returns <dataDir>/user-history/<md5(workDir)>.jsonl', () => {
    const workDir = '/home/user/project';
    const hash = createHash('md5').update(workDir, 'utf-8').digest('hex');
    expect(getInputHistoryFile(workDir)).toBe(
      join(homedir(), '.tea-code', 'user-history', `${hash}.jsonl`),
    );
  });

  it('respects TEA_CODE_HOME', () => {
    vi.stubEnv('TEA_CODE_HOME', '/custom/data');
    const hash = createHash('md5').update('/proj', 'utf-8').digest('hex');
    expect(getInputHistoryFile('/proj')).toBe(
      join(resolve('/custom/data'), 'user-history', `${hash}.jsonl`),
    );
  });
});

describe('abbreviateHome', () => {
  it('abbreviates POSIX and Windows home prefixes without matching sibling directories', () => {
    expect(abbreviateHome('/Users/alice', '/Users/alice')).toBe('~');
    expect(abbreviateHome('/Users/alice/repo', '/Users/alice')).toBe('~/repo');
    expect(abbreviateHome('/Users/alice/repo', '/Users/alice/')).toBe('~/repo');
    expect(abbreviateHome('/Users/alice2/repo', '/Users/alice')).toBe('/Users/alice2/repo');
    expect(abbreviateHome('C:\\Users\\alice\\repo', 'C:\\Users\\alice')).toBe('~\\repo');
    expect(abbreviateHome('C:/Users/alice/repo', 'C:\\Users\\alice')).toBe('~/repo');
    expect(abbreviateHome('C:\\Users\\alice2\\repo', 'C:\\Users\\alice')).toBe('C:\\Users\\alice2\\repo');
  });
});
