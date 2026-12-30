import "server-only";
import { db } from "@/lib/db";
import { sectionHref } from "@/lib/store-sections";
import type { LeadStep } from "./quotes-lead";
import { NO_LEAD, type HomeCtx, type Lead } from "./types";

/** Depois disso a loja já escolheu trabalhar sem hora marcada: o atalho Agenda continua lá */
const INVITE_FOR = 30 * 86_400_000;

/** Quem vive da agenda e ainda não ligou a hora marcada: um convite só, no lugar do bloco da agenda */
export async function loadHourStep({ store, now }: HomeCtx): Promise<Lead<LeadStep>> {
  if ((store.status !== "ACTIVE" && store.status !== "PENDING") || now.getTime() - store.createdAt.getTime() > INVITE_FOR) return NO_LEAD;
  // pedido esperando logo abaixo: conselho não passa na frente de trabalho
  if (await db.order.findFirst({ where: { storeId: store.id, channel: "APP", status: "NEW" }, select: { id: true } })) return NO_LEAD;
  return { data: { title: "Ligue a hora marcada", hint: "O cliente escolhe o dia e a hora.", href: sectionHref("servico") }, cells: {}, covers: [], advice: true };
}
