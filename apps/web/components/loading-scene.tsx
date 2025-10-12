'use client';

import { useMemo } from 'react';
import { useTheme } from 'next-themes';

import { cn } from '@/lib/utils';

interface LoadingSceneProps {
  readonly label?: string;
  readonly className?: string;
}

export const LoadingScene = ({ label = 'Gathering inspiration…', className }: LoadingSceneProps) => {
  const { resolvedTheme } = useTheme();
  const theme = useMemo(() => (resolvedTheme === 'ink' ? 'ink' : 'parchment'), [resolvedTheme]);

  return (
    <div className={cn('flex flex-col items-center justify-center gap-4 py-16 text-center', className)} role="status">
      <div aria-hidden className={cn('loading-scene', `loading-scene-${theme}`)} />
      <p className="text-sm text-foreground/70">{label}</p>
    </div>
  );
};
