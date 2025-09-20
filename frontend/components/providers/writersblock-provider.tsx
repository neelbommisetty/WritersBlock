"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useSession } from "@supabase/auth-helpers-react";
import { exchangeSupabaseToken, fetchCurrentUser } from "@/lib/api";
import type { UserRead } from "@/lib/types";
import type { Locale } from "@/lib/i18n";
import { useTranslationContext } from "./translation-provider";

type WritersBlockContextValue = {
  token: string | null;
  user: UserRead | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

const WritersBlockContext = createContext<WritersBlockContextValue | undefined>(undefined);

export default function WritersBlockProvider({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const { setLanguage } = useTranslationContext();
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserRead | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyLanguage = useCallback(
    (candidate?: string) => {
      if (!candidate) {
        return;
      }
      const supported: Locale[] = ["en"];
      if (supported.includes(candidate as Locale)) {
        setLanguage(candidate as Locale);
      }
    },
    [setLanguage]
  );

  const syncAccount = useCallback(async () => {
    if (!session?.access_token) {
      setToken(null);
      setUser(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const tokenResponse = await exchangeSupabaseToken(
        session.access_token,
        (session.user?.user_metadata?.language as string | undefined) ?? undefined
      );
      setToken(tokenResponse.token);
      const profile = await fetchCurrentUser(tokenResponse.token);
      setUser(profile);
      applyLanguage(profile.language);
    } catch (err) {
      console.error("Failed to synchronise Supabase account", err);
      setToken(null);
      setUser(null);
      setError(err instanceof Error ? err.message : "Unknown authentication error");
    } finally {
      setLoading(false);
    }
  }, [session, applyLanguage]);

  useEffect(() => {
    void syncAccount();
  }, [syncAccount]);

  const value = useMemo<WritersBlockContextValue>(
    () => ({
      token,
      user,
      loading,
      error,
      refresh: syncAccount
    }),
    [token, user, loading, error, syncAccount]
  );

  return <WritersBlockContext.Provider value={value}>{children}</WritersBlockContext.Provider>;
}

export function useWritersBlock(): WritersBlockContextValue {
  const context = useContext(WritersBlockContext);
  if (!context) {
    throw new Error("useWritersBlock must be used within WritersBlockProvider");
  }
  return context;
}
