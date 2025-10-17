import Link from 'next/link';
import type { ReactNode } from 'react';

import { SiteHeader } from '@/components/site-header';

export const LayoutShell = ({ children }: { readonly children: ReactNode }) => {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />
      <main className="flex-1">
        <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">{children}</div>
      </main>
      <footer className="border-t border-border/60 bg-background/80 py-6 text-sm text-foreground/70">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>&copy; {new Date().getFullYear()} WritersBlock. All rights reserved.</span>
          <nav className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:gap-4">
            <Link href="/terms" className="transition hover:text-foreground">
              Terms &amp; Conditions
            </Link>
            <Link href="/privacy" className="transition hover:text-foreground">
              Privacy Policy
            </Link>
          </nav>
          <span className="italic">
            {/* TODO: replace placeholder copy with product messaging. */}
            Crafted for storytellers seeking fresh sparks.
          </span>
        </div>
      </footer>
    </div>
  );
};
