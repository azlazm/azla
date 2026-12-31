"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { TURNSTILE_SITE_KEY } from "@/lib/auth/security";

type Api = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: Api } }

const SOURCE = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | null = null;
function load() {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SOURCE;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { loading = null; script.remove(); reject(new Error("Turnstile did not load")); };
    document.head.append(script);
  });
  return loading;
}

/**
 * The anti-bot check, placed inside a form. A token works once, so it starts over after every answer
 * from the server (`round`). If it cannot load, the form is sent without a token and is refused.
 */
export function Turnstile({ round }: { round: unknown }) {
  const { t, locale } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    let gone = false;
    load().then(() => {
      if (gone || !box.current || !window.turnstile) return;
      widget.current = window.turnstile.render(box.current, { sitekey: TURNSTILE_SITE_KEY, language: locale, size: "flexible" });
    }).catch(() => { if (!gone) setFailed(true); });
    return () => {
      gone = true;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, [locale]);
  useEffect(() => {
    if (widget.current) window.turnstile?.reset(widget.current);
  }, [round]);
  if (!TURNSTILE_SITE_KEY) return null;
  return (
    <div>
      <div ref={box} className="min-h-[65px]" />
      {failed && <p role="alert" className="text-sm text-danger">{t("auth.captchaLoad")}</p>}
    </div>
  );
}
