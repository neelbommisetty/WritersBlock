import Link from 'next/link';
import type { Route } from 'next';
import { Sparkles, PenTool, Bot, History, Smartphone, ArrowRight } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { HeroVisual } from '@/components/landing/hero-visual';
import { FeatureCard } from '@/components/landing/feature-card';

export default function LandingPage() {
  return (
    <div className="space-y-24 py-12">
      {/* Hero Section */}
      <section className="grid gap-12 lg:grid-cols-2 lg:items-center">
        <div className="space-y-8 text-center lg:text-left">
          <div className="space-y-4">
            <p className="text-sm font-medium uppercase tracking-widest text-accent">
              Welcome to WritersBlock
            </p>
            <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl md:text-6xl">
              Your complete storytelling playground
            </h1>
            <p className="mx-auto max-w-2xl text-lg text-muted-foreground lg:mx-0">
              Spark inspiration with AI-generated story prompts, write with confidence in Story
              Forge, and track your progress across sessions.
            </p>
          </div>

          <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-center lg:justify-start">
            <Button asChild size="lg" className="group h-12 px-8">
              <Link href={'/story-spark' as Route}>
                <Sparkles className="mr-2 h-4 w-4 transition-transform group-hover:scale-110" />
                Generate a story spark
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="group h-12 px-8">
              <Link href={'/story-forge' as Route}>
                <PenTool className="mr-2 h-4 w-4 transition-transform group-hover:scale-110" />
                Start writing
              </Link>
            </Button>
          </div>
        </div>

        <div className="flex justify-center lg:justify-end">
          <HeroVisual />
        </div>
      </section>

      {/* Features Grid */}
      <section className="space-y-12">
        <div className="text-center space-y-4">
          <h2 className="font-display text-3xl font-semibold">Everything you need to write</h2>
          <p className="text-muted-foreground max-w-2xl mx-auto">
            From the first spark of an idea to the final draft, we've got you covered.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <FeatureCard
            icon={Sparkles}
            title="Generate story sparks"
            description="Combine genre, plot points, and world settings to create AI-powered prompts tailored to your writing goals."
          />
          <FeatureCard
            icon={PenTool}
            title="Write in Story Forge"
            description="Draft your stories in a distraction-free editor with autosave, session management, and rich formatting tools."
          />
          <FeatureCard
            icon={Bot}
            title="Get AI feedback"
            description="Evaluate your drafts for adherence to your story spark and receive contextual next-step suggestions."
          />
          <FeatureCard
            icon={History}
            title="Track your progress"
            description="Save favorite prompts, organize writing sessions, and monitor your progress from backlog to completed works."
          />
          <FeatureCard
            icon={Smartphone}
            title="Write anywhere"
            description="Your sessions sync across devices, so you can pick up where you left off whenever inspiration strikes."
          />
          <div className="relative group overflow-hidden rounded-2xl border border-border/50 bg-gradient-to-br from-accent/10 to-background p-6 transition-all hover:shadow-lg">
            <div className="flex h-full flex-col justify-between gap-4">
              <div className="space-y-2">
                <h3 className="font-semibold">Ready to start?</h3>
                <p className="text-sm text-muted-foreground">
                  Join thousands of writers finding their flow.
                </p>
              </div>
              <Button asChild variant="secondary" className="w-full cursor-pointer">
                <Link href={'/story-spark' as Route}>
                  Try it now <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
