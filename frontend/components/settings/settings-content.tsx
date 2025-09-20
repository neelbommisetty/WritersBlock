"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { updateUserSettings } from "@/lib/api";
import { useWritersBlock } from "@/components/providers/writersblock-provider";
import { useTranslations } from "@/components/providers/translation-provider";

export default function SettingsContent(): JSX.Element {
  const { token, user, refresh } = useWritersBlock();
  const t = useTranslations();

  const [allowNsfw, setAllowNsfw] = useState<boolean>(user?.allow_nsfw ?? false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAllowNsfw(user?.allow_nsfw ?? false);
  }, [user?.allow_nsfw]);

  const nsfwStatusLabel = useMemo(() => {
    if (allowNsfw) {
      return t("settings.nsfw.enabled", "NSFW mode is currently enabled.");
    }
    return t("settings.nsfw.disabled", "NSFW mode is currently disabled.");
  }, [allowNsfw, t]);

  const handleToggle = useCallback(
    async (enabled: boolean) => {
      if (!token) {
        return;
      }
      setSaving(true);
      setError(null);
      setStatus(null);
      try {
        await updateUserSettings(token, { allow_nsfw: enabled });
        setAllowNsfw(enabled);
        setStatus(
          enabled
            ? t("settings.saveSuccessEnabled", "NSFW mode enabled. Age-restricted stories will now appear where available.")
            : t("settings.saveSuccessDisabled", "NSFW mode disabled. Age-restricted stories will remain hidden.")
        );
        await refresh();
      } catch (err) {
        console.error("Failed to update settings", err);
        setAllowNsfw(user?.allow_nsfw ?? false);
        setError(
          err instanceof Error
            ? err.message
            : t("settings.saveError", "We couldn't update your settings. Please try again.")
        );
      } finally {
        setSaving(false);
      }
    },
    [token, t, refresh, user?.allow_nsfw]
  );

  return (
    <div className="space-y-10">
      <header className="rounded-3xl border border-slate-800 bg-slate-900/60 p-8 shadow-xl shadow-black/20">
        <h1 className="text-3xl font-bold text-white sm:text-4xl">
          {t("settings.title", "Account settings")}
        </h1>
        <p className="mt-3 max-w-2xl text-sm text-slate-300 sm:text-base">
          {t(
            "settings.subtitle",
            "Manage personalisation and safety preferences for your WritersBlock experience."
          )}
        </p>
      </header>

      <section className="space-y-4 rounded-3xl border border-slate-800 bg-slate-900/50 p-8">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-white">
              {t("settings.nsfw.heading", "NSFW mode")}
            </h2>
            <p className="text-sm text-slate-300">
              {t(
                "settings.nsfw.description",
                "Hide or reveal stories that contain mature themes. Enabling NSFW mode confirms you are over 18 years old."
              )}
            </p>
          </div>
          <label className="flex items-center gap-3 text-sm text-slate-200">
            <input
              type="checkbox"
              className="h-5 w-5 rounded border border-slate-600 bg-slate-950 text-brand focus:ring-brand"
              checked={allowNsfw}
              onChange={(event) => void handleToggle(event.target.checked)}
              disabled={saving}
            />
            <span>{t("settings.nsfw.toggleLabel", "Enable NSFW mode")}</span>
          </label>
        </div>
        <p className="text-sm text-slate-400">{nsfwStatusLabel}</p>
        <p className="text-xs uppercase tracking-wide text-rose-300">
          {t("settings.nsfw.warning", "Warning: NSFW stories may include explicit sexual content or graphic violence.")}
        </p>
        {status && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {status}
          </div>
        )}
        {error && (
          <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}
      </section>
    </div>
  );
}

