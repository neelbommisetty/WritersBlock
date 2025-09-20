"use client";

import { Session } from "@supabase/supabase-js";
import { useSupabaseClient } from "@supabase/auth-helpers-react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useCallback } from "react";
import { useWritersBlock } from "@/components/providers/writersblock-provider";
import { useTranslationContext, useTranslations } from "@/components/providers/translation-provider";

const languages = [
  { code: "en", label: "English" }
];

type Props = {
  session: Session;
  children: React.ReactNode;
};

export default function DashboardShell({ session, children }: Props) {
  const supabase = useSupabaseClient();
  const pathname = usePathname();
  const { language, setLanguage } = useTranslationContext();
  const { user } = useWritersBlock();
  const t = useTranslations();

  const handleSignOut = useCallback(async () => {
    await supabase.auth.signOut();
    window.location.href = "/";
  }, [supabase]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-950">
      <header className="border-b border-slate-800 bg-slate-900/80">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-6 px-6 py-4">
          <Link href="/dashboard" className="text-lg font-semibold text-white">
            WritersBlock
          </Link>
          <nav className="flex items-center gap-4 text-sm text-slate-300">
            <Link
              href="/dashboard"
              className={`rounded-full px-4 py-2 transition ${
                pathname === "/dashboard" ? "bg-brand/80 text-white" : "hover:text-white"
              }`}
            >
              Workspace
            </Link>
            <Link
              href="/dashboard/explore"
              className={`rounded-full px-4 py-2 transition ${
                pathname?.startsWith("/dashboard/explore")
                  ? "bg-brand/80 text-white"
                  : "hover:text-white"
              }`}
            >
              Explore
            </Link>
            <Link
              href="/dashboard/settings"
              className={`rounded-full px-4 py-2 transition ${
                pathname?.startsWith("/dashboard/settings")
                  ? "bg-brand/80 text-white"
                  : "hover:text-white"
              }`}
            >
              Settings
            </Link>
            <Link
              href="/"
              className={`rounded-full px-4 py-2 transition ${
                pathname === "/" ? "bg-slate-800 text-white" : "hover:text-white"
              }`}
            >
              Overview
            </Link>
          </nav>
          <div className="flex items-center gap-3 text-sm text-slate-200">
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value as typeof language)}
              className="rounded-full border border-slate-700 bg-slate-900 px-3 py-2 text-xs uppercase tracking-wide"
            >
              {languages.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-xs text-slate-400">{t("dashboard.welcome", "Welcome back")}</span>
              <span className="font-semibold text-white">
                {user?.display_name ?? session.user.email ?? "Writer"}
              </span>
            </div>
            <button
              onClick={handleSignOut}
              className="rounded-full border border-slate-700 px-4 py-2 text-xs font-semibold uppercase tracking-wide transition hover:border-brand hover:text-white"
            >
              {t("auth.logout", "Sign out")}
            </button>
          </div>
        </div>
      </header>
      <main className="flex-1 bg-slate-950 pb-16">
        <div className="mx-auto w-full max-w-6xl px-6 py-10">{children}</div>
      </main>
    </div>
  );
}
