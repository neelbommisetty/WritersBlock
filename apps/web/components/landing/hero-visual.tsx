'use client';

import { Sparkles, Globe, BookOpen } from 'lucide-react';

export function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-[320px] rotate-3 transform transition-transform hover:rotate-0 sm:max-w-[400px] lg:mx-0">
      {/* Background decoration */}
      <div className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-accent to-primary opacity-20 blur-xl" />

      {/* Card Content */}
      <div className="relative flex flex-col gap-6 rounded-xl border border-border/50 bg-card p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-border/50 pb-4">
          <div className="flex items-center gap-2 text-accent">
            <Sparkles className="h-5 w-5" />
            <span className="text-sm font-semibold uppercase tracking-wider">Story Spark</span>
          </div>
          <div className="h-2 w-2 rounded-full bg-accent animate-pulse" />
        </div>

        <div className="space-y-4">
          <div className="space-y-1">
            <span className="text-xs font-medium uppercase text-muted-foreground">Genre</span>
            <p className="font-display text-lg">Cyberpunk Noir</p>
          </div>

          <div className="space-y-1">
            <span className="text-xs font-medium uppercase text-muted-foreground">Plot Point</span>
            <p className="text-base">
              A retired detective discovers their memories have been tampered with.
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-xs font-medium uppercase text-muted-foreground">Setting</span>
            <p className="text-base">A neon-drenched city that never sees the sun.</p>
          </div>
        </div>

        <div className="flex gap-2 pt-2">
          <div className="h-8 w-8 rounded-full bg-accent/10 flex items-center justify-center">
            <Globe className="h-4 w-4 text-accent" />
          </div>
          <div className="h-8 w-8 rounded-full bg-accent/10 flex items-center justify-center">
            <BookOpen className="h-4 w-4 text-accent" />
          </div>
        </div>
      </div>
    </div>
  );
}
