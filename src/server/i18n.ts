import "server-only";
import { cookies, headers } from "next/headers";
import { getUser } from "./session";
import { makeT, type Locale } from "@/i18n";

export async function getLocale(): Promise<Locale> {
  const u = await getUser();
  if (u) return u.locale;
  const c = (await cookies()).get("locale")?.value;
  if (c) return c === "en" ? "en" : "pt-PT";
  // Primeira visita: respeita o idioma do browser (inglês se for a preferência principal; senão português).
  const al = ((await headers()).get("accept-language") ?? "").toLowerCase();
  return /^\s*en\b/.test(al) ? "en" : "pt-PT";
}
export async function getT() {
  const locale = await getLocale();
  return { t: makeT(locale), locale };
}
