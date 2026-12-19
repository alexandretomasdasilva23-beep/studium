import { cache } from "react";

/**
 * Memoização POR PEDIDO (React `cache`): evita repetir a mesma leitura várias vezes ao renderizar uma página
 * (layout + página + componentes). Fora de um pedido de servidor (testes, scripts) não memoiza.
 * A chave inclui o handle da BD: uma transação usa outro handle e nunca partilha resultados com a ligação normal.
 * Qualquer serviço que altere dados lidos por estas funções deve chamar `forgetRequestCache()` depois de escrever.
 */
const store = cache(() => ({ byDb: new WeakMap<object, Map<string, Promise<unknown>>>() }));
let epoch = 0;
export function memo<T>(db: object, key: string, fn: () => Promise<T>): Promise<T> {
  const s = store(); let m = s.byDb.get(db); if (!m) { m = new Map(); s.byDb.set(db, m); }
  const k = `${epoch}:${key}`;
  let p = m.get(k) as Promise<T> | undefined;
  if (!p) { p = fn(); m.set(k, p); p.catch(() => m!.delete(k)); }
  return p;
}
/** Invalida as leituras memoizadas (chamar após escrever em memberships/subjects). */
export function forgetRequestCache() { epoch++; }
