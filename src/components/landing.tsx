"use client";

import Link from "next/link";
import { Check, MessageSquare, ScreenShare, ShieldCheck, Video } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./ui/button";

const features = [["video", Video], ["screen", ScreenShare], ["chat", MessageSquare], ["host", ShieldCheck]] as const;

function Soon({ className }: { className?: string }) {
  const { t } = useI18n();
  return <span className={cn("rounded-full border border-current px-2 py-0.5 text-[11px] font-medium opacity-70", className)}>{t("soon")}</span>;
}

export function Landing() {
  const { t } = useI18n();
  return (
    <main>
      <section className="mx-auto max-w-4xl px-5 py-24 text-center sm:py-32">
        <p className="text-sm font-medium uppercase tracking-widest text-muted-foreground">{t("hero.eyebrow")}</p>
        <h1 className="mt-5 text-balance text-5xl font-bold tracking-tight sm:text-7xl">{t("hero.title")}</h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">{t("hero.body")}</p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Link href="/start" className={buttonVariants({ size: "lg" })}>{t("hero.start")} <Soon /></Link>
          <Link href="/join" className={buttonVariants({ size: "lg", variant: "outline" })}>{t("hero.join")} <Soon /></Link>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
        <h2 className="text-3xl font-bold tracking-tight">{t("features.title")}</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(([key, Icon]) => (
            <article key={key} className="rounded-2xl border border-border p-6 transition hover:-translate-y-1">
              <Icon className="size-6" />
              <h3 className="mt-5 font-semibold">{t(`features.${key}.title`)}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{t(`features.${key}.body`)}</p>
              <Soon className="mt-4 inline-block" />
            </article>
          ))}
        </div>
      </section>

      <section className="bg-foreground text-background">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-3xl font-bold tracking-tight">{t("benefits.title")}</h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-3">
            {(["browser", "theme", "lang"] as const).map((key) => (
              <li key={key} className="flex gap-3"><Check className="size-5 shrink-0" />{t(`benefits.${key}`)}</li>
            ))}
          </ul>
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-4xl scroll-mt-20 px-5 py-20">
        <h2 className="text-3xl font-bold tracking-tight">{t("pricing.title")}</h2>
        <p className="mt-2 text-muted-foreground">{t("pricing.note")}</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {(["free", "pro"] as const).map((plan) => (
            <article key={plan} className="rounded-2xl border border-border p-8">
              <div className="flex items-center justify-between"><h3 className="text-xl font-semibold">{t(`pricing.${plan}`)}</h3><Soon /></div>
              <p className="mt-3 text-muted-foreground">{t(`pricing.${plan}.body`)}</p>
              <p className="mt-6 text-2xl font-bold">{t("pricing.tba")}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-16">
        <h2 className="text-3xl font-bold tracking-tight">{t("faq.title")}</h2>
        <div className="mt-6 divide-y divide-border border-y border-border">
          {(["ready", "size", "free"] as const).map((key) => (
            <details key={key} className="py-4">
              <summary className="cursor-pointer font-medium">{t(`faq.${key}.q`)}</summary>
              <p className="mt-2 text-muted-foreground">{t(`faq.${key}.a`)}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 px-5 py-8 text-sm text-muted-foreground">
          <span>© 2026 AZLA. {t("footer.tagline")}</span>
          <Link href="/app" className="hover:text-foreground">{t("nav.app")}</Link>
        </div>
      </footer>
    </main>
  );
}
