import { homedir } from 'node:os';
import { join } from 'node:path';

import { LOCAL_ENVIRONMENT_ID, type Environment } from './environment';

export function isRemoteEnvironment(environment: Environment | undefined): environment is Environment {
  return environment !== undefined && environment.identity.environmentId !== LOCAL_ENVIRONMENT_ID;
}

export function isOpenHarmonyEnvironment(environment?: Environment): boolean {
  if (environment?.host !== undefined) return environment.host.osKind === 'openharmony';
  if (isRemoteEnvironment(environment)) return false;
  const platform: string = process.platform;
  return platform === 'openharmony';
}

export function getShareBinRgPath(shareDir?: string): string {
  if (shareDir !== undefined && shareDir !== '') return join(shareDir, 'bin', rgBinaryName());
  const override = process.env['KIMI_CODE_HOME'];
  if (override !== undefined && override !== '') return join(override, 'bin', rgBinaryName());
  return join(homedir(), '.kimi-code', 'bin', rgBinaryName());
}

export function shareBinRgPath(environment: Environment | undefined, shareDir?: string): string {
  if (isRemoteEnvironment(environment)) {
    const homeDir = environment.host?.homeDir;
    if (homeDir !== undefined) {
      const binary = environment.host?.pathClass === 'win32' ? 'rg.exe' : 'rg';
      return environment.path?.join(homeDir, '.kimi-code', 'bin', binary) ?? `${homeDir}/.kimi-code/bin/${binary}`;
    }
  }
  return getShareBinRgPath(shareDir);
}

function rgBinaryName(): string {
  return process.platform === 'win32' ? 'rg.exe' : 'rg';
}
