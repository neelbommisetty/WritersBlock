import Link from 'next/link';
import type { Route } from 'next';

import { Button } from '@/components/ui/button';

export default function LandingPage() {
  return (
    <div className="space-y-16 py-6">
      <section className="space-y-6 text-center sm:text-left">
        <p className="text-sm uppercase tracking-widest text-foreground/70">Welcome to WritersBlock</p>
        <h1 className="font-display text-4xl sm:text-5xl">
          Your complete storytelling playground
        </h1>
        <p className="mx-auto max-w-2xl text-base text-foreground/70 sm:mx-0">
          Spark inspiration with AI-generated story prompts, write with confidence in Story Forge, and track your progress
          across sessions. From idea to draft, WritersBlock helps you write more often and with more delight.
        </p>
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
          <Button asChild size="lg">
            <Link href={"/story-spark" as Route}>Generate a story spark</Link>
          </Button>
          <Button asChild variant="ghost" size="lg">
            <Link href={"/story-forge" as Route}>Start writing</Link>
          </Button>
        </div>
      </section>

      <section className="space-y-12">
        <div className="grid gap-8 rounded-2xl border border-border/60 bg-background/70 p-8 sm:grid-cols-3">
          <article className="space-y-2">
            <h2 className="text-lg font-semibold">Generate story sparks</h2>
            <p className="text-sm text-foreground/70">
              Combine genre, plot points, and world settings to create AI-powered prompts tailored to your writing goals.
            </p>
          </article>
          <article className="space-y-2">
            <h2 className="text-lg font-semibold">Write in Story Forge</h2>
            <p className="text-sm text-foreground/70">
              Draft your stories in a distraction-free editor with autosave, session management, and rich formatting tools.
            </p>
          </article>
          <article className="space-y-2">
            <h2 className="text-lg font-semibold">Get AI feedback</h2>
            <p className="text-sm text-foreground/70">
              Evaluate your drafts for adherence to your story spark and receive contextual next-step suggestions.
            </p>
          </article>
        </div>

        <div className="grid gap-8 rounded-2xl border border-border/60 bg-background/70 p-8 sm:grid-cols-2">
          <article className="space-y-2">
            <h2 className="text-lg font-semibold">Track your progress</h2>
            <p className="text-sm text-foreground/70">
              Save favorite prompts, organize writing sessions, and monitor your progress from backlog to completed works.
            </p>
          </article>
          <article className="space-y-2">
            <h2 className="text-lg font-semibold">Write anywhere</h2>
            <p className="text-sm text-foreground/70">
              Your sessions sync across devices, so you can pick up where you left off whenever inspiration strikes.
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
