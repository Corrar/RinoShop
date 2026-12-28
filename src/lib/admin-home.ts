import { date, elapsedText, money, number } from "./format";
import { whatsappLink } from "./utils";

/**
 * Início do admin (/admin): o contrato entre as consultas (src/lib/queries/admin-home.ts) e a tela,
 * com os textos e as contas que não precisam de banco. Desenho em
 * docs/superpowers/specs/2026-12-28-admin-caixa-design.md.
 * O cartão de movimento roda no aparelho e importa daqui: nada de "server-only" nem Prisma neste arquivo.
 */

// ---------------------------------------------------------------------------
// Dados
// ---------------------------------------------------------------------------

/** Com qual período o cartão Movimento abre (/admin?periodo=30d) */
export type HomePeriod = "7d" | "30d";

export type MoveKey = "visits" | "contacts" | "orders";
export type MoveRange = 7 | 30;
export type MoveCounts = Record<MoveKey, number>;
/** `day`: "AAAA-MM-DD" no fuso de Rinópolis */
export type MoveDay = { day: string } & MoveCounts;

export type Movement = {
  /** sempre 30 dias seguidos, com os zerados; o último é hoje */
  days: MoveDay[];
  /**
   * Total dos 7 ou 30 dias antes, parando na mesma hora de agora (hoje ainda não acabou).
   * null = a medição não cobre esse período inteiro, então não dá para comparar.
   */
  previous: Record<MoveRange, MoveCounts | null>;
};

/** Loja com pedido ou orçamento esperando resposta (regra em `isOverdue`) */
export type SilentStore = {
  id: string;
  name: string;
  /** WhatsApp da LOJA; nada do cliente entra aqui */
  whatsapp: string | null;
  orders: number;
  quotes: number;
  /** espera do mais antigo */
  minutes: number;
};

export type AdminTodo = {
  /** quem espera há mais tempo vem primeiro */
  silent: SilentStore[];
  /** o lojista tocou "Já paguei" e falta conferir (centavos) */
  claims: { count: number; amount: number };
  /** `names`: até 2, o mais antigo primeiro; `minutes`: espera do mais antigo */
  approvals: { count: number; names: string[]; firstId: string | null; minutes: number };
  /** `names`: até 2 lojas que mandaram destaque */
  promos: { count: number; names: string[] };
  couriers: number;
  reports: number;
  photos: number;
  /** lojas no ar sem nada cadastrado; `names`: até 2, a mais nova primeiro */
  empty: { count: number; names: string[] };
  /** mesma conta da aba "Só paradas" da Ativação */
  stalled: { count: number; days: number };
  /** o que mais procuram e não acham, em 30 dias; null = nada com 2 pessoas ou mais */
  wanted: { label: string; people: number; city: string | null } | null;
};

export type TopStore = { id: string; name: string; logoUrl: string | null; brandColor: string; visits: number; orders: number };

export type AdminHome = {
  period: HomePeriod;
  todo: AdminTodo;
  movement: Movement;
  stores: {
    live: number;
    /** no ar e criadas nos últimos 7 dias */
    fresh: number;
    /** até 3, por visitas nos últimos 7 dias; só com visita */
    top: TopStore[];
  };
  /** mês atual, em centavos. Mesma conta do Financeiro: `out` = taxas + despesas */
  money: {
    /** "dezembro" */
    month: string;
    in: number;
    out: number;
    receivable: number;
  };
};

// ---------------------------------------------------------------------------
// Miúdos
// ---------------------------------------------------------------------------

