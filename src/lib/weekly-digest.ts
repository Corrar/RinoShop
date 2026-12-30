import { dayStart, localDayKey } from "./dates";
import type { EmailContent } from "./email-template";
import { number } from "./format";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import type { PushPayload } from "./push";
import type { ChecklistItem } from "./store-readiness";

/**
 * Lembrete semanal do lojista (segunda de manhã): os números da semana e um próximo passo
 * concreto. Vai por push ou, para o dono sem aparelho com avisos, por e-mail. Funções puras; o envio fica em queries/weekly-digest.ts.
 */
export type WeekStats = { views: number; contacts: number; orders: number };

const DAY = 86_400_000;

/**
 * Os 7 dias completos no relógio da loja antes do envio: [segunda anterior 00:00, hoje 00:00).
 * `until` também marca a semana: loja com lembrete a partir de `until` já recebeu nesta rodada.
 */
export function digestWeek(now = new Date(), tz: StoreZone = DEFAULT_ZONE) {
  const until = dayStart(localDayKey(now, tz), tz);
  return { since: new Date(until.getTime() - 7 * DAY), until };
}

const count = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;

/** "48 visitas, 6 contatos e 3 pedidos." Garagem negocia por conversa: "0 pedidos" não diz nada. */
export function digestNumbers(s: WeekStats, garage = false): string {
  if (!s.views && !s.contacts && !s.orders) return "Nenhuma visita na semana passada.";
  if (garage && !s.orders) return `${count(s.views, "visita", "visitas")} e ${count(s.contacts, "contato", "contatos")}.`;
  return `${count(s.views, "visita", "visitas")}, ${count(s.contacts, "contato", "contatos")} e ${count(s.orders, "pedido", "pedidos")}.`;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** O que fazer agora: o checklist vem primeiro; completo, a dica depende da semana. `noPromo`: profissão que não anuncia desconto (TradeKit.quiet) */
export function nextStep(items: readonly ChecklistItem[], s: WeekStats, loyaltyEnabled: boolean, garage = false, noPromo = false) {
  const missing = items.find((i) => !i.done);
  if (missing) return { text: lower(missing.label), href: missing.href };
  // garagem não tem o passo do cupom no checklist: não dá para mandar divulgar um
  if (garage && !s.orders) return { text: "poste um veículo no status do WhatsApp", href: "/painel/veiculos" };
  if (s.orders > 0)
    return loyaltyEnabled || noPromo
      ? { text: "veja o que os clientes acharam", href: "/painel/avaliacoes" }
      : { text: "ative o cartão fidelidade para o cliente voltar", href: "/painel/fidelidade" };
  if (s.views > 0 && !noPromo) return { text: "divulgue seu cupom no status do WhatsApp", href: "/painel/divulgar" };
  return { text: "poste o link da loja no status do WhatsApp", href: "/painel/divulgar" };
}

export function weeklyDigestPush(o: {
  storeId: string;
  storeName: string;
  stats: WeekStats;
  items: readonly ChecklistItem[];
  loyaltyEnabled: boolean;
  /** vende veículos (Store.sellsVehicles) */
  garage?: boolean;
  noPromo?: boolean;
}): PushPayload {
  const step = nextStep(o.items, o.stats, o.loyaltyEnabled, o.garage, o.noPromo);
  return {
    // sem artigo antes do nome: "na Mercado São José" soaria errado
    title: `Sua semana · ${o.storeName}`,
    body: `${digestNumbers(o.stats, o.garage)} Próximo passo: ${step.text}.`,
    url: step.href,
    // tag própria por loja: não esconde o aviso de pedido novo
    tag: `vitraa-semana-${o.storeId}`,
    quiet: true,
    calm: true,
  };
}

/** O mesmo lembrete por e-mail: até 3 passos que faltam e o link para não receber mais */
export function weeklyDigestEmail(o: {
  storeName: string;
  stats: WeekStats;
  items: readonly ChecklistItem[];
  loyaltyEnabled: boolean;
  /** vende veículos (Store.sellsVehicles) */
  garage?: boolean;
  noPromo?: boolean;
  /** endereço do site: link de e-mail precisa ser absoluto */
  base: string;
  /** página "não quero mais receber" desta loja */
  stopUrl: string;
}): { subject: string; content: EmailContent } {
  const missing = o.items.filter((i) => !i.done).slice(0, 3);
  const step = nextStep(o.items, o.stats, o.loyaltyEnabled, o.garage, o.noPromo);
  const numbers = digestNumbers(o.stats, o.garage);
  const week = /^\d/.test(numbers) ? `Na semana passada: ${numbers}` : numbers;
  return {
    subject: `Sua semana · ${o.storeName}`,
    content: {
      eyebrow: o.storeName,
      title: "Sua semana no Vitraa",
      intro: missing.length ? week : `${week} Próximo passo: ${step.text}.`,
      ...(missing.length
        ? { list: { title: missing.length === 1 ? "Falta só um passo:" : "Próximos passos:", items: missing.map((i) => ({ text: i.label, url: `${o.base}${i.href}` })) } }
        : {}),
      button: missing[0]?.label ?? "Abrir no painel",
      url: `${o.base}${step.href}`,
      outro: o.garage
        ? "Este resumo chega uma vez por semana."
        : "Dica: ligue os avisos no início do painel para saber de cada pedido novo na hora. O resumo da semana passa a chegar por lá.",
      footerLink: { text: "Não quero mais receber este e-mail", url: o.stopUrl },
    },
  };
}
