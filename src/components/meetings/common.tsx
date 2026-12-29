"use client";

import { formatDateTime } from "@/lib/time";
import { useState, useSyncExternalStore } from "react";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { Button } from "@/components/ui/button";

const noop = () => () => {};

/** The database names personal rooms in English; show that part in the reader's language. */
export const meetingTitle = (title: string, t: (key: MessageKey) => string) => title.replace(/ - Personal room$/, ` - ${t("meeting.personal")}`);

/** Formats in the visitor's own time zone, after hydration. */
export function LocalTime({ value }: { value: string }) {
  const { locale } = useI18n();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return <time dateTime={value}>{mounted ? formatDateTime(value, locale) : ""}</time>;
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); }
    catch { window.prompt(label, text); }
  }
  return <Button type="button" variant="outline" onClick={copy}>{done ? t("meeting.copied") : label}</Button>;
}
