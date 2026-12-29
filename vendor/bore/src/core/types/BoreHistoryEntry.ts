import { isRecord } from '@/utils/plainData';

/** Never resume from a retired history-only locator. Pending forks require both coordinates. */
export function hasBoreResumeTarget(session: unknown, nativeState: unknown): boolean {
  if (typeof session === 'string') return session.trim().length > 0;
  if (session !== null || !isRecord(nativeState) || !isRecord(nativeState.forkSource)) return false;
  const {sessionId, resumeAt} = nativeState.forkSource;
  return typeof sessionId === 'string' && !!sessionId.trim() && typeof resumeAt === 'string' && !!resumeAt.trim();
}
