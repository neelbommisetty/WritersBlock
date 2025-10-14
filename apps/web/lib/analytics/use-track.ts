'use client';

import { useCallback } from 'react';
import type { CaptureOptions, Properties } from 'posthog-js';

import { capturePosthogEvent } from './posthog';

type TrackEvent = (eventName: string, properties?: Properties, options?: CaptureOptions) => void;

export function useTrack(): TrackEvent {
  return useCallback((eventName, properties, options) => {
    capturePosthogEvent(eventName, properties, options);
  }, []);
}
