/** Frases do admin que dependem de números, datas e situações (funções puras: o texto certo é testado sem abrir a tela). */
import type { StoreStatus } from "@prisma/client";
import { STORE_STATUS_LABEL } from "@/lib/constants";
import { date, money, number } from "@/lib/format";
import { publicStoreHref } from "@/lib/store-live";

/** "1 loja", "12 lojas" */
export const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;

/** O estorno conta no dia em que o pagamento foi feito (ver finance.ts), então a frase diz isso em vez de "nenhum estorno neste mês". */
export const refundLine = (s: { refunded: number; refundedCount: number }, when: string) =>
  s.refundedCount > 0
    ? `Dos pagamentos feitos ${when}, ${plural(s.refundedCount, "foi estornado", "foram estornados")}: ${money(s.refunded)}.`
    : `Nenhum pagamento feito ${when} foi estornado.`;

/** Completa "o resumo …" (já com a preposição: "deste mês", nunca "de este mês") */
export function periodName(key: string) {
  if (key === "mes") return "deste mês";
  if (key === "30d") return "dos últimos 30 dias";
  if (key === "90d") return "dos últimos 90 dias";
  if (key === "12m") return "dos últimos 12 meses";
  return "de tudo até aqui";
}

/** Datas escolhidas à mão (AAAA-MM-DD), com uma das pontas em branco ou não */
export function dateSpan(from?: string, to?: string) {
  const day = (d: string) => date(new Date(`${d}T12:00`));
  return `${from ? `de ${day(from)}` : "do início"} até ${to ? day(to) : "hoje"}`;
}

/** Quantas coisas esperam o admin: cada loja e cada destaque é uma; pagamentos e denúncias contam como um assunto cada */
export const waitingCount = (w: { stores: number; promos: number; receivables: number; reports: number }) =>
  w.stores + w.promos + (w.receivables > 0 ? 1 : 0) + (w.reports > 0 ? 1 : 0);

/** Situação da loja em português, com a excluída (que não está entre as que o admin escolhe) */
export const SHOP_STATUS: Record<StoreStatus, string> = { ...STORE_STATUS_LABEL, DELETED: "Excluída" };

type ShopInApp = { status: string; owner: { active: boolean }; category: { active: boolean } };

/** Por que o cliente não encontra a loja, ou null quando ela está no app. Dono desativado e categoria oculta também tiram a loja do ar (ver visibleStoreWhere) */
export function offAppReason(s: ShopInApp): string | null {
  if (s.status !== "ACTIVE") return `loja ${(SHOP_STATUS[s.status as StoreStatus] ?? s.status).toLocaleLowerCase("pt-BR")}`;
  if (!s.owner.active) return "conta do dono desativada";
  return s.category.active ? null : "categoria oculta";
}

/** Endereço da loja no app, ou null quando ele daria 404 até para o admin */
export const storeAppHref = (s: ShopInApp & { slug: string }) => (offAppReason(s) ? null : publicStoreHref(s));

/** Pergunta antes de tirar um destaque: o agendado não rodou, então estorna; o que está no ar já usou parte dos dias. `paid` = valor pago, se houve */
export function endAdQuestion(state: "LIVE" | "SCHEDULED", paid?: number) {
  if (state === "LIVE") return paid ? "Tirar do ar agora, sem estorno?" : "Tirar do ar agora?";
  return paid ? `Cancelar e estornar ${money(paid)}?` : "Cancelar agendamento?";
}

/** O que foi decidido na denúncia e, se o admin voltou atrás depois, isso também */
export function resolutionLabel(r: { resolution: string | null; review: { hiddenAt: Date | null } | null; store: { status: string } }) {
  if (r.resolution === "HIDE_REVIEW") return r.review && !r.review.hiddenAt ? "Ocultada e devolvida" : "Avaliação oculta";
  if (r.resolution === "SUSPEND_STORE") return r.store.status === "ACTIVE" ? "Suspensa e reativada" : "Loja suspensa";
  return r.resolution === "NONE" ? "Sem ação" : "Resolvida";
}

/** Como entra quem já tem conta. Ela pode ter nascido no Google ou na Apple: "a senha de sempre" pode não existir. */
export const USUAL_LOGIN = "do jeito de sempre (Google, Apple ou e-mail e senha)";
