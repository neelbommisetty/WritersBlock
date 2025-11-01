import { useCallback, useEffect, useRef, useState } from 'react';
import type { CaptureOptions, Properties } from 'posthog-js';

import type { StoryForgeEditorSnapshot } from '../../story-forge-editor';

interface UseAutosaveOptions {
  readonly sessionId: string | null;
  readonly historyId?: string;
  readonly title?: string | null;
  readonly debounceMs?: number;
  readonly maxRetries?: number;
  readonly initialSavedAt?: Date | null;
  readonly initialContent?: StoryForgeEditorSnapshot['json'] | null;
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
  title,
  debounceMs = 5000,
  maxRetries = 3,
  initialSavedAt,
  initialContent,
  onTrack,
}: UseAutosaveOptions): {
  readonly state: AutosaveState;
  readonly scheduleAutosave: (snapshot: StoryForgeEditorSnapshot) => void;
  readonly retrySave: () => void;
  readonly forceSave: (snapshot: StoryForgeEditorSnapshot) => Promise<void>;
} => {
  const [savedAt, setSavedAt] = useState<Date | null>(initialSavedAt ?? null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const autosaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingSaveRef = useRef<StoryForgeEditorSnapshot | null>(null);
  const saveInProgressRef = useRef<boolean>(false);
  const currentSaveSnapshotRef = useRef<StoryForgeEditorSnapshot | null>(null);
  const lastSavedSnapshotRef = useRef<StoryForgeEditorSnapshot | null>(null);
  const lastSavedTitleRef = useRef<string | null | undefined>(title);
  const initialContentProcessedRef = useRef<boolean>(false);

  // Initialize lastSavedSnapshotRef if we have initial content from a loaded session
  useEffect(() => {
    if (!initialContentProcessedRef.current && initialContent) {
      // Create a snapshot-like object for comparison purposes
      // We only store the JSON for comparison, as that's what we compare
      const initialSnapshot: StoryForgeEditorSnapshot = {
        json: initialContent,
        text: '', // We don't have the text, but we only compare JSON anyway
        html: '',
        characterCount: 0,
      };
      lastSavedSnapshotRef.current = initialSnapshot;
      // Mark as processed only if initialContent is actually empty
      // Otherwise, wait until we see actual content in the editor
      if (
        !initialContent ||
        (typeof initialContent === 'object' &&
          'content' in initialContent &&
          Array.isArray(initialContent.content) &&
          initialContent.content.length === 0)
      ) {
        initialContentProcessedRef.current = true;
      }
    }
  }, [initialContent]);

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
            ...(title !== undefined ? { title } : {}),
          }),
        });

        const durationMs = Date.now() - start;

        if (!response.ok) {
          const errorPayload = (await response.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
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
        lastSavedSnapshotRef.current = snapshot;
        lastSavedTitleRef.current = title;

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
    [sessionId, historyId, title, maxRetries, onTrack],
  );

  const hasContentChanged = useCallback(
    (snapshot: StoryForgeEditorSnapshot, lastSaved: StoryForgeEditorSnapshot | null): boolean => {
      if (!lastSaved) {
        // If nothing has been saved yet, consider it changed
        return true;
      }

      // Compare JSON content by stringifying (most accurate representation)
      const currentJson = JSON.stringify(snapshot.json);
      const savedJson = JSON.stringify(lastSaved.json);

      return currentJson !== savedJson;
    },
    [],
  );

  const scheduleAutosave = useCallback(
    (snapshot: StoryForgeEditorSnapshot) => {
      // Mark initial content as processed once we see content in the editor
      if (initialContent && !initialContentProcessedRef.current && snapshot.characterCount > 0) {
        initialContentProcessedRef.current = true;
      }

      // Check if title has changed
      const titleChanged = title !== lastSavedTitleRef.current;

      // Prevent saving empty content if we have initial content that hasn't been loaded yet
      // This prevents the editor's initial empty state from overwriting existing session content
      // BUT allow saving if title has changed (title-only updates should go through)
      if (initialContent && !initialContentProcessedRef.current && snapshot.characterCount === 0 && !titleChanged) {
        // Don't schedule autosave for empty content when initial content is still being loaded
        // unless title has changed
        return;
      }

      // Check if content has actually changed since last save
      const contentChanged = hasContentChanged(snapshot, lastSavedSnapshotRef.current);

      if (!contentChanged && !titleChanged) {
        // No changes, don't schedule autosave
        return;
      }

      // Always update to the latest snapshot
      pendingSaveRef.current = snapshot;

      if (autosaveTimeoutRef.current) {
        clearTimeout(autosaveTimeoutRef.current);
      }

      autosaveTimeoutRef.current = setTimeout(() => {
        const pending = pendingSaveRef.current;
        if (pending && sessionId && !saveInProgressRef.current) {
          // Double-check content has changed before saving
          // Also check that we're not saving empty content over existing content
          const isEmpty = pending.characterCount === 0;
          const hasSavedContent =
            lastSavedSnapshotRef.current?.characterCount !== undefined &&
            lastSavedSnapshotRef.current.characterCount > 0;

          // Check if title changed
          const pendingTitleChanged = title !== lastSavedTitleRef.current;

          // Don't save empty content if we previously had content (unless user explicitly cleared it)
          // This prevents accidental overwrites during initialization
          // BUT allow saving if title has changed (title-only updates should go through)
          if (isEmpty && hasSavedContent && initialContent && !initialContentProcessedRef.current && !pendingTitleChanged) {
            return;
          }

          const pendingContentChanged = hasContentChanged(pending, lastSavedSnapshotRef.current);

          if (pendingContentChanged || pendingTitleChanged) {
            setIsSaving(true);
            void performAutosave(pending, 0);
          }
        }
        autosaveTimeoutRef.current = null;
      }, debounceMs);
    },
    [sessionId, performAutosave, debounceMs, hasContentChanged, initialContent],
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

  const forceSave = useCallback(
    async (snapshot: StoryForgeEditorSnapshot): Promise<void> => {
      if (!sessionId) {
        return;
      }

      // Clear any pending autosave timeout
      if (autosaveTimeoutRef.current) {
        clearTimeout(autosaveTimeoutRef.current);
        autosaveTimeoutRef.current = null;
      }

      // Update pending save ref to current snapshot
      pendingSaveRef.current = snapshot;

      // Wait for any in-progress save to complete before proceeding
      // Poll every 50ms until save is no longer in progress
      while (saveInProgressRef.current) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }

      // Now save immediately if content or title has changed
      const contentChanged = hasContentChanged(snapshot, lastSavedSnapshotRef.current);
      const titleChanged = title !== lastSavedTitleRef.current;

      if (contentChanged || titleChanged) {
        setIsSaving(true);
        await performAutosave(snapshot, 0);
      }
    },
    [sessionId, performAutosave, hasContentChanged],
  );

  return {
    state: { savedAt, isSaving, saveError },
    scheduleAutosave,
    retrySave,
    forceSave,
  };
};
