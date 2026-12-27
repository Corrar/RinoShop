import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sourceMark, type PhotoSource } from "./files";

/**
 * Bilhete da leitura: diz, assinado, quais arquivos esta pessoa já pagou para ler. A conferência só roda com ele e uma
 * vez por bilhete, então ela não gasta outra leitura da loja e também não vira chamada de graça.
 */

const HOUR = 60 * 60 * 1000;
type Ticket = { u: string; at: number; /** número do bilhete: vale uma conferência */ n: string; /** marcas dos arquivos */ f: string[] };

const key = () => createHash("sha256").update(`photo-check:${process.env.AUTH_SECRET ?? ""}`).digest();
const sign = (body: string) => createHmac("sha256", key()).update(body).digest("base64url");

export function makeTicket(userId: string, sources: readonly PhotoSource[], now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ u: userId, at: now, n: randomBytes(12).toString("base64url"), f: sources.map(sourceMark) } satisfies Ticket)).toString("base64url");
  return `${body}.${sign(body)}`;
}

function readTicket(token: unknown, userId: string): Ticket | null {
  if (typeof token !== "string" || token.length > 2000) return null;
  const [body = "", sig = "", more] = token.split(".");
  const [want, got] = [Buffer.from(sign(body)), Buffer.from(sig)];
  if (more !== undefined || want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const t = JSON.parse(Buffer.from(body, "base64url").toString()) as Ticket;
  return t.u === userId && Date.now() - t.at < HOUR ? t : null;
}

/** Números dos bilhetes que podem pagar esta conferência, o mais novo antes; null = algum arquivo não foi lido por esta pessoa */
export function payingTickets(tokens: unknown, userId: string, sources: readonly PhotoSource[]): string[] | null {
  if (!Array.isArray(tokens) || !tokens.length || tokens.length > 10) return null;
  const good = tokens.flatMap((t) => readTicket(t, userId) ?? []);
  const marks = sources.map(sourceMark);
  if (!marks.every((m) => good.some((t) => t.f.includes(m)))) return null;
  return [...new Set(good.filter((t) => t.f.some((m) => marks.includes(m))).sort((a, b) => b.at - a.at).map((t) => t.n))];
}
