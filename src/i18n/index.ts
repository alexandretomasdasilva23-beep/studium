import { pt, type MessageKey } from "./pt";
import { en } from "./en";

export type Locale = "pt-PT" | "en";
export const LOCALES: Locale[] = ["pt-PT", "en"];
const dict: Record<Locale, Record<MessageKey, string>> = { "pt-PT": pt, en };
export type { MessageKey };

export type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string;
/** Interpolação por chave completa: frases inteiras por chave, nunca concatenação de fragmentos. */
export function makeT(locale: Locale): TFn {
  const d = dict[locale] ?? pt;
  return (key, vars) => {
    let s: string = d[key] ?? pt[key] ?? key;
    if (vars) s = s.replace(/\{\{(\w+)\}\}|\{(\w+)\}/g, (m, a: string | undefined, b: string | undefined) => { const k = (a ?? b)!; return k in vars ? String(vars[k]) : m; });
    return s;
  };
}
export function dir(_l: Locale): "ltr" | "rtl" { return "ltr"; } // preparado para RTL
export const intlLocale = (l: Locale) => (l === "pt-PT" ? "pt-PT" : "en-GB");
