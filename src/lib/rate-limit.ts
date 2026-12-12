import "server-only";
import { headers } from "next/headers";
import { db } from "./db";

export type RateLimitResult = { ok: boolean; remaining: number; retryAfterSec: number };

/**
 * Conta uma tentativa para `key` numa janela fixa de `windowSec` segundos.
 * Atômico (um único INSERT … ON CONFLICT). Se o banco falhar, não libera tudo:
 * passa a contar na memória da instância, com o mesmo limite (o login segue
 * protegido contra força bruta mesmo com o banco fora do ar).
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
    console.error("[rate-limit] banco indisponível, contando na memória", e);
    return memoryRateLimit(`db:${key}`, limit, windowSec);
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

/**
 * IP do cliente para limites de frequência. Usa só cabeçalhos que a borda escreve
 * (o navegador não consegue forjar):
 * - Vercel: `x-vercel-forwarded-for` / `x-real-ip` (a Vercel sobrescreve o que vier do cliente);
 * - Cloudflare (Render fica atrás dela): `cf-connecting-ip` / `true-client-ip`.
 * O primeiro item de `x-forwarded-for` pode ser forjado pelo cliente: só vale fora de
 * produção (testes e máquina local).
 */
const IP_HEADERS = ["x-vercel-forwarded-for", "cf-connecting-ip", "true-client-ip", "x-real-ip", "x-forwarded-for"];
let reportedHeaders = false;

export function ipFromHeaders(hs: Headers, trustForwardedFor = process.env.NODE_ENV !== "production") {
  if (!reportedHeaders && process.env.NODE_ENV === "production") {
    // uma vez por processo: quais cabeçalhos de IP a plataforma entrega (só os nomes, sem o IP)
    reportedHeaders = true;
    const seen = IP_HEADERS.filter((k) => hs.has(k)).map((k) => (k === "x-forwarded-for" ? `${k}(${hs.get(k)!.split(",").length})` : k));
    console.log(JSON.stringify({ event: "ip_headers", headers: seen }));
  }
  const first = (v: string | null) => v?.split(",")[0]?.trim() || "";
  const ip =
    first(hs.get("x-vercel-forwarded-for")) ||
    first(hs.get("cf-connecting-ip")) ||
    first(hs.get("true-client-ip")) ||
    first(hs.get("x-real-ip")) ||
    (trustForwardedFor ? first(hs.get("x-forwarded-for")) : "") ||
    // sem nenhum cabeçalho confiável: o último salto do x-forwarded-for é o do proxy da plataforma
    hs.get("x-forwarded-for")?.split(",").pop()?.trim() ||
    "local";
  return ip.slice(0, 64);
}

export async function clientIp(h?: Headers) {
  return ipFromHeaders(h ?? (await headers()));
}

/** "em 5 minutos" / "em 40 segundos" */
export function waitText(sec: number) {
  if (sec >= 90) return `em ${Math.ceil(sec / 60)} minutos`;
  return `em ${sec} segundos`;
}
