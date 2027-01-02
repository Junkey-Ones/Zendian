import { getUserDisplayText } from '@/core/prompt/promptContext';
import { turnLabel } from '@/core/types/BoreTurn';
import type { ChatMessage, ConversationMetadataSnapshot } from '@/core/types/chat';

/** Render inert text and local cards only. Old turns never enter the active provider's transcript. */
export function renderBoreHistory(parent: HTMLElement, meta: ConversationMetadataSnapshot | null): void {
  const doc = parent.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'claudian-past-turns';
  const old = parent.querySelector('.claudian-past-turns');
  old?.remove();
  if (!meta?.boreArchive && !meta?.boreTranscripts) return;
  const card = (title: string) => {
    const details = doc.createElement('details');
    const summary = doc.createElement('summary');
    summary.textContent = title;
    details.append(summary);
    root.append(details);
    return details;
  };
  if (!meta.boreTranscripts) root.textContent = meta.boreArchive ?? '';
  for (const line of meta.boreTranscripts?.split('\n') ?? []) {
    try {
      const entry: {owner?:string; provider:string; messages:ChatMessage[]} = JSON.parse(line);
      if (entry.owner && entry.owner !== meta.id) continue;
      for (const message of entry.messages) {
        const row = doc.createElement('div');
        row.className = 'claudian-past-turn';
        const who = doc.createElement('small');
        who.textContent = message.role === 'user' ? '我' : turnLabel(message) || entry.provider;
        row.append(who, message.role==='user' ? getUserDisplayText(message) : message.displayContent ?? message.content ?? '');
        root.append(row);
        for (const image of message.images ?? []) {
          const attachment = card('附件 · '+image.name);
          attachment.ontoggle = () => {
            if (!attachment.open || attachment.childElementCount > 1) return;
            if (!/^image\/(png|jpeg|gif|webp)$/.test(image.mediaType) || !/^[A-Za-z0-9+/]+=*$/.test(image.data)) {
              attachment.append('附件格式无法预览'); return;
            }
            const preview = doc.createElement('img');
            preview.alt = image.name;
            preview.src = 'data:' + image.mediaType + ';base64,' + image.data;
            attachment.append(preview);
          };
        }
        for (const tool of message.toolCalls ?? []) {
          card(tool.name+' · '+tool.status).append(JSON.stringify(tool.input,null,2),'\n',tool.result ?? '');
        }
      }
    } catch { root.append('一段本地记录无法解析。'); }
  }
  const divider = doc.createElement('div');
  divider.className = 'claudian-route-divider';
  divider.textContent = '已切换至 '+meta.providerId;
  root.append(divider);
  parent.prepend(root);
}
