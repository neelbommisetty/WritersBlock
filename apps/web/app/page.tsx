import Link from 'next/link';

import { Button } from '@/components/ui/button';

export default function LandingPage() {
  return (
    <div className="space-y-16 py-6">
      <section className="space-y-6 text-center sm:text-left">
        <p className="text-sm uppercase tracking-widest text-foreground/70">Introducing WritersBlock</p>
        <h1 className="font-display text-4xl sm:text-5xl">
          Story sparks tailored for your next writing session
        </h1>
        <p className="mx-auto max-w-2xl text-base text-foreground/70 sm:mx-0">
          Discover curated prompts, keep your imagination fresh, and jump straight into the worlds you want to
          explore. The next chapter of WritersBlock is focused on helping you write more often and with more delight.
        </p>
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
          <Button asChild size="lg">
            <Link href="/prompt-generator">Launch prompt generator</Link>
          </Button>
          <Button asChild variant="ghost" size="lg">
            <Link href="/prompt-generator">Try a random idea</Link>
          </Button>
        </div>
      </section>

      <section className="grid gap-8 rounded-2xl border border-border/60 bg-background/70 p-8 sm:grid-cols-3">
        <article className="space-y-2">
          <h2 className="text-lg font-semibold">Build momentum</h2>
          <p className="text-sm text-foreground/70">Return every day for a new spark or keep iterating on your favourites.</p>
        </article>
        <article className="space-y-2">
          <h2 className="text-lg font-semibold">Shape every detail</h2>
          <p className="text-sm text-foreground/70">Dial in the genre, plot turn, and setting whenever inspiration needs a nudge.</p>
        </article>
        <article className="space-y-2">
          <h2 className="text-lg font-semibold">Grow with the roadmap</h2>
          <p className="text-sm text-foreground/70">Stay tuned for saved prompts, writing streaks, and collaboration features.</p>
        </article>
      </section>
    </div>
  );
}
