import { useCallback, useEffect, useRef, useState } from 'react';
import type { CaptureOptions, Properties } from 'posthog-js';

import type { StoryForgeEditorSnapshot } from '../../story-forge-editor';

interface UseAutosaveOptions {
  readonly sessionId: string | null;
  readonly historyId?: string;
  readonly debounceMs?: number;
  readonly maxRetries?: number;
  readonly initialSavedAt?: Date | null;
  readonly onTrack?: (eventName: string, properties?: Properties, options?: CaptureOptions) => void;
}

interface AutosaveState {
  readonly savedAt: Date | null;
  readonly isSaving: boolean;
  readonly saveError: string | null;
}

export const useAutosave = ({
  sessionId,
  historyId,
  debounceMs = 5000,
  maxRetries = 3,
  initialSavedAt,
  onTrack,
}: UseAutosaveOptions): {
  readonly state: AutosaveState;
  readonly scheduleAutosave: (snapshot: StoryForgeEditorSnapshot) => void;
  readonly retrySave: () => void;
} => {
  const [savedAt, setSavedAt] = useState<Date | null>(initialSavedAt ?? null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const autosaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingSaveRef = useRef<StoryForgeEditorSnapshot | null>(null);
  const saveInProgressRef = useRef<boolean>(false);
  const currentSaveSnapshotRef = useRef<StoryForgeEditorSnapshot | null>(null);

  const performAutosave = useCallback(
    async (snapshot: StoryForgeEditorSnapshot, attemptNumber: number): Promise<void> => {
      if (!sessionId) {
        saveInProgressRef.current = false;
        return;
      }

      // Mark that a save is in progress and store the snapshot being saved
      saveInProgressRef.current = true;
      currentSaveSnapshotRef.current = snapshot;

      const start = Date.now();

      try {
        const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            content: snapshot.json,
            plainText: snapshot.text,
            ...(historyId ? { storySparkHistoryId: historyId } : {}),
          }),
        });

        const durationMs = Date.now() - start;

        if (!response.ok) {
          const errorPayload = await response.json().catch(() => null);
          const message =
            typeof errorPayload === 'object' && errorPayload !== null && 'error' in errorPayload
              ? String(
                  (errorPayload as { error?: { message?: string } }).error?.message ??
                    'Failed to save',
                )
              : `Failed to save (${response.status})`;

          onTrack?.('story_forge.autosave.failure', {
            sessionId,
            storySparkHistoryId: historyId ?? null,
            attemptNumber,
            durationMs,
            status: response.status,
          });

          // Retry with exponential backoff
          if (attemptNumber < maxRetries) {
            const delayMs = Math.min(1000 * Math.pow(2, attemptNumber), 10000);
            setTimeout(() => {
              void performAutosave(snapshot, attemptNumber + 1);
            }, delayMs);
            return;
          }

          setSaveError(message);
          saveInProgressRef.current = false;
          currentSaveSnapshotRef.current = null;

          // Check if there's a newer pending snapshot and save it
          const latestPending = pendingSaveRef.current;
          if (latestPending && latestPending !== snapshot) {
            setIsSaving(true);
            void performAutosave(latestPending, 0);
          } else {
            setIsSaving(false);
          }
          return;
        }

        setSaveError(null);
        setSavedAt(new Date());

        onTrack?.('story_forge.autosave.success', {
          sessionId,
          storySparkHistoryId: historyId ?? null,
          durationMs,
          characterCount: snapshot.characterCount,
        });

        saveInProgressRef.current = false;
        currentSaveSnapshotRef.current = null;

        // Check if there's a newer pending snapshot queued while this save was in flight
        const latestPending = pendingSaveRef.current;
        if (latestPending && latestPending !== snapshot) {
          // There's newer content, save it immediately
          setIsSaving(true);
          void performAutosave(latestPending, 0);
        } else {
          setIsSaving(false);
        }
      } catch (error) {
        const durationMs = Date.now() - start;
        const message = error instanceof Error ? error.message : 'Unknown save error';

        onTrack?.('story_forge.autosave.failure', {
          sessionId,
          storySparkHistoryId: historyId ?? null,
          attemptNumber,
          durationMs,
          error: message,
        });

        if (attemptNumber >= maxRetries) {
          setSaveError(message);
          saveInProgressRef.current = false;
          currentSaveSnapshotRef.current = null;

          // Check if there's a newer pending snapshot and save it
          const latestPending = pendingSaveRef.current;
          if (latestPending && latestPending !== snapshot) {
            setIsSaving(true);
            void performAutosave(latestPending, 0);
          } else {
            setIsSaving(false);
          }
        } else {
          // Retry with exponential backoff
          const delayMs = Math.min(1000 * Math.pow(2, attemptNumber), 10000);
          setTimeout(() => {
            void performAutosave(snapshot, attemptNumber + 1);
          }, delayMs);
        }
      }
    },
    [sessionId, historyId, maxRetries, onTrack],
  );

  const scheduleAutosave = useCallback(
    (snapshot: StoryForgeEditorSnapshot) => {
      // Always update to the latest snapshot
      pendingSaveRef.current = snapshot;

      if (autosaveTimeoutRef.current) {
        clearTimeout(autosaveTimeoutRef.current);
      }

      autosaveTimeoutRef.current = setTimeout(() => {
        const pending = pendingSaveRef.current;
        if (pending && sessionId && !saveInProgressRef.current) {
          // Only start a new save if no save is currently in progress
          setIsSaving(true);
          void performAutosave(pending, 0);
        }
        autosaveTimeoutRef.current = null;
      }, debounceMs);
    },
    [sessionId, performAutosave, debounceMs],
  );

  const retrySave = useCallback(() => {
    if (pendingSaveRef.current && !saveInProgressRef.current) {
      setIsSaving(true);
      setSaveError(null);
      void performAutosave(pendingSaveRef.current, 0);
    }
  }, [performAutosave]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (autosaveTimeoutRef.current) {
        clearTimeout(autosaveTimeoutRef.current);
      }
    };
  }, []);

  return {
    state: { savedAt, isSaving, saveError },
    scheduleAutosave,
    retrySave,
  };
};

