'use client';

import type { ComponentProps } from 'react';
import { ThemeProvider as NextThemesProvider } from 'next-themes';

import { themeConfig, type ThemeName } from '@/theme.config';

type ThemeProviderProps = ComponentProps<typeof NextThemesProvider>;
type ProviderProps = Omit<ThemeProviderProps, 'attribute' | 'defaultTheme' | 'themes' | 'value'>;

const themeValueMap: Record<ThemeName, string> = {
  parchment: 'parchment',
  ink: 'ink',
};

const themeNames = Object.keys(themeConfig.palettes) satisfies ThemeName[];

export const ThemeProvider = ({ children, ...props }: ProviderProps) => {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="parchment"
      enableSystem
      value={themeValueMap}
      themes={[...themeNames, 'system']}
      {...props}
    >
      {children}
    </NextThemesProvider>
  );
};
