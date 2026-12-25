import "server-only";
import { db } from "./db";
import { rateLimit } from "./rate-limit";
import { visitorHash } from "./search";
import { storeRequestTerm } from "./store-request";

export type StoreRequestResult = { ok: true } | { ok: false; message: string };

const HOUR = 60 * 60;
const FAILED = "Não deu para anotar agora. Tente de novo em instantes.";

/**
 * Grava o pedido de loja: um por pessoa, termo e cidade (repetir renova a data e o texto, sem duplicar).
 * A cidade escrita no texto ("chaveiro em Piacatu") vale mais que `appCity`, a escolhida no app.
 * A pessoa é o mesmo código de SearchLog, para o admin não contar duas vezes quem buscou e pediu.
 * Nunca lança erro.
 */
export async function saveStoreRequest(input: unknown, appCity: string, ip: string | null): Promise<StoreRequestResult> {
  const t = storeRequestTerm(input);
  if (!t) return { ok: false, message: "Não entendemos esse pedido. Escreva o tipo de loja, como “sushi” ou “chaveiro”." };
  const { term, label } = t;
  const citySlug = t.citySlug ?? appCity;
  try {
    const visitor = ip ? visitorHash(ip) : null;
    // "local" = a plataforma não disse o IP: várias pessoas dividem a mesma conta, então o limite é maior
    const known = Boolean(ip) && ip !== "local";
    const limit = await rateLimit(`store-request:${visitor ?? "anon"}`, known ? 10 : 60, HOUR);
    if (!limit.ok) return { ok: false, message: "Você já fez vários pedidos agora há pouco. Tente de novo mais tarde." };
    if (!visitor) {
      // a chave única não pega linhas sem código (no banco, nulo é sempre diferente de nulo): no máximo uma por dia
      const same = await db.storeRequest.findFirst({
        where: { term, citySlug, visitor: null, createdAt: { gte: new Date(Date.now() - 24 * HOUR * 1000) } },
        select: { id: true },
      });
      if (!same) await db.storeRequest.create({ data: { term, label, citySlug } });
      return { ok: true };
    }
    // o admin conta por período: a data é a do último pedido (ON CONFLICT DO UPDATE: dois toques juntos não dão erro)
    await db.storeRequest.upsert({
      where: { term_citySlug_visitor: { term, citySlug, visitor } },
      create: { term, label, citySlug, visitor },
      update: { label, createdAt: new Date() },
    });
    return { ok: true };
  } catch (e) {
    console.error("saveStoreRequest", e);
    return { ok: false, message: FAILED };
  }
}
