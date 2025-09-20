import en from "@/locales/en.json";

export type Locale = "en";

export type Messages = typeof en;

const dictionaries: Record<Locale, Messages> = {
  en
};

export function getMessages(locale: Locale): Messages {
  return dictionaries[locale];
}

export function translate(messages: Messages, key: string, fallback?: string): string {
  const segments = key.split(".");
  let current: unknown = messages;

  for (const segment of segments) {
    if (typeof current !== "object" || current === null || !(segment in current)) {
      return fallback ?? key;
    }
    current = (current as Record<string, unknown>)[segment];
  }

  if (typeof current === "string") {
    return current;
  }

  return fallback ?? key;
}
