import { getInstallationKey } from '@/core/device/InstallationKey';
import { getEnhancedPath, parseEnvironmentVariables } from '@/core/process/env';
import { resolveExecutionTarget } from '@/core/process/execution-target/ExecutionTargetResolver';
import type { ExecutionTarget } from '@/core/process/execution-target/types';

import { createEnvironmentRuntimeInputFingerprint } from '../../../core/providers/settings/RuntimeInputFingerprint';
import type { AntigravityProviderSettings } from '../config';

export function buildAntigravityRuntimeEnv(
  environmentText: string,
  cliPath: string,
  target?: ExecutionTarget,
): Record<string, string> {
  // Shared settings and the Electron parent may contain other providers' credentials.
  const allowed = (key: string) => /^(?:HOME|USER|LOGNAME|USERPROFILE|HOMEDRIVE|HOMEPATH|SystemRoot|ComSpec|APPDATA|LOCALAPPDATA|PATHEXT|LANG|LC_ALL|TMPDIR|TMP|TEMP|PATH|HTTPS?_PROXY|ALL_PROXY|NO_PROXY|SSL_CERT_FILE|SSL_CERT_DIR|NODE_EXTRA_CA_CERTS|XDG_CONFIG_HOME|XDG_DATA_HOME|XDG_CACHE_HOME)$/i.test(key);
  const configured = Object.fromEntries(Object.entries(parseEnvironmentVariables(environmentText))
    .filter(([key]) => allowed(key) || /^(?:AGY_|ANTIGRAVITY_|GEMINI_)/.test(key)));
  const env: NodeJS.ProcessEnv = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed(key))),
    ...configured,
    // Linux keeps its own PATH; only an explicitly configured one is forwarded.
    ...(target?.method === 'wsl' ? {} : { PATH: getEnhancedPath(configured.PATH, cliPath || undefined) }),
  };
  return Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

/** Fingerprint of the launch inputs: this installation's CLI path, its execution target and the environment. */
export function computeAntigravityRuntimeInputHash(
  settings: Pick<AntigravityProviderSettings, 'cliPathsByHost' | 'installationMethod' | 'wslDistroOverride'>,
  environmentText: string,
  target = resolveExecutionTarget({ settings }),
): string {
  return createEnvironmentRuntimeInputFingerprint(environmentText, {
    hostnameCliPath: (settings.cliPathsByHost[getInstallationKey()] ?? '').trim(),
    target: JSON.stringify(target),
  });
}
