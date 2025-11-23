import './globals.css';

import type { Metadata } from '@/lib/next-metadata';
import { Special_Elite, Playfair_Display, Inter, EB_Garamond } from 'next/font/google';
import type { ReactNode } from 'react';

import { ClerkProvider } from '@clerk/nextjs';

import { LayoutShell } from '@/components/layout-shell';
import { PosthogProvider } from '@/components/posthog-provider';
import { ThemeProvider } from '@/components/theme-provider';

const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

if (!publishableKey) {
  throw new Error('Missing NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY environment variable.');
}

// Use CSS variables for Clerk so it adapts to the theme (dark/light/typewriter/etc)
const clerkAppearance = {
  variables: {
    // Use static colors for primary/avatar to avoid server-side generation issues with CSS vars
    colorPrimary: 'hsl(var(--primary))',
    colorTextOnPrimary: 'hsl(var(--primary-foreground))',

    colorBackground: 'hsl(var(--card))',
    colorText: 'hsl(var(--foreground))',
    colorMutedForeground: 'hsl(var(--muted-foreground))',
    colorInput: 'hsl(var(--input))',
    colorInputForeground: 'hsl(var(--foreground))',
  },
  elements: {
    // Remove default button styling from the user button trigger to avoid conflicts
    userButtonTrigger: 'border-none shadow-none ring-0 focus:ring-0',
    userButtonBox: 'border-none shadow-none',

    // Popover/Dropdown styling
    userButtonPopoverCard: 'bg-card text-card-foreground border border-border shadow-md rounded-md',
    userButtonPopoverActionButton: 'text-foreground hover:bg-muted hover:text-foreground',
    userButtonPopoverActionButtonText: 'text-foreground',
    userButtonPopoverActionButtonIcon: 'text-muted-foreground',
    userButtonPopoverFooter: 'hidden', // Optional: hide branding if desired, or style it

    card: 'bg-card text-card-foreground border-border shadow-sm',
    headerTitle: 'text-foreground font-display',
    headerSubtitle: 'text-muted-foreground',
    socialButtonsBlockButton: 'border-border text-foreground hover:bg-muted',
    formFieldLabel: 'text-foreground',
    formFieldInput: 'bg-input text-foreground border-border',
    footerActionLink: 'text-accent hover:text-accent/90',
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
