import { expect, it, vi } from 'vitest';
import { waitForTabPaint } from '@/features/chat/tabs/TabHydration';

it('restores hidden chat without waiting for a frame and cancels a stalled visible frame', async () => {
  vi.useFakeTimers();
  try {
    const requestAnimationFrame = vi.fn(() => 12);
    const cancelAnimationFrame = vi.fn();
    const defaultView = { requestAnimationFrame, cancelAnimationFrame, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    await waitForTabPaint({ hidden: true, defaultView } as unknown as Document);
    expect(requestAnimationFrame).not.toHaveBeenCalled();
    const ready = waitForTabPaint({ hidden: false, defaultView } as unknown as Document);
    await vi.advanceTimersByTimeAsync(250);
    await ready;
    expect(cancelAnimationFrame).toHaveBeenCalledWith(12);
  } finally {
    vi.useRealTimers();
  }
});
