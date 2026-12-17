import "server-only";
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getT } from "../i18n";
import { ForbiddenError, NotFoundError, RateLimitError, ValidationError } from "../errors";
import type { MessageKey } from "@/i18n";
import type { FormState } from "@/components/client";

export const fd = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v : ""; };
export const fdOpt = (f: FormData, k: string) => { const v = fd(f, k).trim(); return v === "" ? null : v; };

/** Executa uma ação, traduz erros de domínio e nunca vaza detalhes internos. */
export async function run(fn: () => Promise<FormState | void>): Promise<FormState> {
  const { t } = await getT();
  try {
    const r = await fn();
    revalidatePath("/", "layout");
    return r ?? null;
  } catch (e) {
    unstable_rethrow(e); // deixa passar redirect()/notFound()
    if (e instanceof ValidationError) {
      const code = e.code;
      const direct = `auth.${code}` as MessageKey;
      const err = `err.${code}` as MessageKey;
      const msg = t(direct) !== direct ? t(direct) : t(err) !== err ? t(err) : t("err.invalid_input");
      return { error: msg };
    }
    if (e instanceof RateLimitError) return { error: t("auth.rate_limited") };
    if (e instanceof ForbiddenError || e instanceof NotFoundError) return { error: t("err.forbidden") };
    console.error("[action]", e instanceof Error ? e.message : "erro desconhecido"); // sem conteúdo do utilizador
    return { error: t("err.generic") };
  }
}
