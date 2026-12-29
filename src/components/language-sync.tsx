"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { hasSavedLocale, useI18n } from "@/lib/i18n/provider";
import { isLocale } from "@/lib/i18n/locales";

/** Keeps the language with the account: restored on a new device, saved when it changes. */
export function LanguageSync() {
  const { locale, setLocale } = useI18n();
  const [userId, setUserId] = useState<string | null>(null);
  const stored = useRef<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const { data: row, error } = await supabase.from("user_settings").select("preferred_locale").eq("user_id", data.user.id).single();
      if (error) return;
      stored.current = row.preferred_locale;
      // A choice already made on this device wins; otherwise take the account's.
      if (!hasSavedLocale() && isLocale(row.preferred_locale)) setLocale(row.preferred_locale);
      setUserId(data.user.id);
    });
  }, [setLocale]);

  useEffect(() => {
    if (!userId || !hasSavedLocale() || stored.current === locale) return;
    stored.current = locale;
    createClient().from("user_settings").update({ preferred_locale: locale }).eq("user_id", userId).then(() => {});
  }, [userId, locale]);

  return null;
}
