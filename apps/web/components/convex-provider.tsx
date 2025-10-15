'use client';

import type { ReactNode } from 'react';
import { useAuth } from '@clerk/nextjs';
import { ConvexProviderWithClerk } from 'convex/react-clerk';

import { getConvexClient } from '@/lib/convex/client';

const convexClient = getConvexClient();

type ConvexProviderProps = {
  readonly children: ReactNode;
};

export const ConvexProvider = ({ children }: ConvexProviderProps) => {
  return (
    <ConvexProviderWithClerk client={convexClient} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
};
