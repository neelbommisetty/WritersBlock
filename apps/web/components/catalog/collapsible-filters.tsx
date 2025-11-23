'use client';

import { useState, useEffect } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

interface CollapsibleFiltersProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Collapsible filter section that is collapsed on mobile by default
 * and always expanded on desktop (md breakpoint and above).
 */
export const CollapsibleFilters = ({ children, className }: CollapsibleFiltersProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(true);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768); // md breakpoint
      // Auto-expand on desktop
      if (window.innerWidth >= 768) {
        setIsOpen(true);
      }
    };

    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // On mobile, use collapsible; on desktop, always show
  if (!isMobile) {
    return <div className={cn('space-y-4', className)}>{children}</div>;
  }

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className={cn('w-full', className)}>
      <CollapsibleTrigger className="w-full">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Filters</span>
          {isOpen ? (
            <ChevronUp className="h-4 w-4" aria-hidden />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden />
          )}
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2">
        <div className="space-y-4">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
};

