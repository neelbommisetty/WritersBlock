"use client";

import type { Route } from 'next';
import Link from 'next/link';
import { NotebookPen } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { SignedIn, SignedOut, UserButton } from '@clerk/nextjs';

export const SiteHeader = () => {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Link className="flex items-center gap-2 font-display text-lg" href="/">
            <NotebookPen aria-hidden className="h-6 w-6 text-accent" />
            <span>WritersBlock</span>
          </Link>
          <nav className="hidden items-center gap-3 text-sm sm:flex">
            <Button asChild variant="ghost">
              <Link href="/" prefetch>
                Home
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/story-spark" prefetch>
                Story spark generator
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/prompt-history" prefetch>
                Story spark history
              </Link>
            </Button>
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <SignedOut>
            <div className="flex items-center gap-2">
              <Button asChild size="sm" variant="ghost">
                <Link href={"/sign-in" as Route} prefetch>
                  Sign in
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link href={"/sign-up" as Route} prefetch>
                  Sign up
                </Link>
              </Button>
            </div>
          </SignedOut>
          <SignedIn>
            <UserButton afterSignOutUrl="/" showName />
          </SignedIn>
        </div>
      </div>
    </header>
  );
};
