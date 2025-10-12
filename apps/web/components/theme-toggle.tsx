'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';

const THEME_SEQUENCE = ['parchment', 'ink'] as const;

type ThemeKey = (typeof THEME_SEQUENCE)[number];

export const ThemeToggle = () => {
  const { setTheme, theme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const currentTheme = useMemo(() => {
    if (!mounted) {
      return 'parchment' satisfies ThemeKey;
    }

    if (theme === 'system') {
      return (resolvedTheme as ThemeKey | undefined) ?? 'parchment';
    }

    return (theme as ThemeKey | undefined) ?? 'parchment';
  }, [mounted, resolvedTheme, theme]);

  const toggleTheme = () => {
    const currentIndex = THEME_SEQUENCE.indexOf(currentTheme as ThemeKey);
    const safeIndex = currentIndex === -1 ? 0 : currentIndex;
    const nextTheme = THEME_SEQUENCE[(safeIndex + 1) % THEME_SEQUENCE.length];
    setTheme(nextTheme);
  };

  const Icon = currentTheme === 'ink' ? Sun : Moon;
  const label = currentTheme === 'ink' ? 'Switch to parchment theme' : 'Switch to ink theme';

  return (
    <Button aria-label={label} onClick={toggleTheme} size="icon" variant="ghost">
      <Icon className="h-5 w-5" />
    </Button>
  );
};

// TODO: replace simple toggle with a palette selector when additional themes land.
