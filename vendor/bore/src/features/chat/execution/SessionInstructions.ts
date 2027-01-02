import type { SystemPromptSettings } from '@/core/prompt/mainAgent';
import { BORE_GUIDE, renderProjectMemberInstructions } from '@/core/prompt/projectPrompt';
import type { Conversation } from '@/core/types';
import type { ChatSessionHost } from '@/features/chat/ChatSessionHost';

export type SessionInstructions = Pick<SystemPromptSettings, 'profilePrompt' | 'sessionInstructions'>;

/** Main turns resolve live records each turn. A side chat captures its parent's sections once. */
export function resolveSessionInstructions(
  host: Pick<ChatSessionHost, 'projects' | 'profiles'>,
  conversation: Pick<Conversation, 'projectId' | 'profileId' | 'boreKind'> | null | undefined,
): SessionInstructions {
  if(conversation?.boreKind==='steward')return {sessionInstructions:'你是般若全库智能管家。用户询问任务、风险、安排时按需使用 zendian_get_steward_context 获取本轮获准的只读摘要。仅依据工具事实，区分推断和记录，引用项目和任务 ID。项目记忆请进入专门项目对话。\n'+BORE_GUIDE};
  const project = host.projects.get(conversation?.projectId);
  if (conversation?.projectId && !project) throw Error('项目已失效或授权已撤回');
  return {
    profilePrompt: conversation?.profileId ? host.profiles.get(conversation.profileId)?.prompt : undefined,
    sessionInstructions: project ? renderProjectMemberInstructions(project)
      : host.projects.captureScope ? '跨项目安排可用 zendian_get_steward_context 请求本次授权的全库摘要，引用项目和任务 ID。写入前请用户选择已有项目，拒绝后停止。\n'+BORE_GUIDE : undefined,
  };
}
