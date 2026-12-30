import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { AccountWatcher } from "@/components/account/watcher";
import { MaintenanceBadge } from "@/components/maintenance-badge";
import { Pwa } from "@/components/pwa/register";
import { I18nProvider } from "@/lib/i18n/provider";
import { DESCRIPTION, NAME, SITE, TITLE } from "@/lib/seo";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: TITLE, template: "%s — AZLA" },
  description: DESCRIPTION,
  applicationName: NAME,
  appleWebApp: { capable: true, title: "AZLA", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" }],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={geist.variable} suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <I18nProvider><MaintenanceBadge />{children}<AccountWatcher /><Pwa /></I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
