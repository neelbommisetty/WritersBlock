import './globals.css';

import type { Metadata } from 'next';
import { Special_Elite, Playfair_Display } from 'next/font/google';
import type { ReactNode } from 'react';

import { LayoutShell } from '@/components/layout-shell';
import { ThemeProvider } from '@/components/theme-provider';
import { themeConfig } from '@/theme.config';

if (themeConfig.fonts.typewriter.cssVariable !== '--font-typewriter') {
  console.warn('Theme config typewriter variable mismatch; update layout.tsx to keep in sync.');
}

if (themeConfig.fonts.calligraphic.cssVariable !== '--font-calligraphic') {
  console.warn('Theme config calligraphic variable mismatch; update layout.tsx to keep in sync.');
}

const typewriter = Special_Elite({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-typewriter',
});

const calligraphic = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-calligraphic',
});

export const metadata: Metadata = {
  title: 'WritersBlock Web',
  description: 'A fresh coat of paint for the WritersBlock prompt generator.',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    shortcut: [
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
  },
};

type LayoutProps = {
  readonly children: ReactNode;
};

export default function RootLayout({ children }: LayoutProps) {
  return (
    <html lang="en" className={`${typewriter.variable} ${calligraphic.variable}`} suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <ThemeProvider>
          <LayoutShell>{children}</LayoutShell>
        </ThemeProvider>
      </body>
    </html>
  );
}

// TODO: wire analytics + metadata enhancements once the app shell stabilises.
