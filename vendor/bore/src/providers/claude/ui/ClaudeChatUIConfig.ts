import { parseEnvironmentVariables } from '@/core/process/env';
import { getClaudeProviderSettings } from '../settings';
import { getSharedEnvironmentVariables } from '@/core/providers/providerEnvironment';
import { connectionFingerprint, resolveConnection } from '../runtime/connection';
import type { ProviderChatUIConfig } from '../../../core/providers/types';
import { CLAUDE_PROVIDER_ICON } from '../../../shared/icons';
import { claudeModelPolicy } from '../ClaudeModelPolicy';
import { getClaudePermissionModeOptions } from '../permissionModes';

export const claudeChatUIConfig: ProviderChatUIConfig = {
  ...claudeModelPolicy,
  getBoreConnectionStamp(settings) {
    const config = getClaudeProviderSettings(settings);
    if (config.installationMethod === 'wsl') return undefined;
    try {
      const env = resolveConnection(process.env, parseEnvironmentVariables(config.environmentVariables),
        config.loadUserSettings, parseEnvironmentVariables(getSharedEnvironmentVariables(settings)));
      if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN && !env.CLAUDE_CODE_OAUTH_TOKEN) return undefined;
      return connectionFingerprint(env);
    } catch { return undefined; }
  },
  getModelOptions(settings) {
    const options = claudeModelPolicy.getModelOptions(settings);
    if (!options.length) return options;
    const config = getClaudeProviderSettings(settings);
    // Mirror the launcher's source precedence. Only a tier's public model ID leaves this function.
    let env: NodeJS.ProcessEnv;
    try {
      env = resolveConnection(process.env, parseEnvironmentVariables(config.environmentVariables),
        config.loadUserSettings && config.installationMethod !== 'wsl');
    } catch {
      return options.map(option => ({ ...option, isAvailable: false, description: '请核对 Claude Code 的认证来源和 API 地址。' }));
    }
    return options.map(option => {
      const tier = /^(sonnet|opus|haiku|fable)(?:\[1m\])?$/.exec(option.value)?.[1];
      const actual = tier && env[`ANTHROPIC_DEFAULT_${tier.toUpperCase()}_MODEL`];
      return actual && actual !== option.label
        ? { ...option, label: `${option.label} → ${actual}`, resolvedModel: actual }
        : option;
    });
  },
  getPermissionModeOptions: getClaudePermissionModeOptions,
  getProviderIcon() {
    return CLAUDE_PROVIDER_ICON;
  },
};
