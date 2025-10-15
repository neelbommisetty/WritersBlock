import './globals.css';

import type { Metadata } from 'next';
import { Special_Elite, Playfair_Display } from 'next/font/google';
import type { ReactNode } from 'react';

import { ClerkProvider } from '@clerk/nextjs';

import { ConvexProvider } from '@/components/convex-provider';
import { LayoutShell } from '@/components/layout-shell';
import { PosthogProvider } from '@/components/posthog-provider';
import { ThemeProvider } from '@/components/theme-provider';
import { themeConfig } from '@/theme.config';

if (themeConfig.fonts.typewriter.cssVariable !== '--font-typewriter') {
  console.warn('Theme config typewriter variable mismatch; update layout.tsx to keep in sync.');
}

if (themeConfig.fonts.calligraphic.cssVariable !== '--font-calligraphic') {
  console.warn('Theme config calligraphic variable mismatch; update layout.tsx to keep in sync.');
}

const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

if (!publishableKey) {
  throw new Error('Missing NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY environment variable.');
}

const clerkAppearance = {
  variables: {
    colorPrimary: `hsl(${themeConfig.palettes.parchment.tokens.accent})`,
    colorBackground: `hsl(${themeConfig.palettes.parchment.tokens.background})`,
    colorText: `hsl(${themeConfig.palettes.parchment.tokens.foreground})`,
    colorTextSecondary: `hsl(${themeConfig.palettes.parchment.tokens.foreground})`,
    colorTextOnPrimary: `hsl(${themeConfig.palettes.parchment.tokens.foreground})`,
  },
};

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
};

type LayoutProps = {
  readonly children: ReactNode;
};

export default function RootLayout({ children }: LayoutProps) {
  return (
    <ClerkProvider publishableKey={publishableKey} appearance={clerkAppearance} afterSignOutUrl="/">
      <html lang="en" className={`${typewriter.variable} ${calligraphic.variable}`} suppressHydrationWarning>
        <body className="min-h-screen bg-background text-foreground antialiased">
          <ConvexProvider>
            <PosthogProvider>
              <ThemeProvider>
                <LayoutShell>{children}</LayoutShell>
              </ThemeProvider>
            </PosthogProvider>
          </ConvexProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}

// TODO: wire analytics + metadata enhancements once the app shell stabilises.