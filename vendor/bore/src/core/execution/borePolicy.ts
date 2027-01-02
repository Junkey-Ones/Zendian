import type { ProviderExecutionRequest } from './ProviderExecutionRequest';

/** The host sets the ceiling. Neither provider settings nor tool arguments can widen it. */
export function applyBorePolicy(
  request: ProviderExecutionRequest, provider: string, scope: 'project'|'vault'|'steward'|undefined,
  rights?: import('../types/project').BoreRights,
): ProviderExecutionRequest {
  if (!scope || request.toolPolicy.kind === 'read-only') return request;
  if (!['claude','codex','pi','opencode','deepseek','grok','antigravity'].includes(provider))
    throw Error('尚未核对该提供方的工具权限');
  const nativeGate = request.toolPolicy.kind==='provider-default' && supportsBoreTools(provider);
  return {
    ...request,
    configuration: {...request.configuration,permissionMode:provider==='claude'?'manual':'normal'},
    toolPolicy:nativeGate ? {kind:'provider-default',bore:scope,...(rights?{rights}:{})} : {kind:'passive',bore:scope},
  };
}

export function supportsBoreTools(provider:string){
  return ['claude','codex','pi','grok','antigravity'].includes(provider);
}

export const BORE_PROJECT_TOOLS = new Set([
  'zendian_workspace','zendian_get_steward_context','zendian_preview_project_change','zendian_commit_project_change',
  'claudian_list_destinations','claudian_read_session',
]);

/** The MCP catalog and the call path must agree, including after a scope change. */
export function allowsSessionTool(policy: ProviderExecutionRequest['toolPolicy'] | undefined, name: string): boolean {
  if (policy?.kind !== 'provider-default') return false;
  if (!policy.bore) return true;
  if (!BORE_PROJECT_TOOLS.has(name)) return false;
  if (name === 'zendian_get_steward_context' || name === 'zendian_workspace') return true;
  if (name.startsWith('zendian_') && policy.rights && (policy.rights.mode==='readonly' || !policy.rights.records)) return false;
  if (policy.bore === 'steward') return false;
  return policy.bore === 'project' || !name.startsWith('zendian_');
}
