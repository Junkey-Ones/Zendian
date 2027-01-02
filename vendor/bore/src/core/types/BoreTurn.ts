import type { ChatMessage } from './chat';

/** Requested identity, never a claim about the server behind an alias. */
export interface BoreTurn {
  provider: string;
  model: string;
  mapped?: string;
  seconds?: number;
}

export function turnLabel(message: ChatMessage): string {
  const turn = message.boreTurn;
  if (!turn) return '';
  const seconds = message.durationSeconds ?? turn.seconds;
  return [turn.provider, turn.mapped ? turn.model + ' → ' + turn.mapped : turn.model, seconds === undefined ? '' : seconds + ' 秒'].filter(Boolean).join(' · ');
}

// Scope native message IDs to one execution segment. Never match by text or position.
function read(raw?: string): Map<string, BoreTurn> {
  const turns = new Map<string, BoreTurn>();
  if (!raw) return turns;
  try {
    const rows: unknown = JSON.parse(raw);
    if (Array.isArray(rows)) for (const row of rows) {
      if (!Array.isArray(row)) continue;
      const [id, provider, model, seconds, mapped] = row;
      if (typeof id === 'string' && typeof provider === 'string' && typeof model === 'string')
        turns.set(id, {provider, model, ...(typeof mapped === 'string' ? {mapped} : {}), ...(Number.isFinite(seconds) && seconds >= 0 ? {seconds} : {})});
    }
  } catch { /* Legacy or damaged optional labels must not block native history. */ }
  return turns;
}

export function saveTurns(raw: string | undefined, provider: string, messages: readonly ChatMessage[]): string | undefined {
  const turns = read(raw);
  for (const m of messages) {
    const t = m.boreTurn;
    if (m.role !== 'assistant' || !m.assistantMessageId || t?.provider !== provider) continue;
    turns.set(m.assistantMessageId, {...t, seconds:m.durationSeconds ?? t.seconds});
  }
  return turns.size ? JSON.stringify(Array.from(turns, ([id,t])=>[id,t.provider,t.model,t.seconds,t.mapped])) : undefined;
}

export function restoreTurns(raw: string | undefined, provider: string, messages: ChatMessage[]): void {
  const turns = read(raw);
  for (const m of messages) {
    if (m.role !== 'assistant' || !m.assistantMessageId) continue;
    const turn = turns.get(m.assistantMessageId);
    if (turn?.provider === provider) m.boreTurn = {...turn};
  }
}
