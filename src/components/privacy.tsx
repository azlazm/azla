"use client";

import { useI18n } from "@/lib/i18n/provider";
import { privacy, PRIVACY_UPDATED } from "@/lib/legal";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/preferences";
import { Logo } from "@/components/site-header";

export function PrivacyPolicy({ email }: { email: string }) {
  const { locale } = useI18n();
  const language = locale === "id" ? "id" : "en";
  const text = privacy[language];
  return (
    <main className="mx-auto grid max-w-2xl gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3"><Logo /><div className="flex gap-2"><LanguageSwitcher /><ThemeSwitcher /></div></header>
      <article lang={language} dir="ltr" className="grid gap-6">
        <div className="grid gap-2">
          <h1 className="text-3xl font-bold tracking-tight">{text.title}</h1>
          <p className="text-sm text-muted-foreground">{text.updated}: <time dateTime={PRIVACY_UPDATED}>{PRIVACY_UPDATED}</time></p>
          <p>{text.intro}</p>
        </div>
        {text.sections.map((section) => (
          <section key={section.title} className="grid gap-2">
            <h2 className="text-xl font-semibold">{section.title}</h2>
            <ul className="grid list-disc gap-2 ps-5">{section.items.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>
        ))}
        {email && (
          <section className="grid gap-2">
            <h2 className="text-xl font-semibold">{text.contact}</h2>
            <p><a href={`mailto:${email}`} className="break-all underline underline-offset-4">{email}</a></p>
          </section>
        )}
      </article>
    </main>
  );
}
