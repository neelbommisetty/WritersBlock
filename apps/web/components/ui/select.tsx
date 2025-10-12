'use client';

import { forwardRef, type ChangeEvent, type FocusEvent, type SelectHTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

interface NativeSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  readonly maxVisibleItems?: number;
}

export const Select = forwardRef<HTMLSelectElement, NativeSelectProps>(
  ({ className, children, maxVisibleItems = 7, onFocus, onBlur, onChange, size, multiple, ...props }, ref) => {
    const baseSize = size ?? 1;
    const isListbox = multiple || (typeof size === 'number' && size > 1);

    const expandOnFocus = (event: FocusEvent<HTMLSelectElement>) => {
      if (isListbox) {
        onFocus?.(event);
        return;
      }

      const optionCount = event.currentTarget.options.length;
      const expandedSize = Math.min(maxVisibleItems, optionCount);
      event.currentTarget.size = expandedSize;
      onFocus?.(event);
    };

    const collapseSelect = (event: FocusEvent<HTMLSelectElement>) => {
      if (isListbox) {
        onBlur?.(event);
        return;
      }

      event.currentTarget.size = baseSize;
      onBlur?.(event);
    };

    const handleChange = (event: ChangeEvent<HTMLSelectElement>) => {
      if (!isListbox) {
        event.currentTarget.size = baseSize;
      }
      onChange?.(event);
    };

    return (
      <select
        className={cn(
          'h-10 w-full rounded-md border border-border/80 bg-background px-3 py-2 text-sm shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
          className,
        )}
        ref={ref}
        size={baseSize}
        multiple={multiple}
        onFocus={expandOnFocus}
        onBlur={collapseSelect}
        onChange={handleChange}
        {...props}
      >
        {children}
      </select>
    );
  },
);
Select.displayName = 'Select';
