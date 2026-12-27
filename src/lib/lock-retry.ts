/** O banco derrubou a transação por trava (deadlock) ou conflito de serialização: dá para tentar de novo */
export function isLockConflict(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { code?: unknown; meta?: { code?: unknown }; message?: unknown };
  if (err.code === "P2034") return true;
  if (err.meta?.code === "40P01" || err.meta?.code === "40001") return true;
  return typeof err.message === "string" && /\b(40P01|40001)\b|deadlock detected/.test(err.message);
}

/** Uma segunda tentativa quando o banco derruba por trava (a transação inteira foi desfeita) */
export async function retryLockConflict<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (!isLockConflict(e)) throw e;
    await new Promise((r) => setTimeout(r, 50 + Math.random() * 100));
    return run();
  }
}

/** A transação esperou demais (a loja está travada por uma importação, por exemplo) e nada foi gravado */
export const isTooBusy = (e: unknown): boolean => Boolean(e) && typeof e === "object" && (e as { code?: unknown }).code === "P2028";
