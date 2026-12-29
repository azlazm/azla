/** Every language the app offers. Add one here, add its dictionary, and allow it in the database check. */
export const locales = [
  { code: "en", label: "English" },
  { code: "id", label: "Indonesia" },
  { code: "es", label: "Español" },
  { code: "ar", label: "العربية" },
  { code: "zh", label: "简体中文" },
  { code: "pt", label: "Português" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "ja", label: "日本語" },
] as const;
export type Locale = (typeof locales)[number]["code"];
export const isLocale = (value: unknown): value is Locale => locales.some((l) => l.code === value);
export const direction = (locale: Locale) => (locale === "ar" ? "rtl" : "ltr");
