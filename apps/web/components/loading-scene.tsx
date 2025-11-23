'use client';

import { cn } from '@/lib/utils';

interface LoadingSceneProps {
  readonly label?: string;
  readonly className?: string;
}

export const LoadingScene = ({ label = 'Gathering inspiration…', className }: LoadingSceneProps) => {
  return (
    <div
      className={cn('flex flex-col items-center justify-center gap-4 py-16 text-center', className)}
      role="status"
    >
      <div aria-hidden className="loading-scene" />
      <p className="text-sm text-foreground/70">{label}</p>
    </div>
  );
};
