import "server-only";
import { cookies } from "next/headers";
import { getUser } from "./session";
import { makeT, type Locale } from "@/i18n";

export async function getLocale(): Promise<Locale> {
  const u = await getUser();
  if (u) return u.locale;
  const c = (await cookies()).get("locale")?.value;
  return c === "en" ? "en" : "pt-PT";
}
export async function getT() {
  const locale = await getLocale();
  return { t: makeT(locale), locale };
}
