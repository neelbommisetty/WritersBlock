"use client";

import { createContext, useContext, useMemo, useState } from "react";
import type { Locale, Messages } from "@/lib/i18n";
import { getMessages, translate } from "@/lib/i18n";

type TranslationContextValue = {
  language: Locale;
  messages: Messages;
  setLanguage: (locale: Locale) => void;
  t: (key: string, fallback?: string) => string;
};

const TranslationContext = createContext<TranslationContextValue | undefined>(undefined);

export default function TranslationProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguage] = useState<Locale>("en");
  const messages = useMemo(() => getMessages(language), [language]);

  const value = useMemo<TranslationContextValue>(() => {
    return {
      language,
      messages,
      setLanguage,
      t: (key: string, fallback?: string) => translate(messages, key, fallback)
    };
  }, [language, messages]);

  return <TranslationContext.Provider value={value}>{children}</TranslationContext.Provider>;
}

export function useTranslationContext(): TranslationContextValue {
  const context = useContext(TranslationContext);
  if (!context) {
    throw new Error("useTranslationContext must be used within TranslationProvider");
  }
  return context;
}

export function useTranslations() {
  const { t } = useTranslationContext();
  return t;
}
