import { describe, expect, it, vi } from 'vitest';

import {
  installPendingSaveCloseGuard,
  type CloseEventLike,
} from '../../src/main/pending-save-close-guard.js';

function deferred(): { promise: Promise<void>; reject(): void; resolve(): void } {
  let resolve!: () => void;
  let reject!: () => void;
  const promise = new Promise<void>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, reject, resolve };
}

describe('pending save close guard', () => {
  it('waits for an unfinished save before retrying close', async () => {
    let listener: ((event: CloseEventLike) => void) | undefined;
    let pending = true;
    const save = deferred();
    const window = {
      close: vi.fn(),
      isDestroyed: () => false,
      on(_event: 'close', next: (event: CloseEventLike) => void) {
        listener = next;
      },
      removeListener: vi.fn(),
    };
    const dispose = installPendingSaveCloseGuard(window, {
      hasPendingSave: () => pending,
      waitForPendingSaves: () => save.promise,
    });
    const event = { preventDefault: vi.fn() };
    listener?.(event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(window.close).not.toHaveBeenCalled();
    pending = false;
    save.resolve();
    await save.promise;
    await Promise.resolve();
    expect(window.close).toHaveBeenCalledOnce();
    dispose();
    expect(window.removeListener).toHaveBeenCalledWith('close', listener);
  });

  it('keeps the window open when the pending save fails', async () => {
    let listener: ((event: CloseEventLike) => void) | undefined;
    const save = deferred();
    const window = {
      close: vi.fn(),
      isDestroyed: () => false,
      on(_event: 'close', next: (event: CloseEventLike) => void) {
        listener = next;
      },
      removeListener: vi.fn(),
    };
    installPendingSaveCloseGuard(window, {
      hasPendingSave: () => true,
      waitForPendingSaves: () => save.promise,
    });
    listener?.({ preventDefault: vi.fn() });
    save.reject();
    await expect(save.promise).rejects.toBeUndefined();
    await Promise.resolve();
    expect(window.close).not.toHaveBeenCalled();
  });
});
