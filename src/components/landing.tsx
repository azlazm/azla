"use client";

import Link from "next/link";
import {
  Bell, CalendarDays, Crown, Globe, Image as ImageIcon, LayoutList, Lock, MessageSquare, MonitorSmartphone, Presentation,
  ScreenShare, ShieldCheck, SunMoon, UserCheck, Video, type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { Carousel } from "./carousel";
import { InstallCard } from "./pwa/install";
import { buttonVariants } from "./ui/button";

const tones = {
  primary: "bg-primary-soft text-primary",
  teal: "bg-teal/10 text-teal",
  violet: "bg-violet/10 text-violet",
};
const reasons: [string, LucideIcon, keyof typeof tones][] = [
  ["browser", Globe, "primary"], ["media", Video, "teal"], ["screen", ScreenShare, "violet"], ["schedule", CalendarDays, "primary"],
  ["security", Lock, "teal"], ["waiting", UserCheck, "violet"], ["chat", MessageSquare, "primary"], ["background", ImageIcon, "teal"],
  ["webinar", Presentation, "violet"], ["devices", MonitorSmartphone, "primary"], ["theme", SunMoon, "teal"], ["languages", Globe, "violet"],
  ["notify", Bell, "primary"], ["manage", LayoutList, "teal"], ["premium", Crown, "violet"],
];
const steps = ["account", "create", "share"] as const;
const section = "mx-auto max-w-6xl scroll-mt-20 px-5 py-16";
const heading = "text-balance text-3xl font-bold tracking-tight";

/** A drawing of a meeting in AZLA's own colours. Decorative only. */
function HeroArt() {
  const tile = (x: number, y: number, tone: string) => (
    <g transform={`translate(${x} ${y})`}>
      <rect width="150" height="100" rx="14" className="fill-muted" />
      <circle cx="75" cy="40" r="18" fill={`var(${tone})`} />
      <path d="M45 88c3-20 17-27 30-27s27 7 30 27z" fill={`var(${tone})`} opacity="0.75" />
    </g>
  );
  return (
    <svg aria-hidden viewBox="0 0 340 280" className="mx-auto w-full max-w-md">
      <rect x="2" y="2" width="336" height="276" rx="24" className="fill-surface stroke-border" strokeWidth="2" />
      {tile(14, 14, "--primary")}{tile(176, 14, "--teal")}{tile(14, 124, "--violet")}{tile(176, 124, "--primary")}
      <rect x="92" y="236" width="156" height="30" rx="15" className="fill-muted" />
      <circle cx="120" cy="251" r="9" fill="var(--teal)" /><circle cx="152" cy="251" r="9" fill="var(--primary)" />
      <circle cx="184" cy="251" r="9" fill="var(--violet)" /><circle cx="220" cy="251" r="9" fill="var(--danger)" />
    </svg>
  );
}

export function Landing() {
  const { t } = useI18n();
  const text = (key: string) => t(key as Parameters<typeof t>[0]);
  return (
    <main>
      <div className="az-glow">
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-2 lg:py-28">
          <div className="text-center lg:text-start">
            <p className="inline-block rounded-full bg-primary-soft px-4 py-1 text-sm font-medium text-primary">{t("hero.eyebrow")}</p>
            <h1 className="mt-5 text-balance text-4xl font-bold tracking-tight sm:text-6xl">{t("hero.title")}</h1>
            <p className="mt-6 text-lg text-muted-foreground">{t("hero.body")}</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3 lg:justify-start">
              <Link href="/start" className={buttonVariants({ size: "lg" })}>{t("hero.start")}</Link>
              <Link href="/join" className={buttonVariants({ size: "lg", variant: "outline" })}>{t("hero.join")}</Link>
            </div>
          </div>
          <HeroArt />
        </section>
      </div>

      <section id="features" className={section}>
        <h2 className={heading}>{t("benefits.title")}</h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">{t("why.intro")}</p>
        <div className="mt-8">
          <Carousel label={t("benefits.title")} items={reasons.map(([key, Icon, tone]) => ({
            key,
            node: (
              <article className="h-full rounded-2xl border border-border bg-surface p-6">
                <span className={`grid size-11 place-items-center rounded-xl ${tones[tone]}`}><Icon className="size-5" aria-hidden /></span>
                <h3 className="mt-5 font-semibold">{text(`why.${key}.title`)}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{text(`why.${key}.body`)}</p>
              </article>
            ),
          }))} />
        </div>
      </section>

      <section id="how" className={section}>
        <h2 className={heading}>{t("how.title")}</h2>
        <ol className="mt-8 grid gap-4 md:grid-cols-3">
          {steps.map((key, i) => (
            <li key={key} className="rounded-2xl border border-border bg-surface p-6">
              <span className="az-gradient grid size-9 place-items-center rounded-full font-bold">{i + 1}</span>
              <h3 className="mt-4 font-semibold">{t(`how.${key}.title`)}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{t(`how.${key}.body`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={`${section} grid gap-4 md:grid-cols-2`}>
        <article className="rounded-2xl border border-border bg-surface p-7">
          <MonitorSmartphone className="size-6 text-primary" aria-hidden />
          <h2 className="mt-4 text-xl font-bold">{t("devices.title")}</h2>
          <p className="mt-2 text-muted-foreground">{t("devices.body")}</p>
        </article>
        <article className="rounded-2xl border border-border bg-surface p-7">
          <ShieldCheck className="size-6 text-teal" aria-hidden />
          <h2 className="mt-4 text-xl font-bold">{t("privacy.title")}</h2>
          <p className="mt-2 text-muted-foreground">{t("privacy.body")}</p>
        </article>
        <div className="md:col-span-2"><InstallCard /></div>
      </section>

      <section id="pricing" className="mx-auto max-w-4xl scroll-mt-20 px-5 py-16">
        <h2 className={heading}>{t("pricing.title")}</h2>
        <p className="mt-2 text-muted-foreground">{t("pricing.note")}</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {(["free", "pro"] as const).map((plan) => (
            <article key={plan} className={`rounded-2xl border bg-surface p-8 ${plan === "pro" ? "border-violet" : "border-border"}`}>
              <h3 className={`text-xl font-semibold ${plan === "pro" ? "text-violet" : ""}`}>{t(`pricing.${plan}`)}</h3>
              <p className="mt-3 text-muted-foreground">{t(`pricing.${plan}.body`)}</p>
              <Link href="/pricing" className="mt-6 inline-block font-semibold text-primary underline underline-offset-4">{t("pricing.see")}</Link>
            </article>
          ))}
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-16">
        <h2 className={heading}>{t("faq.title")}</h2>
        <div className="mt-6 divide-y divide-border border-y border-border">
          {(["ready", "size", "free"] as const).map((key) => (
            <details key={key} className="py-4">
              <summary className="cursor-pointer font-medium">{t(`faq.${key}.q`)}</summary>
              <p className="mt-2 text-muted-foreground">{t(`faq.${key}.a`)}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="px-5 py-12">
        <div className="az-gradient mx-auto max-w-4xl rounded-3xl px-6 py-12 text-center">
          <h2 className={heading}>{t("cta.title")}</h2>
          <p className="mt-3">{t("cta.body")}</p>
          <Link href="/register" className="mt-6 inline-flex h-12 items-center rounded-full bg-surface px-7 font-semibold text-foreground">{t("nav.register")}</Link>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-4 px-5 py-8 text-sm text-muted-foreground">
          <span>© 2026 AZLA. {t("footer.tagline")}</span>
          <nav className="flex flex-wrap gap-4">
            {([["/#features", "nav.features"], ["/#how", "how.title"], ["/pricing", "nav.pricing"], ["/#faq", "nav.faq"], ["/privacy", "footer.privacy"], ["/app", "nav.app"]] as const).map(([href, key]) => (
              <Link key={href} href={href} className="hover:text-foreground">{t(key)}</Link>
            ))}
          </nav>
        </div>
      </footer>
    </main>
  );
}
