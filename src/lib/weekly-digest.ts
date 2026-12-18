import { dayStart, localDayKey } from "./dates";
import { number } from "./format";
import type { PushPayload } from "./push";
import type { ChecklistItem } from "./store-readiness";

/**
 * Lembrete semanal do lojista (push de segunda de manhã): os números da semana e um próximo
 * passo concreto. Funções puras; o envio fica em queries/weekly-digest.ts.
 */
export type WeekStats = { views: number; contacts: number; orders: number };

const DAY = 86_400_000;

/**
 * Os 7 dias locais completos antes do envio: [segunda anterior 00:00, hoje 00:00).
 * `until` também marca a semana: loja com lembrete a partir de `until` já recebeu nesta rodada.
 */
export function digestWeek(now = new Date()) {
  const until = dayStart(localDayKey(now));
  return { since: new Date(until.getTime() - 7 * DAY), until };
}

const count = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;

/** "48 visitas, 6 contatos e 3 pedidos." */
export function digestNumbers(s: WeekStats): string {
  if (!s.views && !s.contacts && !s.orders) return "Nenhuma visita na semana passada.";
  return `${count(s.views, "visita", "visitas")}, ${count(s.contacts, "contato", "contatos")} e ${count(s.orders, "pedido", "pedidos")}.`;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** O que fazer agora: o checklist vem primeiro; completo, a dica depende da semana */
export function nextStep(items: readonly ChecklistItem[], s: WeekStats, loyaltyEnabled: boolean) {
  const missing = items.find((i) => !i.done);
  if (missing) return { text: lower(missing.label), href: missing.href };
  if (s.orders > 0)
    return loyaltyEnabled
      ? { text: "veja o que os clientes acharam", href: "/painel/avaliacoes" }
      : { text: "ative o cartão fidelidade para o cliente voltar", href: "/painel/fidelidade" };
  if (s.views > 0) return { text: "divulgue seu cupom no status do WhatsApp", href: "/painel/divulgar" };
  return { text: "poste o link da loja no status do WhatsApp", href: "/painel/divulgar" };
}

export function weeklyDigestPush(o: {
  storeId: string;
  storeName: string;
  stats: WeekStats;
  items: readonly ChecklistItem[];
  loyaltyEnabled: boolean;
}): PushPayload {
  const step = nextStep(o.items, o.stats, o.loyaltyEnabled);
  return {
    // sem artigo antes do nome: "na Mercado São José" soaria errado
    title: `Sua semana · ${o.storeName}`,
    body: `${digestNumbers(o.stats)} Próximo passo: ${step.text}.`,
    url: step.href,
    // tag própria por loja: não esconde o aviso de pedido novo
    tag: `vitraa-semana-${o.storeId}`,
    quiet: true,
    calm: true,
  };
}
