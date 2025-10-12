import type { HTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  readonly variant?: 'default' | 'outline';
};

export const Badge = ({ className, variant = 'default', ...props }: BadgeProps) => {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium uppercase tracking-wide',
        variant === 'default'
          ? 'border-border/80 bg-muted/60 text-foreground/90'
          : 'border-border/80 bg-transparent text-foreground/70',
        className,
      )}
      {...props}
    />
  );
};
