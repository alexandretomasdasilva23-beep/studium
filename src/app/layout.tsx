import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "@fontsource-variable/inter";
import "@fontsource-variable/fraunces";
import "./globals.css";
import { getUser } from "@/server/session";
import { getLocale } from "@/server/i18n";
import { APP_NAME } from "@/components/Shell";
import { LangSwitch } from "@/components/client";
import { setLocaleAction } from "@/server/actions/auth";

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "Plataforma educativa digital para escolas e estudantes independentes.",
  robots: { index: false, follow: false }, // espaços autenticados nunca indexados; a landing sobrepõe isto
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, colorScheme: "light dark" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  const jar = await cookies();
  const theme = user?.theme ?? jar.get("theme")?.value ?? "system";
  const locale = await getLocale();
  return (
    <html lang={locale === "en" ? "en" : "pt-PT"} data-theme={["light", "dark", "system"].includes(theme) ? theme : "system"} suppressHydrationWarning>
      <body>{children}{!user && <LangSwitch current={locale} action={setLocaleAction} className="lang-switch lang-float" />}</body>
    </html>
  );
}
