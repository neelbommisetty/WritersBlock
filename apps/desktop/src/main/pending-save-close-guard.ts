import type { ProjectSession } from './project-session.js';

export interface CloseEventLike {
  preventDefault(): void;
}

export interface CloseGuardWindow {
  close(): void;
  isDestroyed(): boolean;
  on(event: 'close', listener: (event: CloseEventLike) => void): void;
  removeListener(event: 'close', listener: (event: CloseEventLike) => void): void;
}

export function installPendingSaveCloseGuard(
  window: CloseGuardWindow,
  session: Pick<ProjectSession, 'hasPendingSave' | 'waitForPendingSaves'>,
): () => void {
  let waiting = false;
  const handleClose = (event: CloseEventLike): void => {
    if (!session.hasPendingSave()) return;
    event.preventDefault();
    if (waiting) return;
    waiting = true;
    void session.waitForPendingSaves().then(
      () => {
        waiting = false;
        if (!window.isDestroyed()) window.close();
      },
      () => {
        waiting = false;
      },
    );
  };
  window.on('close', handleClose);
  return () => window.removeListener('close', handleClose);
}
