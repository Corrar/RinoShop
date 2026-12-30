import type { Prisma } from "@prisma/client";

/**
 * ClientPlan.orderId guarda o pedido de onde o acompanhamento nasceu. O que não vale mais por ele fica encerrado na ficha,
 * com uma marca no lugar do pedido, para a ficha perguntar das consultas que continuam marcadas (leftVisits, em plan.ts):
 *
 * - `saiu:pedido:ficha`: o pedido foi desligado desta ficha. Ligado de novo, é este que volta, igual. Com `:fim`, ela já o
 *   tinha encerrado antes.
 * - `resto:acompanhamento:...`: cópia do período de antes de uma troca de dia (o dia em que começava) ou de uma diminuição
 *   no número de consultas (`n`). O acompanhamento segue valendo; ela só segura as consultas que ficaram de fora.
 */
const LEFT = "saiu";
const REST = "resto";

export const leftMark = (orderId: string, clientId: string, wasEnded = false) => [LEFT, orderId, clientId, ...(wasEnded ? ["fim"] : [])].join(":");
/** Os que saíram de alguma ficha com este pedido */
export const leftBy = (orderId: string) => ({ startsWith: `${LEFT}:${orderId}:` });
/** `cut`: o dia em que o período de antes começava; "n" = menos consultas */
export const restMark = (planId: string, cut: string) => [REST, planId, cut].join(":");

/**
 * StoreVisit.kind da consulta marcada por um acompanhamento: diz qual foi. É por aqui, e só por aqui, que quem comprou vê
 * as consultas dele (pack-visits.ts). "PLAN" sem código: não deu para saber de qual pacote ela é.
 */
export const planKind = (planId: string) => `PLAN:${planId}`;
/** De qual pacote; null = não é de nenhum, ou não deu para saber */
export const planOfKind = (kind: string): string | null => (kind.startsWith("PLAN:") ? kind.slice(5) : null);
export const isPlanKind = (kind: string | null | undefined): boolean => kind === "PLAN" || Boolean(kind?.startsWith("PLAN:"));

/** Só os que são mesmo acompanhamentos da pessoa. O código do pedido nunca tem ":" */
export const REAL_PLAN = { OR: [{ orderId: null }, { NOT: { orderId: { contains: ":" } } }] } satisfies Prisma.ClientPlanWhereInput;

export type PlanMark = { kind: "left"; wasEnded: boolean } | { kind: "rest"; planId: string; cut: string };
export function readMark(orderId: string | null): PlanMark | null {
  const [kind, id, ...rest] = orderId?.split(":") ?? [];
  if (kind === LEFT && rest.length) return { kind: "left", wasEnded: rest[1] === "fim" };
  return kind === REST && rest.length ? { kind: "rest", planId: id, cut: rest[0] } : null;
}
