import Link from 'next/link';

export default function HomePage() {
  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h1 className="font-display text-3xl sm:text-4xl">Welcome to WritersBlock Web</h1>
        <p className="max-w-2xl text-base text-foreground/80">
          We are rebuilding the story prompt experience with a modern Next.js frontend. Use the navigation above to
          explore the in-progress interface, or check back soon for the interactive prompt builder.
        </p>
      </section>
      <section className="rounded-lg border border-border/60 bg-background/60 p-6 shadow-sm">
        <h2 className="font-display text-xl">Next steps</h2>
        <ul className="mt-4 list-disc space-y-2 pl-6 text-sm text-foreground/80">
          <li>TODO: wire collection pickers for genres, plot points, and world settings.</li>
          <li>TODO: surface prompt history and sharing affordances.</li>
          <li>
            Need API docs? Review the{' '}
            <Link className="underline" href="https://github.com/neelbommisetty/WritersBlock/tree/main/apps/api">
              existing Hono service
            </Link>{' '}
            while the UI scaffolding settles.
          </li>
        </ul>
      </section>
    </div>
  );
}
