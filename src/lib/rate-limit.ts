import "server-only";
import { headers } from "next/headers";
import { db } from "./db";

export type RateLimitResult = { ok: boolean; remaining: number; retryAfterSec: number };

/**
 * Conta uma tentativa para `key` numa janela fixa de `windowSec` segundos.
 * Atômico (um único INSERT … ON CONFLICT). Se o banco falhar, libera (fail-open):
 * melhor deixar um usuário legítimo passar do que derrubar o login.
 */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<RateLimitResult> {
  const now = new Date();
  const reset = new Date(now.getTime() + windowSec * 1000);
  try {
    const rows = await db.$queryRaw<{ count: number; resetAt: Date }[]>`
      INSERT INTO "RateLimit" ("key", "count", "resetAt") VALUES (${key}, 1, ${reset})
      ON CONFLICT ("key") DO UPDATE SET
        "count"   = CASE WHEN "RateLimit"."resetAt" < ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimit"."resetAt" < ${now} THEN ${reset} ELSE "RateLimit"."resetAt" END
      RETURNING "count", "resetAt"`;
    const row = rows[0];
    // faxina ocasional das janelas vencidas
    if (Math.random() < 0.01) void db.rateLimit.deleteMany({ where: { resetAt: { lt: now } } }).catch(() => {});
    const count = Number(row?.count ?? 1);
    const retryAfterSec = Math.max(1, Math.ceil(((row?.resetAt ?? reset).getTime() - now.getTime()) / 1000));
    return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfterSec };
  } catch (e) {
    console.error("[rate-limit]", e);
    return { ok: true, remaining: limit, retryAfterSec: 0 };
  }
}

/**
 * Limite em memória (por instância), para rotas de leitura chamadas a cada tecla, como a
 * busca: não grava no banco a cada pedido. Para login e cadastro use `rateLimit`.
 */
type Window = { count: number; resetAt: number };
const gm = globalThis as unknown as { __memLimits?: Map<string, Window> };
const memLimits = (gm.__memLimits ??= new Map());

export function memoryRateLimit(key: string, limit: number, windowSec: number): RateLimitResult {
  const now = Date.now();
  let w = memLimits.get(key);
  if (!w || w.resetAt <= now) {
    w = { count: 0, resetAt: now + windowSec * 1000 };
    memLimits.set(key, w);
  }
  w.count++;
  // faxina: não deixa o mapa crescer sem fim
  if (memLimits.size > 20_000) for (const [k, v] of memLimits) if (v.resetAt <= now) memLimits.delete(k);
  return { ok: w.count <= limit, remaining: Math.max(0, limit - w.count), retryAfterSec: Math.max(1, Math.ceil((w.resetAt - now) / 1000)) };
}

/** Zera o contador (ex.: login certo depois de errar a senha). */
export async function resetRateLimit(key: string) {
  await db.rateLimit.delete({ where: { key } }).catch(() => {});
}

/** IP do cliente (na Vercel, o primeiro de x-forwarded-for é definido pela borda). */
export async function clientIp(h?: Headers) {
  const hs = h ?? (await headers());
  const xff = hs.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (xff || hs.get("x-real-ip") || "local").slice(0, 64);
}

/** "em 5 minutos" / "em 40 segundos" */
export function waitText(sec: number) {
  if (sec >= 90) return `em ${Math.ceil(sec / 60)} minutos`;
  return `em ${sec} segundos`;
}
