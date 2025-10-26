'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { startTransition, useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';

const THEME_SEQUENCE = ['parchment', 'ink'] as const;

type ThemeKey = (typeof THEME_SEQUENCE)[number];

const isThemeKey = (value: unknown): value is ThemeKey =>
  typeof value === 'string' && (THEME_SEQUENCE as readonly string[]).includes(value);

export const ThemeToggle = () => {
  const { setTheme, theme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    startTransition(() => {
      setMounted(true);
    });
  }, []);

  const currentTheme: ThemeKey = useMemo(() => {
    if (!mounted) {
      return 'parchment';
    }

    if (theme === 'system') {
      return isThemeKey(resolvedTheme) ? resolvedTheme : 'parchment';
    }

    return isThemeKey(theme) ? theme : 'parchment';
  }, [mounted, resolvedTheme, theme]);

  const toggleTheme = () => {
    const currentIndex = THEME_SEQUENCE.findIndex((value) => value === currentTheme);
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
