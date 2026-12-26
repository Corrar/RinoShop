import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { db } from "./db";

export type RateLimitResult = { ok: boolean; remaining: number; retryAfterSec: number };

/**
 * Conta uma tentativa (ou `weight` unidades, ex.: 5 fotos num pedido) para `key` numa janela
 * fixa de `windowSec` segundos.
 * Atômico (um único INSERT … ON CONFLICT). Se o banco falhar, não libera tudo:
 * passa a contar na memória da instância, com o mesmo limite (o login segue
 * protegido contra força bruta mesmo com o banco fora do ar).
 */
/**
 * Chave como fica gravada no banco: um código (HMAC com o AUTH_SECRET) no lugar do texto, para a
 * tabela não guardar IP puro nem e-mail. Sem o segredo, não dá para voltar do código ao IP.
 */
export function rateLimitStoreKey(key: string) {
  return createHmac("sha256", process.env.AUTH_SECRET || "vitraa-rate-limit").update(key).digest("base64url");
}

export async function rateLimit(rawKey: string, limit: number, windowSec: number, weight = 1): Promise<RateLimitResult> {
  const key = rateLimitStoreKey(rawKey);
  const now = new Date();
  const w = Math.max(1, Math.floor(weight));
  const reset = new Date(now.getTime() + windowSec * 1000);
  try {
    const rows = await db.$queryRaw<{ count: number; resetAt: Date }[]>`
      INSERT INTO "RateLimit" ("key", "count", "resetAt") VALUES (${key}, ${w}, ${reset})
      ON CONFLICT ("key") DO UPDATE SET
        "count"   = CASE WHEN "RateLimit"."resetAt" < ${now} THEN ${w} ELSE "RateLimit"."count" + ${w} END,
        "resetAt" = CASE WHEN "RateLimit"."resetAt" < ${now} THEN ${reset} ELSE "RateLimit"."resetAt" END
      RETURNING "count", "resetAt"`;
    const row = rows[0];
    // janelas vencidas saem na faxina diária (lib/retention.ts)
    const count = Number(row?.count ?? 1);
    const retryAfterSec = Math.max(1, Math.ceil(((row?.resetAt ?? reset).getTime() - now.getTime()) / 1000));
    return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfterSec };
  } catch (e) {
    console.error("[rate-limit] banco indisponível, contando na memória", e);
    return memoryRateLimit(`db:${rawKey}`, limit, windowSec, w);
  }
}

/**
 * Limite em memória (por instância), para rotas de leitura chamadas a cada tecla, como a
 * busca: não grava no banco a cada pedido. Para login e cadastro use `rateLimit`.
 */
type Window = { count: number; resetAt: number };
const gm = globalThis as unknown as { __memLimits?: Map<string, Window> };
const memLimits = (gm.__memLimits ??= new Map());

export function memoryRateLimit(key: string, limit: number, windowSec: number, weight = 1): RateLimitResult {
  const now = Date.now();
  let w = memLimits.get(key);
  if (!w || w.resetAt <= now) {
    w = { count: 0, resetAt: now + windowSec * 1000 };
    memLimits.set(key, w);
  }
  w.count += Math.max(1, Math.floor(weight));
  // faxina: não deixa o mapa crescer sem fim
  if (memLimits.size > 20_000) for (const [k, v] of memLimits) if (v.resetAt <= now) memLimits.delete(k);
  return { ok: w.count <= limit, remaining: Math.max(0, limit - w.count), retryAfterSec: Math.max(1, Math.ceil((w.resetAt - now) / 1000)) };
}

/** Devolve o que `rateLimit` contou agora há pouco (ex.: pedido que a loja recusou não gasta a vez de ninguém). */
export async function giveBackRateLimit(rawKey: string, weight = 1) {
  const w = Math.max(1, Math.floor(weight));
  // com o banco fora do ar a conta foi para a memória
  const mem = memLimits.get(`db:${rawKey}`);
  if (mem) mem.count = Math.max(0, mem.count - w);
  await db.$executeRaw`
    UPDATE "RateLimit" SET "count" = GREATEST("count" - ${w}, 0)
    WHERE "key" = ${rateLimitStoreKey(rawKey)} AND "resetAt" >= ${new Date()}`.catch((e) => console.error("[rate-limit] não devolveu", e));
}

/** Zera o contador (ex.: login certo depois de errar a senha). */
export async function resetRateLimit(key: string) {
  await db.rateLimit.delete({ where: { key: rateLimitStoreKey(key) } }).catch(() => {});
}

/**
 * IP do cliente para limites de frequência. Usa só o cabeçalho que a borda da plataforma
 * escreve (o navegador não consegue forjar):
 * - Vercel: `x-vercel-forwarded-for` / `x-real-ip` (a Vercel sobrescreve o que vier do cliente);
 * - Cloudflare (Render fica atrás dela): `cf-connecting-ip` / `true-client-ip`.
 * O cabeçalho de uma plataforma é texto livre na outra (na Render, um `x-vercel-forwarded-for`
 * inventado a cada pedido furaria todos os limites), então só vale o da plataforma em que
 * rodamos. O primeiro item de `x-forwarded-for` pode ser forjado: só vale fora de produção.
 */
const VERCEL_HEADERS = ["x-vercel-forwarded-for", "x-real-ip"];
const EDGE_HEADERS = ["cf-connecting-ip", "true-client-ip"];
const IP_HEADERS = [...VERCEL_HEADERS, ...EDGE_HEADERS, "x-forwarded-for"];
let reportedHeaders = false;

export function ipFromHeaders(
  hs: Headers,
  trustForwardedFor = process.env.NODE_ENV !== "production",
  onVercel = Boolean(process.env.VERCEL),
) {
  if (!reportedHeaders && process.env.NODE_ENV === "production") {
    // uma vez por processo: quais cabeçalhos de IP a plataforma entrega (só os nomes, sem o IP)
    reportedHeaders = true;
    const seen = IP_HEADERS.filter((k) => hs.has(k)).map((k) => (k === "x-forwarded-for" ? `${k}(${hs.get(k)!.split(",").length})` : k));
    console.log(JSON.stringify({ event: "ip_headers", headers: seen }));
  }
  const first = (v: string | null) => v?.split(",")[0]?.trim() || "";
  const trusted = onVercel ? VERCEL_HEADERS : EDGE_HEADERS;
  const ip =
    trusted.map((k) => first(hs.get(k))).find(Boolean) ||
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
