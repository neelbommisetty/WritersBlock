import Link from 'next/link';

import { ThemeSelector } from '@/components/theme-selector';

export const SiteFooter = () => {
  return (
    <footer className="sticky bottom-0 z-30 border-t border-border/60 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60 py-6 text-small text-foreground/70">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <span>&copy; {new Date().getFullYear()} WritersBlock. All rights reserved.</span>
            <nav className="flex gap-4">
              <Link href="/terms" className="transition hover:text-foreground">
                Terms &amp; Conditions
              </Link>
              <Link href="/privacy" className="transition hover:text-foreground">
                Privacy Policy
              </Link>
            </nav>
          </div>
          <span className="italic">
            Crafted for storytellers seeking fresh sparks.
          </span>
        </div>
        <div className="flex items-center gap-4 sm:self-center">
          <ThemeSelector />
        </div>
      </div>
    </footer>
  );
};

