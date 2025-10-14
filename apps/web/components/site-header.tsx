"use client";

import type { Route } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { NotebookPen } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { SignedIn, SignedOut, UserButton, useUser } from '@clerk/nextjs';

export const SiteHeader = () => {
  const { user } = useUser();

  const emailAddress = user?.primaryEmailAddress?.emailAddress ?? user?.emailAddresses?.[0]?.emailAddress;
  const profileImageUrl = user?.imageUrl;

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
              <Link href="/prompt-generator" prefetch>
                Prompt generator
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
            <div className="flex items-center gap-3">
              {profileImageUrl ? (
                <span className="relative flex h-8 w-8 overflow-hidden rounded-full border border-border/70">
                  <Image
                    alt="User avatar"
                    fill
                    sizes="32px"
                    src={profileImageUrl}
                    className="object-cover"
                    unoptimized
                  />
                </span>
              ) : null}
              {emailAddress ? <span className="hidden text-sm font-medium sm:inline">{emailAddress}</span> : null}
              <UserButton afterSignOutUrl="/" showName={false} />
            </div>
          </SignedIn>
        </div>
      </div>
    </header>
  );
};
