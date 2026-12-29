import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { isAbsolute, join } from 'path';

import { resolveClaudeConfigDir } from '../config/ClaudeConfigDir';

export const settingsPath = '设置 → ZENdian → 般若 → 提供商 → Claude Code → 环境 → 自定义变量';
const base = 'ANTHROPIC_BASE_URL';
const oauth = 'CLAUDE_CODE_OAUTH_TOKEN';
const credentials = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', oauth];
const route = [base, ...credentials];
const models = ['ANTHROPIC_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL',
  ...['SONNET', 'OPUS', 'HAIKU', 'FABLE'].map(tier => 'ANTHROPIC_DEFAULT_' + tier + '_MODEL')];
const keys = [...route, ...models];
export const transportKeys = ['HTTPS_PROXY','HTTP_PROXY','NO_PROXY','ALL_PROXY','NODE_EXTRA_CA_CERTS','SSL_CERT_FILE','SSL_CERT_DIR'];
type Env = NodeJS.ProcessEnv;

function fail(reason: string): never {
  throw new Error('般若连接配置错误：' + reason + '。请检查' + settingsPath + '。');
}

function pick(source: Env): Env {
  const result: Env = {};
  for (const key of keys) {
    if (!Object.hasOwn(source, key)) continue;
    const value = source[key];
    if (typeof value !== 'string' || /[\r\n\0]/u.test(value)) fail('连接字段格式无效');
    result[key] = value.trim();
  }
  return result;
}

function userEnv(env: Env): Env {
  const dir = resolveClaudeConfigDir({ environment: env });
  try {
    const data = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8').replace(/^\uFEFF/u, ''));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    if (data.env === undefined) return {};
    if (!data.env || typeof data.env !== 'object' || Array.isArray(data.env)) throw new Error();
    return pick(data.env);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    return fail('无法读取用户 settings.json，请修复文件或关闭“加载用户 Claude Code 设置”');
  }
}

export function connectionFingerprint(env: Env): string {
  return createHash('sha256').update(JSON.stringify([...keys, ...transportKeys, 'CLAUDE_CONFIG_DIR'].map(k => env[k]))).digest('hex');
}

export function launchEnvironment(system: Env): Env {
  const env: Env = {};
  for (const key of ['HOME','USER','LOGNAME','USERPROFILE','HOMEDRIVE','HOMEPATH','SystemRoot','ComSpec',
    'APPDATA','LOCALAPPDATA','PATHEXT','LANG','LC_ALL','TMPDIR','TMP','TEMP','PATH','CLAUDE_CONFIG_DIR',
    ...transportKeys]) {
    if (system[key] !== undefined) env[key] = system[key];
  }
  return env;
}

export function resolveConnection(system: Env, provider: Env, loadUser: boolean, shared: Env = {}): Env {
  const env = launchEnvironment(system);
  // Only transport settings may cross provider boundaries. Never merge raw env.
  for (const key of transportKeys) {
    const value = provider[key] ?? shared[key];
    if (value === undefined) continue;
    if (/[\r\n\0]/u.test(value)) fail('代理或证书字段格式无效');
    if (value && key !== 'NO_PROXY' && key.endsWith('_PROXY')) {
      let proxy: URL;
      try { proxy = new URL(value); } catch { return fail('代理地址无效'); }
      if (!/^https?:\/\//i.test(value) || !proxy.hostname || proxy.search || proxy.hash || proxy.pathname !== '/') {
        fail('代理须为 HTTP 或 HTTPS 地址');
      }
    }
    if (value && !key.endsWith('_PROXY') && !isAbsolute(value)) fail('证书路径须为绝对路径');
    env[key] = value;
  }
  const dir = provider.CLAUDE_CONFIG_DIR ?? env.CLAUDE_CONFIG_DIR;
  if (dir && (!isAbsolute(dir) || /[\r\n\0]/u.test(dir))) fail('Claude 配置目录须为绝对路径');
  if (dir) env.CLAUDE_CONFIG_DIR = dir;
  else delete env.CLAUDE_CONFIG_DIR;

  // A route is atomic. Empty credentials mask only that key, never uncover a lower secret.
  const overrides: Env = {};
  const masked = new Set<string>();
  const layers = [() => pick(provider), () => pick(system), () => loadUser ? userEnv(env) : {} as Env];
  for (const [index, layer] of layers.entries()) {
    const source = layer();
    for (const key of models) if (source[key] !== undefined && !(key in overrides)) overrides[key] = source[key];
    const hasCredential = credentials.some(k => source[k]);
    for (const key of credentials) {
      if (source[key] === '') masked.add(key);
      if (masked.has(key)) delete source[key];
    }
    if (source[base] === undefined && !hasCredential) continue;
    if (source[base] === undefined && credentials.some(k => source[k]) &&
        layers.slice(index + 1).some(read => read()[base])) {
      fail('不同来源的凭据和 API 地址冲突，请在同一来源明确设置地址（官方地址可留空）');
    }
    const auth = credentials.filter(k => source[k]);
    if (auth.length > 1) fail('存在多种认证方式，请仅保留一种');
    if (source[base]) {
      let url: URL;
      try { url = new URL(source[base]); } catch { return fail('API 地址无效'); }
      if (!/^https?:\/\//i.test(source[base]) || /[\\\s?#]/u.test(source[base]) ||
          url.username || url.password || url.search || url.hash ||
          (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) {
        fail('API 地址须使用 HTTPS 或本机回环地址');
      }
      if (!auth.length || source[oauth]) fail('自定义 API 须在同一来源配置地址及 API Key 或认证令牌，不能使用订阅凭据');
    }
    Object.assign(env, source);
    break;
  }
  return { ...env, ...overrides };
}
