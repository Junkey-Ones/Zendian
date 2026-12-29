import { settingsPath } from '../runtime/connection';
import type { ProviderSessionInvalidation } from '../../../core/execution';
import { ProviderModelUnavailableError } from '../../../core/providers/models/ProviderModelUnavailableError';

export type ClaudeErrorCategory =
  | 'provider-session-missing'
  | 'authentication'
  | 'configuration'
  | 'transport'
  | 'process-exited'
  | 'provider';

export interface ClaudeErrorDetails {
  category: ClaudeErrorCategory;
  message: string;
  recoverable: boolean;
}

/**
 * Typed signals win. Text matching is the fallback for plain `Error`s whose
 * only contract is their message: the SDK's ProcessTransport throws untyped
 * `Error`s ("Claude Code process exited with code N", "ProcessTransport is not
 * ready for writing"), CLI/Node resolution failures carry no code, and
 * `native_error` messages arrive re-wrapped without their origin.
 * The SDK `AbortError` is deliberately not checked: it sets no `name`, and a
 * value import would evaluate the lazily loaded SDK bundle at plugin startup.
 */
export function classifyClaudeError(
  error: unknown,
  expectedSessionId: string | null,
  explicitMissingSessionId?: string,
  env?: NodeJS.ProcessEnv,
): ClaudeErrorDetails {
  const message = error instanceof Error
    ? error.message
    : String(error);
  if (
    explicitMissingSessionId
    || isSessionMissingError(error, expectedSessionId ?? undefined)
  ) {
    return { category: 'provider-session-missing', message, recoverable: true };
  }
  if (message.startsWith('般若连接配置错误')) return { category: 'configuration', message, recoverable: true };
  if (classifyErrorText(message.toLowerCase()) === 'authentication' || /\b401\b|\/login|invalid x-api-key/i.test(message)) {
    const hint = env?.ANTHROPIC_BASE_URL || env?.ANTHROPIC_AUTH_TOKEN || env?.ANTHROPIC_API_KEY
      ? 'API 认证失败，请核对同一来源的地址和凭据是否匹配、有效。'
      : '未检测到有效登录。使用官方订阅请在终端确认 Claude Code 已登录。使用自定义 API 请配置地址与凭据，或启用“加载用户 Claude Code 设置”。';
    return { category: 'authentication', message: '般若：' + hint + ' ' + settingsPath, recoverable: true };
  }
  if (error instanceof ProviderModelUnavailableError) {
    return { category: 'configuration', message, recoverable: true };
  }
  if ((error as NodeJS.ErrnoException | null)?.code === 'EPIPE') {
    return { category: 'process-exited', message, recoverable: true };
  }
  return {
    category: classifyErrorText(message.toLowerCase()),
    message,
    recoverable: true,
  };
}

function getMissingSessionId(error: unknown): string | null {
  const message = error instanceof Error ? error.message : '';
  const match = message.match(/no conversation found with session id:\s*([a-z0-9_-]+)/i);
  return match?.[1] ?? null;
}

function isSessionMissingError(error: unknown, expectedSessionId?: string): boolean {
  const missingSessionId = getMissingSessionId(error);
  return !!missingSessionId
    && (!expectedSessionId || missingSessionId.toLowerCase() === expectedSessionId.toLowerCase());
}

function classifyErrorText(normalized: string): ClaudeErrorCategory {
  if (
    normalized.includes('authentication')
    || normalized.includes('unauthorized')
    || normalized.includes('api key')
    || normalized.includes('not logged in')
  ) {
    return 'authentication';
  }
  if (
    normalized.includes('cli not found')
    || normalized.includes('node.js')
    || normalized.includes('could not determine')
  ) {
    return 'configuration';
  }
  if (
    normalized.includes('process exited')
    || normalized.includes('epipe')
  ) {
    return 'process-exited';
  }
  if (
    normalized.includes('transport')
    || normalized.includes('connection')
  ) {
    return 'transport';
  }
  return 'provider';
}

export function getClaudeInvalidationReason(
  category: ClaudeErrorCategory,
): ProviderSessionInvalidation['reason'] {
  switch (category) {
    case 'provider-session-missing':
      return 'provider-session-missing';
    case 'process-exited':
      return 'process-exited';
    case 'transport':
      return 'transport-closed';
    default:
      return 'provider-error';
  }
}