const many = (n: number, one: string, more: string) => `${number(n)} ${n === 1 ? one : more}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Valor da URL; qualquer outro (até os períodos antigos do Caixa) abre em 7 dias */
export const homePeriod = (v: unknown): HomePeriod => (v === "30d" ? "30d" : "7d");
export const periodRange = (p: HomePeriod): MoveRange => (p === "30d" ? 30 : 7);

export function greeting(now: Date): "Bom dia" | "Boa tarde" | "Boa noite" {
  const hour = Number(date(now, { hour: "2-digit", hourCycle: "h23" }).replace(/\D/g, ""));
  return hour < 5 || hour >= 18 ? "Boa noite" : hour < 12 ? "Bom dia" : "Boa tarde";
}

/** "Loja A", "Loja A e Loja B", "Loja A, Loja B e mais 3" */
export function namesText(names: string[], count: number): string {
  const rest = count - names.length;
  if (rest > 0) return names.length ? `${names.join(", ")} e mais ${number(rest)}` : "";
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : (names[0] ?? "");
}

// ---------------------------------------------------------------------------
// Para resolver
// ---------------------------------------------------------------------------

export const ORDER_LATE_MIN = 30;
export const QUOTE_LATE_MIN = 24 * 60;

/**
 * Já passou da hora de responder? Encomenda, pedido com dia marcado e pedido feito com a loja
 * fechada ganham um dia inteiro: a loja só vê quando abrir, e antes disso o alerta seria falso.
 */
export function isOverdue(p: { kind: "order" | "quote"; minutes: number; canWait: boolean }): boolean {
  return p.minutes >= (p.kind === "quote" || p.canWait ? QUOTE_LATE_MIN : ORDER_LATE_MIN);
}

export type TodoKey = "silent" | "claims" | "approvals" | "promos" | "couriers" | "reports" | "empty" | "stalled" | "wanted";
export type TodoItem = {
  /** chave do React: `key` se repete quando há duas lojas sem resposta */
  id: string;
  key: TodoKey;
  title: string;
  hint: string;
  href: string;
  /** alguém está esperando a dona: ícone vermelho */
  urgent: boolean;
  /** texto do botão no lugar da seta; com ele, `href` abre o WhatsApp em outra aba */
  action?: string;
};

/** Mensagem pronta para a loja. Sem nome nem telefone de cliente. */
export function silentMessage(s: SilentStore): string {
  return `Oi, ${s.name}! Aqui é do Vitraa. Tem ${waitingText(s)} esperando sua resposta no painel. Precisa de ajuda?`;
}

const waitingText = (s: Pick<SilentStore, "orders" | "quotes">) =>
  [s.orders > 0 && many(s.orders, "pedido", "pedidos"), s.quotes > 0 && many(s.quotes, "orçamento", "orçamentos")].filter(Boolean).join(" e ");

/** nome longo empurraria o "não respondeu" para fora da linha em tela estreita */
const shortName = (name: string) => (name.length > 36 ? `${name.slice(0, 35).trimEnd()}…` : name);

function silentItem(s: SilentStore): TodoItem {
  const chat = whatsappLink(s.whatsapp, silentMessage(s));
  return {
    id: `silent-${s.id}`,
    key: "silent",
    title: `${shortName(s.name)} não respondeu`,
    hint: `${waitingText(s)} · há ${elapsedText(s.minutes)}`,
    href: chat ?? `/admin/lojas/${s.id}`,
    urgent: true,
    ...(chat && { action: "Chamar" }),
  };
}

/** Lojas sem resposta no topo; as outras vêm depois do que só a dona resolve */
const SILENT_FIRST = 2;

/** O que espera a dona, do mais urgente ao que faz crescer */
export function todoItems(t: AdminTodo): TodoItem[] {
  const items: (TodoItem | false | null)[] = [
    ...t.silent.slice(0, SILENT_FIRST).map(silentItem),
    t.claims.count > 0 && {
      id: "claims",
      key: "claims",
      title: many(t.claims.count, "pagamento para conferir", "pagamentos para conferir"),
      hint: `${money(t.claims.amount)} · a loja avisou que pagou`,
      href: "/admin/financeiro#conferencia",
      urgent: true,
    },
    t.approvals.count > 0 && {
      id: "approvals",
      key: "approvals",
      title: many(t.approvals.count, "loja para aprovar", "lojas para aprovar"),
      hint: t.approvals.count === 1 && t.approvals.names[0] ? `${t.approvals.names[0]} · chegou há ${elapsedText(t.approvals.minutes)}` : namesText(t.approvals.names, t.approvals.count),
      href: t.approvals.count === 1 && t.approvals.firstId ? `/admin/lojas/${t.approvals.firstId}` : "/admin/lojas?status=PENDING",
      urgent: true,
    },
    t.promos.count > 0 && {
      id: "promos",
      key: "promos",
      title: many(t.promos.count, "destaque para analisar", "destaques para analisar"),
      hint: namesText(t.promos.names, t.promos.count),
      href: "/admin/destaques#fila",
      urgent: true,
    },
    t.couriers > 0 && {
      id: "couriers",
      key: "couriers",
      title: many(t.couriers, "pendência de motoboy", "pendências de motoboy"),
      hint: "Cadastro, loja ou problema para ver",
      href: "/admin/motoboys",
      urgent: true,
    },
    t.reports + t.photos > 0 && {
      id: "reports",
      key: "reports",
      title: !t.photos
        ? many(t.reports, "denúncia para ver", "denúncias para ver")
        : !t.reports
          ? many(t.photos, "foto para conferir", "fotos para conferir")
          : `${many(t.reports, "denúncia", "denúncias")} e ${many(t.photos, "foto", "fotos")}`,
      hint: !t.photos ? "Alguém avisou de um problema" : !t.reports ? "De avaliações de clientes" : "Para você conferir",
      href: "/admin/denuncias",
      urgent: true,
    },
    ...t.silent.slice(SILENT_FIRST).map(silentItem),
    t.empty.count > 0 && {
      id: "empty",
      key: "empty",
      title: many(t.empty.count, "loja sem nenhum produto", "lojas sem nenhum produto"),
      hint: namesText(t.empty.names, t.empty.count),
      href: "/admin/lojas/ativacao?semprodutos=1",
      urgent: false,
    },
    // a aba "Só paradas" inclui as sem produto: com uma dessas, o assunto acima já resolve
    t.empty.count === 0 &&
      t.stalled.count > 0 && {
        id: "stalled",
        key: "stalled",
        title: many(t.stalled.count, "loja parada", "lojas paradas"),
        // a conta inclui loja nova que nunca vendeu: "há mais de 14 dias" seria falso para ela
        hint: `Nenhum pedido em ${t.stalled.days} dias`,
        href: "/admin/lojas/ativacao?paradas=1",
        urgent: false,
      },
    t.wanted && {
      id: "wanted",
      key: "wanted",
      title: `${number(t.wanted.people)} pessoas procuraram ${t.wanted.label.toLocaleLowerCase("pt-BR")}`,
      hint: `${t.wanted.city ? `Não acharam em ${t.wanted.city}` : "Não acharam no app"}. Convide uma loja`,
      href: "/admin/buscas",
      urgent: false,
    },
  ];
  return items.filter((i): i is TodoItem => Boolean(i));
}

export const TODO_SHOWN = 4;

/** As primeiras à vista e o resto em "Mais N"; esconder uma linha só não vale o toque */
export function splitTodo(items: TodoItem[]): { shown: TodoItem[]; more: TodoItem[] } {
  const cut = items.length <= TODO_SHOWN + 1 ? items.length : TODO_SHOWN;
  return { shown: items.slice(0, cut), more: items.slice(cut) };
}

export const ALL_DONE = { title: "Tudo em dia", hint: "Bom momento para trazer uma loja" } as const;

// ---------------------------------------------------------------------------
// Movimento
// ---------------------------------------------------------------------------

export const MOVE_KEYS: readonly MoveKey[] = ["visits", "contacts", "orders"];
export const MOVE_LABEL: Record<MoveKey, string> = { visits: "Visitas", contacts: "Contatos", orders: "Pedidos" };
const WORD: Record<MoveKey, { one: string; more: string; none: string }> = {
  visits: { one: "visita", more: "visitas", none: "Nenhuma" },
  contacts: { one: "contato", more: "contatos", none: "Nenhum" },
  orders: { one: "pedido", more: "pedidos", none: "Nenhum" },
};

/** "39 visitas", "1 pedido", "Nenhum contato" */
export const moveCount = (key: MoveKey, n: number) => (n === 0 ? `${WORD[key].none} ${WORD[key].one}` : many(n, WORD[key].one, WORD[key].more));

export const moveDays = (m: Movement, range: MoveRange): MoveDay[] => m.days.slice(-range);
export const moveTotal = (m: Movement, key: MoveKey, range: MoveRange): number => moveDays(m, range).reduce((n, d) => n + d[key], 0);

/** Com o que o gráfico abre: visitas, ou o primeiro que tiver número */
export const firstMove = (m: Movement, range: MoveRange): MoveKey => MOVE_KEYS.find((k) => moveTotal(m, k, range) > 0) ?? "visits";

/** A partir daqui vale porcentagem; antes, "+300%" com 4 pedidos enganaria */
const PERCENT_FROM = 30;

/** A frase embaixo dos números. `strong` vai em negrito, antes de `rest`. */
export function compareText(m: Movement, key: MoveKey, range: MoveRange): { strong: string; rest: string } {
  const now = moveTotal(m, key, range);
  const before = m.previous[range]?.[key];
  const none = WORD[key].none;
  const plain = (rest: string) => ({ strong: "", rest });
  if (now === 0) {
    if (!before) return plain(`${moveCount(key, 0)} em ${range} dias`);
    return plain(`${none} em ${range} dias. Antes ${before === 1 ? "foi 1" : `foram ${number(before)}`}`);
  }
  if (before == null) return plain("Ainda sem comparação");
  if (before === 0) return plain(`Antes não teve ${none.toLowerCase()}`);
  const diff = now - before;
  const percent = Math.round((Math.abs(diff) / before) * 100);
  if (diff === 0 || (before >= PERCENT_FROM && percent === 0))
    return plain(`${diff === 0 ? "Igual" : "Quase igual"} ${range === 7 ? "à semana anterior" : "aos 30 dias antes"}`);
  return {
    strong: `${before >= PERCENT_FROM ? `${number(percent)}%` : number(Math.abs(diff))} a ${diff > 0 ? "mais" : "menos"}`,
    rest: `que ${range === 7 ? "na semana anterior" : "nos 30 dias antes"}`,
  };
}

const at = (day: string) => new Date(`${day}T12:00:00Z`);

/** "Hoje", "Ontem", "Domingo" (última semana) ou "12 de dez" */
export function moveDayName(day: string, today: string): string {
  const ago = Math.round((at(today).getTime() - at(day).getTime()) / 86_400_000);
  if (ago <= 0) return "Hoje";
  if (ago === 1) return "Ontem";
  if (ago < 7) return capital(date(at(day), { weekday: "long" }).replace("-feira", ""));
  return date(at(day), { day: "numeric", month: "short" }).replace(".", "");
}

/** Dia tocado no gráfico, no lugar da comparação: "Domingo" + "39 visitas" */
export function moveDayText(d: MoveDay, key: MoveKey, today: string): { strong: string; rest: string } {
  const n = moveCount(key, d[key]);
  return { strong: moveDayName(d.day, today), rest: d[key] ? n : n.toLowerCase() };
}

/** Linha embaixo da saudação: como foi a semana. null = sem nada para comparar, e a linha some. */
export function weekMood(m: Movement): string | null {
  const before = m.previous[7];
  if (!before) return null;
  // diferença pequena é acaso: só vira notícia a partir de 2 e de 10%
  const move = (key: MoveKey) => {
    const diff = moveTotal(m, key, 7) - before[key];
    return Math.abs(diff) >= Math.max(2, before[key] * 0.1) ? Math.sign(diff) : 0;
  };
  if (!before.visits && !before.orders && !moveTotal(m, "visits", 7) && !moveTotal(m, "orders", 7)) return null;
  const visits = move("visits");
  const orders = move("orders");
  if (visits > 0 && orders < 0) return "Mais visitas, menos pedidos";
  if (visits < 0 && orders > 0) return "Menos visitas, mais pedidos";
  // só um mudou: diz qual, senão "semana melhor" apareceria em cima de "9% a menos" nas visitas
  if (visits && !orders) return visits > 0 ? "Mais visitas nesta semana" : "Menos visitas nesta semana";
  if (orders && !visits) return orders > 0 ? "Mais pedidos nesta semana" : "Menos pedidos nesta semana";
  if (visits > 0) return "Semana melhor que a anterior";
  if (visits < 0) return "Semana mais fraca que a anterior";
  return "Semana parecida com a anterior";
}

// ---------------------------------------------------------------------------
// Lojas
// ---------------------------------------------------------------------------

export function storesText(s: AdminHome["stores"]): { title: string; hint: string } {
  if (s.live === 0) return { title: "Nenhuma loja no ar", hint: "Cadastre a primeira" };
  return {
    title: many(s.live, "loja no ar", "lojas no ar"),
    hint: capital([s.fresh > 0 && many(s.fresh, "nova", "novas"), s.top.length > 0 ? "mais visitadas em 7 dias" : "sem visitas em 7 dias"].filter(Boolean).join(" · ")),
  };
}

// ---------------------------------------------------------------------------
// Dinheiro
// ---------------------------------------------------------------------------

/** `cells` vazio = uma linha só (título e apoio); com itens, cartão com três números */
export type MoneyView = { title: string; hint: string; cells: { label: string; value: string }[] };

const whole = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export function moneyView(m: AdminHome["money"]): MoneyView {
  const due = m.receivable > 0 ? `${money(m.receivable)} a receber` : "";
  if (m.in === 0) {
    const hint = m.out > 0 ? `Nada entrou em ${m.month} ainda` : capital(m.month);
    return { title: m.out > 0 ? `Saiu ${money(m.out)}` : "Nada entrou nem saiu", hint: [hint, due].filter(Boolean).join(" · "), cells: [] };
  }
  // de R$ 1.000 para cima, sem centavos nos três: cabe em 340 px e a conta continua fechando na tela
  const big = Math.max(m.in, m.out) >= 100_000;
  const [entered, spent] = [m.in, m.out].map((v) => (big ? Math.round(v / 100) * 100 : v));
  const show = (cents: number) => (big ? whole.format(cents / 100) : money(cents));
  const rest = entered - spent;
  return {
    title: `Dinheiro em ${m.month}`,
    hint: due,
    cells: [
      { label: "Entrou", value: show(entered) },
      { label: "Saiu", value: show(spent) },
      { label: rest < 0 ? "Faltou" : "Sobrou", value: show(Math.abs(rest)) },
    ],
  };
}
