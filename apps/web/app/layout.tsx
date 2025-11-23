import './globals.css';

import type { Metadata } from '@/lib/next-metadata';
import { Special_Elite, Playfair_Display, Inter, EB_Garamond } from 'next/font/google';
import type { ReactNode } from 'react';

import { ClerkProvider } from '@clerk/nextjs';

import { LayoutShell } from '@/components/layout-shell';
import { PosthogProvider } from '@/components/posthog-provider';
import { ThemeProvider } from '@/components/theme-provider';
import { themeConfig } from '@/theme.config';

const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

if (!publishableKey) {
  throw new Error('Missing NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY environment variable.');
}

const clerkAppearance = {
  variables: {
    colorPrimary: `hsl(${themeConfig.styles.modern.colors.light.accent})`,
    colorBackground: `hsl(${themeConfig.styles.modern.colors.light.background})`,
    colorText: `hsl(${themeConfig.styles.modern.colors.light.foreground})`,
    colorTextSecondary: `hsl(${themeConfig.styles.modern.colors.light.foreground})`,
    colorTextOnPrimary: `hsl(${themeConfig.styles.modern.colors.light.foreground})`,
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

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-modern',
});

const ebGaramond = EB_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-parchment',
});

export const metadata: Metadata = {
  title: 'WritersBlock Web',
  description: 'A fresh coat of paint for the WritersBlock story spark generator.',
};

type LayoutProps = {
  readonly children: ReactNode;
};

export default function RootLayout({ children }: LayoutProps) {
  return (
    <ClerkProvider publishableKey={publishableKey} appearance={clerkAppearance} afterSignOutUrl="/">
      <html
        lang="en"
        className={`${typewriter.variable} ${calligraphic.variable} ${inter.variable} ${ebGaramond.variable}`}
        suppressHydrationWarning
      >
        <body className="min-h-screen bg-background text-foreground antialiased">
          <PosthogProvider>
            <ThemeProvider>
              <LayoutShell>{children}</LayoutShell>
            </ThemeProvider>
          </PosthogProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}

// TODO: wire analytics + metadata enhancements once the app shell stabilises.
