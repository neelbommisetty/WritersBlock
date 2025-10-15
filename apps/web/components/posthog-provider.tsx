'use client';

import { useUser } from '@clerk/nextjs';
import posthog from 'posthog-js';
import { PostHogProvider as PHProvider } from 'posthog-js/react';
import { useEffect } from 'react';

export function PosthogProvider({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, user } = useUser();

  useEffect(() => {
    posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY!, {
      api_host: '/ingest',
      ui_host: 'https://us.posthog.com',
      defaults: '2025-05-24',
      capture_exceptions: true,
      debug: process.env.NODE_ENV === 'development',
    });
  }, []);

  useEffect(() => {
    if (!isLoaded) {
      return;
    }

    const userId = user?.id;
    const emailAddress = user?.primaryEmailAddress?.emailAddress ?? undefined;
    const fallbackFullName = [user?.firstName, user?.lastName]
      .map((part) => part?.trim())
      .filter((part): part is string => Boolean(part && part.length > 0))
      .join(' ')
      .trim();
    const preferredFullName = (user?.fullName ?? '').trim();
    const fullName = preferredFullName.length > 0 ? preferredFullName : fallbackFullName;

    if (isSignedIn && userId) {
      posthog.identify(userId, {
        email: emailAddress,
        name: fullName.length > 0 ? fullName : undefined,
      });

      return;
    }

    posthog.reset();
  }, [isLoaded, isSignedIn, user?.id, user?.primaryEmailAddress?.emailAddress, user?.fullName, user?.firstName, user?.lastName]);

  return <PHProvider client={posthog}>{children}</PHProvider>;
}
