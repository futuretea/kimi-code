import { createKimiHarness } from '@moonshot-ai/kimi-code-sdk';

import { createKimiCodeHostIdentity } from '#/cli/host-identity';
import { getDataDir } from '#/utils/data-dir';

import type { UpdateChannel } from './types';

export async function loadConfiguredUpdateChannel(version: string): Promise<UpdateChannel | null | undefined> {
  const harness = createKimiHarness({
    homeDir: getDataDir(),
    forwardTeaCodeHome: true,
    identity: createKimiCodeHostIdentity(version),
  });
  try {
    const config = await harness.getConfig();
    return config.updateChannel;
  } catch {
    return null;
  } finally {
    await harness.close().catch(() => {});
  }
}
