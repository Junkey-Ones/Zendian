import { allowsSessionTool } from '@/core/execution/borePolicy';
import type { ProviderToolPolicy } from '@/core/execution/ProviderExecutionRequest';
import {
  isSessionToolPolicyAllowed,
  type ProviderSessionToolPort,
} from '@/core/execution/ProviderSessionToolPort';
import {
  TOOL_CLAUDIAN_CREATE_SESSION,
  TOOL_CLAUDIAN_LIST_DESTINATIONS,
  TOOL_CLAUDIAN_LIST_PROFILES,
  TOOL_CLAUDIAN_LIST_TASKS,
  TOOL_CLAUDIAN_MANAGE_TASK,
  TOOL_CLAUDIAN_SEND_MESSAGE,
} from '@/core/tools/toolNames';

import { decodeSessionToolCall, type SessionToolCall, type SessionToolResult } from './sessionToolSpecs';

export interface SessionToolInvocation {
  /** Absent when the session was not configured as a main chat. */
  readonly port: ProviderSessionToolPort | undefined;
  /** Policy of the run that owns the native call; absent when no run owns it. */
  readonly toolPolicy: ProviderToolPolicy | undefined;
  /** Signal of the run that owns the native call, merged with any native cancellation. */
  readonly signal: AbortSignal;
}

const DENIED = '请在允许使用工具的般若主对话中操作。';
const CANCELLED = 'The session tool call was cancelled.';

/** The single call path every adapter uses: policy deny, argument decoding, port call, and result encoding. */
export async function invokeSessionTool(
  name: string,
  args: unknown,
  invocation: SessionToolInvocation,
): Promise<SessionToolResult> {
  const { port, toolPolicy, signal } = invocation;
  if (!port || !isSessionToolPolicyAllowed(toolPolicy)) return toolError(DENIED);
  if (!allowsSessionTool(toolPolicy, name))
    return toolError('当前运行只开放受控的项目工具。');
  const decoded = decodeSessionToolCall(name, args);
  if (!decoded.ok) return toolError(decoded.error);
  if (signal.aborted) return toolError(CANCELLED);
  if (decoded.call.tool==='zendian_workspace' && toolPolicy?.kind==='provider-default' && toolPolicy.rights) {
    const {action}=decoded.call.args, rights=toolPolicy.rights;
    if (['createProject','registerProject','editProject','archiveProject'].includes(action) &&
        (rights.mode==='readonly'||!rights.records)) return toolError('当前只读或未授权管理项目');
    if (action==='applyTasks' && (rights.mode==='readonly'||!rights.tasks)) return toolError('当前只读或未授权管理任务');
    if ((action==='appendNote'||action==='replaceText') && (rights.mode==='readonly'||!rights.editNotes)) return toolError('当前只读或未授权编辑笔记');
  }

  try {
    const value = await dispatch(decoded.call, port, signal);
    return { isError: false, text: JSON.stringify(value) };
  } catch (error) {
    if (signal.aborted) return toolError(CANCELLED);
    return toolError(error instanceof Error ? error.message : String(error));
  }
}

function toolError(text: string): SessionToolResult {
  return { isError: true, text };
}

function dispatch(call: SessionToolCall, port: ProviderSessionToolPort, signal: AbortSignal) {
  switch (call.tool) {
    case 'zendian_workspace':
      if(!port.workspace) throw Error('当前会话没有连接项目服务');
      return port.workspace(call.args,signal);
    case 'zendian_preview_project_change':
    case 'zendian_commit_project_change':
      if(!port.projectChange) throw Error('项目写入未绑定');
      return port.projectChange(call.args,signal);
    case 'zendian_get_steward_context':
      if (!port.stewardContext) throw Error('项目工具未绑定');
      return port.stewardContext(signal,call.notePath);
    case TOOL_CLAUDIAN_LIST_DESTINATIONS: return port.list(call.args, signal);
    case TOOL_CLAUDIAN_LIST_PROFILES: return port.listProfiles(signal);
    case TOOL_CLAUDIAN_CREATE_SESSION: return port.create(call.args, signal);
    case TOOL_CLAUDIAN_LIST_TASKS: return port.listTasks(signal);
    case TOOL_CLAUDIAN_MANAGE_TASK: return port.manageTask(call.args, signal);
    case TOOL_CLAUDIAN_SEND_MESSAGE: return port.send(call.args, signal);
    default: return port.read(call.args, signal);
  }
}
