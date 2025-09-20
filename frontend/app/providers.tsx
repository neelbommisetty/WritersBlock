"use client";

import { SessionContextProvider } from "@supabase/auth-helpers-react";
import { createBrowserSupabaseClient } from "@supabase/auth-helpers-nextjs";
import { useState } from "react";
import WritersBlockProvider from "@/components/providers/writersblock-provider";
import TranslationProvider from "@/components/providers/translation-provider";

export default function Providers({
  children
}: {
  children: React.ReactNode;
}) {
  const [supabaseClient] = useState(() => createBrowserSupabaseClient());

  return (
    <SessionContextProvider supabaseClient={supabaseClient}>
      <TranslationProvider>
        <WritersBlockProvider>{children}</WritersBlockProvider>
      </TranslationProvider>
    </SessionContextProvider>
  );
}
