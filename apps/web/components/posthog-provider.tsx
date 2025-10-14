'use client';

import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

import { initPosthog } from '@/lib/analytics/posthog';

type PosthogProviderProps = {
  readonly children: ReactNode;
};

export function PosthogProvider({ children }: PosthogProviderProps) {
  const pathname = usePathname();

  useEffect(() => {
    initPosthog();
  }, []);

  useEffect(() => {
    const analytics = initPosthog();

    if (!analytics) {
      return;
    }

    analytics.capture('$pageview', {
      $current_url: window.location.href,
      $pathname: pathname,
    });
  }, [pathname]);

  return <>{children}</>;
}
