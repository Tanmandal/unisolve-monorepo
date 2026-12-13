import type { Metadata } from "next";
import SakugaScripts from "@/components/SakugaScripts";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import { DEFAULT_THEME, THEME_INIT_SCRIPT } from "@/lib/themes";
import "./globals.css";
// Compiled from styles/theme.styl by `npm run styles` (runs automatically before dev/build).
// Imported after globals.css so the theme tokens override the defaults.
import "../styles/generated/theme.css";

export const metadata: Metadata = {
  title: "Developer Profile Aggregator",
  description: "A self-hosted developer profile and coding statistics dashboard.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-theme / data-mode are rewritten by THEME_INIT_SCRIPT before paint (hence suppressHydrationWarning).
    <html lang="en" data-theme={DEFAULT_THEME} data-mode="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ThemeSwitcher />
        {children}
        <SakugaScripts />
      </body>
    </html>
  );
}
