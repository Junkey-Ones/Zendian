import type { ChatFeatureHost } from './ChatFeatureHost';
import type { ProviderId } from '@/core/providers/types';

type Host=Pick<ChatFeatureHost,'loadConversationList'|'createConversation'>;
const opening=new WeakMap<Host,Promise<string>>();

/** ConversationRepository owns the identity and transcript. Never match on the display title. */
export function stewardSession(host:Host, providerId:ProviderId, selectedModel?:string):Promise<string>{
  const pending=opening.get(host);
  if(pending)return pending;
  const result=(async()=>{
    const records=await host.loadConversationList();
    const existing=records.find(c=>c.boreKind==='steward'&&!c.isArchived&&!c.projectId&&!c.linkedContentPath);
    if(existing)return existing.id;
    return (await host.createConversation({providerId,selectedModel,boreKind:'steward'})).id;
  })().finally(()=>opening.delete(host));
  opening.set(host,result);
  return result;
}
