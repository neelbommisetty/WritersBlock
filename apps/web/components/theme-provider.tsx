'use client';

import type { ComponentProps } from 'react';
import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { StyleProvider } from '@/components/style-provider';

type ThemeProviderProps = ComponentProps<typeof NextThemesProvider>;
type ProviderProps = Omit<ThemeProviderProps, 'attribute' | 'defaultTheme'>;

export const ThemeProvider = ({ children, ...props }: ProviderProps) => {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      {...props}
    >
      <StyleProvider>
        {children}
      </StyleProvider>
    </NextThemesProvider>
  );
};
