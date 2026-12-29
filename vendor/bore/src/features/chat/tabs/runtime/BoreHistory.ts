import { hasBoreResumeTarget } from '@/core/types/BoreHistoryEntry';
import type { ChatMessage } from '@/core/types/chat';

/** Never invoke a live renderer, resolve a vault link or fetch a remote image from an old turn. */
export function appendBoreHistory(parent: HTMLElement, transcripts: string,
  restore: (index: number, provider: string, model: string, profile?: string) => void): void {
  const doc = parent.ownerDocument;
  function section(container: HTMLElement, title: string) {
    const details = doc.createElement('details');
    const summary = doc.createElement('summary');
    summary.textContent = title;
    details.append(summary);
    container.append(details);
    return details;
  }
  const root = section(parent, '附件、工具和原始记录');
  root.ontoggle = () => {
    if (!root.open || root.childElementCount > 1) return;
    for (const [index, line] of transcripts.split('\n').entries()) {
      try {
        const entry: {owner?: string; session?: string | null; nativeState?: unknown; profile?: string; provider: string; model?: string; messages: ChatMessage[]} = JSON.parse(line);
        const group = section(root, [entry.provider, entry.model, entry.messages.length + ' 条消息'].filter(Boolean).join(' · '));
        if (entry.owner && hasBoreResumeTarget(entry.session, entry.nativeState) && entry.model) {
          const button = doc.createElement('button');
          button.textContent = '恢复原生会话';
          const model = entry.model;
          button.onclick = () => restore(index, entry.provider, model, entry.profile);
          group.append(button);
        }
        for (const [index, message] of entry.messages.entries()) {
          for (const image of message.images ?? []) {
            const card = section(group, `第 ${index + 1} 条 · ${image.name}`);
            if (!/^image\/(png|jpeg|gif|webp)$/.test(image.mediaType) || !/^[A-Za-z0-9+/]+=*$/.test(image.data)) {
              card.append('附件格式无法预览');
              continue;
            }
            card.ontoggle = () => {
              if (!card.open || card.childElementCount > 1) return;
              const preview = doc.createElement('img');
              preview.alt = image.name;
              preview.src = 'data:' + image.mediaType + ';base64,' + image.data;
              card.append(preview);
            };
          }
          for (const tool of message.toolCalls ?? []) {
            const card = section(group, `第 ${index + 1} 条 · ${tool.name} · ${tool.status}`);
            card.append(JSON.stringify(tool.input, null, 2), '\n', tool.result ?? '');
          }
        }
        const raw = section(group, '查看原始记录');
        raw.ontoggle = () => {
          if (raw.open && raw.childNodes.length === 1) raw.append(JSON.stringify(entry, null, 2));
        };
      } catch {
        section(root, '无法解析，查看原文').append(line);
      }
    }
  };
}
