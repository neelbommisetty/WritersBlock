"use client";

import type { Route } from 'next';
import Link from 'next/link';
import { NotebookPen } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { MobileNav } from '@/components/mobile-nav';
import { SignedIn, SignedOut, UserButton } from '@clerk/nextjs';

export const SiteHeader = () => {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Link className="flex items-center gap-2 font-display text-heading" href="/">
            <NotebookPen aria-hidden className="h-6 w-6 text-accent" />
            <span>WritersBlock</span>
          </Link>
          <nav className="hidden items-center gap-1 text-sm font-medium sm:flex">
            <Button asChild variant="ghost" className="text-muted-foreground hover:text-foreground">
              <Link href="/story-spark" prefetch>
                Story spark generator
              </Link>
            </Button>
            <Button asChild variant="ghost" className="text-muted-foreground hover:text-foreground">
              <Link href={"/history" as Route} prefetch>
                History
              </Link>
            </Button>
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <MobileNav />
          <SignedOut>
            <div className="hidden items-center gap-2 sm:flex">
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
            {/* Mobile Auth Buttons (simplified) */}
            <div className="flex items-center gap-2 sm:hidden">
               <Button asChild size="sm">
                <Link href={"/sign-in" as Route} prefetch>
                  Sign in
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
