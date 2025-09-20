import Link from "next/link";

const features = [
  "Prompt generator that blends genre, plot, and setting",
  "Autosaving editor with evaluation insights",
  "Peer review safeguards and weighted feedback",
  "Progress analytics and personalised recommendations"
];

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col items-center justify-center gap-12 px-6 py-16 text-center">
      <section className="space-y-6">
        <p className="inline-flex rounded-full border border-brand/50 px-4 py-1 text-sm font-medium uppercase tracking-wide text-brand">
          WritersBlock
        </p>
        <h1 className="text-4xl font-bold sm:text-5xl">
          Your AI-assisted studio for crafting captivating short stories
        </h1>
        <p className="mx-auto max-w-2xl text-lg text-slate-300">
          Generate prompts, draft with confidence, receive constructive feedback, and watch your
          writing improve over time — all in one extensible workspace built with modern web
          technology.
        </p>
        <div className="flex flex-wrap justify-center gap-4">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 font-semibold text-white shadow-lg shadow-brand/30 transition hover:bg-brand-dark"
          >
            Start writing now →
          </Link>
          <a
            href="https://supabase.com/docs/guides/auth"
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-slate-600 px-6 py-3 font-semibold text-slate-200 transition hover:border-brand hover:text-white"
          >
            Learn about Supabase Auth
          </a>
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-2">
        {features.map((feature) => (
          <div
            key={feature}
            className="rounded-2xl border border-slate-700 bg-slate-900/60 p-6 text-left shadow-xl"
          >
            <h3 className="text-xl font-semibold text-slate-100">{feature}</h3>
          </div>
        ))}
      </section>
    </main>
  );
}
