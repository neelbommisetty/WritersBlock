"use client";

import { useEffect } from "react";
import { Auth } from "@supabase/auth-ui-react";
import { ThemeSupa } from "@supabase/auth-ui-shared";
import { useRouter } from "next/navigation";
import { useSession, useSupabaseClient } from "@supabase/auth-helpers-react";
import { useTranslations } from "@/lib/i18n";

export default function LoginScreen() {
  const supabase = useSupabaseClient();
  const session = useSession();
  const router = useRouter();
  const t = useTranslations();

  useEffect(() => {
    if (session) {
      router.replace("/dashboard");
    }
  }, [session, router]);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-6 px-6 py-12">
      <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-10 shadow-2xl shadow-brand/10">
        <h1 className="text-3xl font-semibold text-white">
          {t("auth.title", "Sign in or create an account")}
        </h1>
        <p className="mt-2 text-sm text-slate-300">
          {t(
            "auth.subtitle",
            "Securely authenticate with Supabase Auth to unlock collaborative writing features."
          )}
        </p>
        <div className="mt-8 rounded-2xl bg-slate-950/60 p-6">
          <Auth
            supabaseClient={supabase}
            appearance={{
              theme: ThemeSupa,
              variables: {
                default: {
                  colors: {
                    brand: "#6d28d9",
                    brandAccent: "#4c1d95"
                  }
                }
              }
            }}
            providers={[]}
            redirectTo={typeof window !== "undefined" ? `${window.location.origin}/dashboard` : undefined}
          />
        </div>
      </div>
      <p className="text-center text-xs text-slate-400">
        {t(
          "auth.notice",
          "Supabase Auth is open source and can be self-hosted to keep infrastructure costs minimal."
        )}
      </p>
    </div>
  );
}
