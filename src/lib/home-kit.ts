/**
 * Início de cada profissão ou serviço: um lugar só decide o bloco principal, os três números, os títulos
 * e os atalhos. A página só desenha. Puro, sem servidor.
 *
 * Quem busca o que o bloco mostra: lib/home/ (um arquivo por bloco). Quem desenha: components/painel/home/.
 */
import type { PanelStore } from "./painel-kit";
import { teachesByName } from "./service-kinds";
import { type ShortcutKey, type TradeKit } from "./trade-kits";
import type { PackId, TradePack } from "./trade-packs";
import { KITCHEN_SHORTCUTS, wordsOf } from "./home/words";
import { SERVICE_CATEGORY_SLUGS } from "./verticals";

/** A tela Agenda abre? Sem hora marcada funcionando, só para quem tem fichas; para os outros ela é um convite para ligar */
export const agendaOpens = (s: { timed: boolean; kit: Pick<TradeKit, "people">; store: Pick<PanelStore, "clientsTermsAt"> }): boolean => s.timed || Boolean(s.kit.people && s.store.clientsTermsAt);

export type HomeGroup = "clients" | "timed" | "period" | "quotes" | "classes" | "preorder" | "kitchen" | "fashion" | "garage" | "shop";
/** `customers`: a área Clientes, só em quem tem (HomeUse.customers). `addons`: os complementos do açaí e as bordas da pizza */
export type HomeShortcut = ShortcutKey | "enrollments" | "customers" | "addons";
export type CellKey =
  | "coming" | "back" | "people"
  | "clients" | "free"
  | "toAnswer" | "waitingClient" | "accepted"
  | "lessons" | "enrollments" | "seats"
  | "dueToday" | "dueTomorrow" | "dueWeek"
  | "orders" | "low" | "stale"
  | "vehicles" | "views"
  | "new" | "preparing" | "ready";

/** O que a loja usa de verdade (homeUse, em lib/home/use.ts) */
export type HomeUse = {
  /** hora marcada ligada, mesmo que falte informar o horário de funcionamento */
  timed: boolean;
  /** já recebeu orçamento, ou recebe e tem item sob orçamento à venda */
  quotes: boolean;
  /** o cliente consegue pedir orçamento nesta loja (acceptsQuotes, em lib/quote.ts) */
  takesQuotes: boolean;
  /** tem curso à venda */
  classes: boolean;
  /** vende por encomenda (a maior parte do que está à venda, ou confeitaria com algum item assim) */
  preorder: boolean;
  /** tem a área Clientes (/painel/clientes) */
  customers?: boolean;
  /** nada à venda ainda: vale o que a profissão costuma usar */
  empty: boolean;
};

export type Home = {
  group: HomeGroup;
  /** título do dinheiro: só troca "Vendas" quando a loja não vende outra coisa */
  salesTitle: "Consultas" | "Atendimentos" | "Serviços" | "Vendas";
  /** null = o bloco não aparece */
  bestTitle: "Mais vendidos" | "Mais pedidos" | null;
  shortcuts: readonly HomeShortcut[];
  cells: readonly CellKey[];
  /** quem vem hoje, na palavra da profissão: "Paciente", "Pet". null = "Cliente" */
  who: readonly [one: string, many: string] | null;
  /** vive da agenda: o dia vazio também aparece, com o convite para a hora marcada. Nos outros, o bloco só vem com gente marcada */
  byDay: boolean;
};

/** Vive da agenda, com hora marcada ou só com o período do dia */
const BY_HOUR: ReadonlySet<PackId> = new Set<PackId>([
  "nutri", "psico", "fisio", "dentist", "fono", "ocupacional", "podologia", "veterinaria", "banho-tosa", "adestrador",
  "barbeiro", "cabelo", "unhas", "cilios", "sobrancelhas", "estetica", "maquiagem", "depilacao", "massagem", "personal", "lava-jato",
]);
export const livesByHour = (pack: Pick<TradePack, "id"> | null): boolean => pack !== null && BY_HOUR.has(pack.id);
/** sem profissão reconhecida, a categoria já diz que o dia é de atender: salão de "cabelo e unhas", clínica */
const BY_DAY: ReadonlySet<string> = new Set(["beleza", "saude"]);
const TEACHES: ReadonlySet<PackId> = new Set<PackId>(["aulas", "idiomas"]);

type HomeStore = Pick<PanelStore, "name" | "category" | "serviceKind" | "trade">;

/** Só nome e hora na tela: o serviço e o que a pessoa escreveu são segredo dela na saúde e na advocacia. Regra única do Início */
export const keepsSecret = (s: { discreet: boolean; pack: Pick<TradePack, "id"> | null }): boolean => s.discreet || s.pack?.id === "advogado";

function groupOf(s: HomeStore, kit: TradeKit, pack: TradePack | null, use: HomeUse): HomeGroup {
  if (kit.tabs.includes("clients")) return "clients";
  if (kit.id === "garage") return "garage";
  if (kit.id === "fashion") return "fashion";
  if (kit.id === "food") return use.preorder ? "preorder" : "kitchen";
  // quem trabalha por encomenda precisa ver o que é para hoje, seja qual for a profissão
  // em serviço o cliente escolhe o dia e o período, mesmo sem hora marcada. Pet shop sem profissão no nome também vende ração: segue com os pedidos
  // e a nutricionista sem o cofre das fichas continua com os pedidos
  const orders = use.preorder ? "preorder" : kit.id !== "standard" && pack?.id !== "nutri" && (pack || SERVICE_CATEGORY_SLUGS.has(s.category.slug)) ? "period" : "shop";
  if (pack && BY_HOUR.has(pack.id)) return use.timed ? "timed" : use.classes ? "classes" : orders;
  if (pack && TEACHES.has(pack.id)) return use.classes || (use.empty && !use.timed) ? "classes" : use.timed ? "timed" : orders;
  if (pack) return use.quotes || (use.empty && !use.timed && use.takesQuotes) ? "quotes" : use.timed ? "timed" : orders;
  // sem profissão reconhecida: só o que a loja já usa
  if (use.classes && teachesByName(s.name ?? "")) return "classes";
  if (use.timed && kit.id !== "standard") return "timed";
  if (kit.id !== "standard") return use.classes ? "classes" : use.quotes ? "quotes" : orders;
  return orders;
}

const QUEUE = ["new", "preparing", "ready"] as const;
const CELLS: Record<HomeGroup, readonly CellKey[]> = {
  clients: ["coming", "back", "people"],
  timed: ["clients", "free", "back"],
  period: ["clients", "dueTomorrow", "new"],
  quotes: ["toAnswer", "waitingClient", "accepted"],
  classes: ["lessons", "enrollments", "seats"],
  preorder: ["dueToday", "dueTomorrow", "dueWeek"],
  kitchen: QUEUE,
  fashion: ["orders", "low", "stale"],
  garage: ["vehicles", "views"],
  shop: QUEUE,
};

const SHORTCUTS: Partial<Record<HomeGroup, readonly HomeShortcut[]>> = {
  classes: ["enrollments", "agenda", "services", "hours", "coupons", "share"],
  // foto do bolo pronto vende mais que promoção do dia
  preorder: ["hours", "delivery", "works", "customers", "share", "printer", "coupons"],
};
/** a regra da profissão não aceita cupom, brinde nem anúncio de preço. Quem atende quase não imprime: a impressora fica por último, fora dos quatro do celular */
const NO_PROMO: readonly HomeShortcut[] = ["agenda", "hours", "services", "share", "team", "printer"];
const NO_PROMO_QUOTES: readonly HomeShortcut[] = ["quotes", "customers", "agenda", "hours", "services", "share", "team"];

export function homeOf(store: HomeStore, kit: TradeKit, pack: TradePack | null, use: HomeUse): Home {
  const group = groupOf(store, kit, pack, use);
  const slug = store.category.slug;
  // pet shop que também dá banho vende ração: o dinheiro não é só de atendimento
  const onlyServes = pack !== null || SERVICE_CATEGORY_SLUGS.has(slug);
  const health = slug === "saude" || (pack ? pack.kind === "health" : store.serviceKind === "health");
  const byDay = group === "timed" || (group === "period" && (pack ? BY_HOUR.has(pack.id) : BY_DAY.has(slug)));
  const words = wordsOf(pack);
  return {
    group,
    salesTitle:
      group === "clients" || (byDay && onlyServes && health) ? "Consultas" : byDay && onlyServes ? "Atendimentos" : (group === "quotes" || group === "period") && onlyServes ? "Serviços" : "Vendas",
    // na cozinha, o que mais sai já está em "O que tem hoje", com a chave de esgotado
    bestTitle: group === "clients" || group === "kitchen" ? null : ["timed", "period", "quotes", "classes"].includes(group) ? "Mais pedidos" : "Mais vendidos",
    shortcuts: shortcutsOf(group, slug, kit, pack, use),
    cells: CELLS[group],
    who: words?.who ?? (health && onlyServes ? ["Paciente", "Pacientes"] : null),
    byDay,
  };
}

const SHOWN = 6;
/** A lista da profissão, sem o que não abre nesta loja, completada com a do ramo */
function shortcutsOf(group: HomeGroup, slug: string, kit: TradeKit, pack: TradePack | null, use: HomeUse): readonly HomeShortcut[] {
  if (group === "clients" || group === "fashion" || group === "garage") return kit.shortcuts;
  const own = pack?.careful.noPromo ? (group === "quotes" ? NO_PROMO_QUOTES : NO_PROMO) : (SHORTCUTS[group] ?? wordsOf(pack)?.shortcuts ?? (group === "kitchen" ? KITCHEN_SHORTCUTS[slug] : undefined) ?? kit.shortcuts);
  // onde ninguém consegue pedir orçamento, o atalho dele não leva a nada
  const quotes = use.quotes || use.takesQuotes;
  const list = group === "quotes" ? ["quotes" as const, ...own] : own;
  const open = [...list, ...(pack?.careful.noPromo ? [] : kit.shortcuts), "services" as const, "share" as const].filter((k) => (k !== "customers" || use.customers) && (k !== "quotes" || quotes));
  return [...new Set(open)].slice(0, SHOWN);
}

/* ------------------------------ os três números ------------------------------ */

/** O valor, ou o valor e outro endereço para o toque */
export type CellValue = number | { value: number; href: string };
export type CellValues = Partial<Record<CellKey, CellValue>>;
export type HomeCell = { key: CellKey; label: string; value: number; href: string; alert?: boolean };

const QUOTES = "/painel/pedidos/orcamentos";
const ORDERS = "/painel/pedidos";
export const ACCEPTED = `${ORDERS}?aba=ACCEPTED`;
/** nome no singular e no plural, endereço, e se um só já pede resposta */
const CELL: Record<CellKey, readonly [one: string, many: string, href: string, alert?: true]> = {
  // "Hoje na agenda" não cabe em uma linha no celular
  coming: ["Vem hoje", "Vêm hoje", "/painel/agenda"],
  back: ["Para voltar", "Para voltar", "/painel/agenda"],
  people: ["Paciente", "Pacientes", "/painel/pacientes"],
  // a palavra é a da profissão (Home.who)
  clients: ["Cliente", "Clientes", "/painel/agenda"],
  free: ["Livre hoje", "Livres hoje", "/painel/agenda"],
  toAnswer: ["Para responder", "Para responder", QUOTES, true],
  waitingClient: ["Esperando o cliente", "Esperando o cliente", QUOTES],
  accepted: ["Aceito", "Aceitos", QUOTES],
  lessons: ["Aula hoje", "Aulas hoje", "/painel/agenda"],
  enrollments: ["Matrícula nova", "Matrículas novas", "/painel/pedidos/matriculas", true],
  seats: ["Vaga", "Vagas", "/painel/produtos"],
  dueToday: ["Hoje", "Hoje", ORDERS],
  dueTomorrow: ["Amanhã", "Amanhã", ORDERS],
  dueWeek: ["Na semana", "Na semana", ORDERS],
  orders: ["Novo pedido", "Novos pedidos", ORDERS, true],
  low: ["Acabando", "Acabando", "/painel/produtos?filtro=acabando"],
  stale: ["Parada", "Paradas", "/painel/produtos"],
  vehicles: ["Veículo à venda", "Veículos à venda", "/painel/veiculos"],
  views: ["Visita em 7 dias", "Visitas em 7 dias", "/painel/desempenho?periodo=7"],
  new: ["Novo", "Novos", ORDERS, true],
  preparing: ["Em preparo", "Em preparo", ACCEPTED],
  ready: ["Pronto", "Prontos", `${ORDERS}?aba=READY`],
};

/**
 * Os números que o Início mostra. `values`: o que o bloco do grupo trouxe. Sem nenhum, a fila de pedidos de sempre;
 * faltando algum, "Novos pedidos" ocupa o lugar. Nada é inventado.
 */
export function cellsOf(
  home: Pick<Home, "group" | "cells"> & Partial<Pick<Home, "who">>,
  values: CellValues,
  queue: Record<(typeof QUEUE)[number], number>,
  about: { /** serviço não tem preparo: "Confirmados", como no quadro de Pedidos e na tela do cliente */ service: boolean; /** a tela Agenda abre (senão ela só convida a ligar a hora marcada) */ agenda: boolean; people: { one: string; many: string } | null },
): HomeCell[] {
  const known: CellValues = { new: queue.new, ...values, orders: values.orders ?? queue.new };
  const own = home.cells.filter((k) => known[k] !== undefined);
  const missing = own.length < home.cells.length;
  // serviço não tem pedido pronto esperando: "Prontos" só enquanto existir algum
  const line = about.service && !queue.ready ? QUEUE.slice(0, 2) : QUEUE;
  const keys: readonly CellKey[] = !home.cells.some((k) => values[k] !== undefined) ? line : missing && !own.includes("orders") ? [...own, "orders"] : own;
  return keys.map((k) => {
    const raw = known[k] ?? queue[k as (typeof QUEUE)[number]];
    const value = typeof raw === "number" ? raw : raw.value;
    const [one, many, href, alert] = CELL[k];
    const names = k === "people" && about.people ? about.people : k === "clients" ? { one: `${home.who?.[0] ?? one} hoje`, many: `${home.who?.[1] ?? many} hoje` } : { one, many };
    // a tela da agenda desligada não mostra aula nenhuma: os alunos estão nas matrículas
    const to = k === "lessons" && !about.agenda ? CELL.enrollments[2] : href;
    return {
      key: k,
      label: k === "preparing" && about.service ? "Confirmados" : value === 1 ? names.one : names.many,
      value,
      href: typeof raw === "object" ? raw.href : k === "back" && home.group === "clients" ? "/painel/pacientes?filtro=voltar" : to,
      ...(alert && value > 0 ? { alert: true } : {}),
    };
  });
}

/** O que cada bloco principal já diz com nome e hora */
const IN_LEAD: Partial<Record<string, readonly CellKey[]>> = {
  agenda: ["coming", "clients", "free"],
  period: ["clients"],
  preorder: ["dueToday", "dueTomorrow"],
};
/**
 * Dos números do grupo, os que a tela mostra: zero não ocupa lugar e o que já está na lista de cima não se repete.
 * `lead`: o bloco principal à vista; `waiting`: a lista de quem espera resposta está à vista; `listed`: quantas encomendas hoje e amanhã somam.
 */
export function shownCells(cells: readonly HomeCell[], on: { lead: string | null; waiting: boolean; listed?: number }): HomeCell[] {
  const seen = new Set<CellKey>([...((on.lead && IN_LEAD[on.lead]) || []), ...(on.waiting ? (["new", "orders"] as const) : [])]);
  return cells.filter((c) => c.value > 0 && !seen.has(c.key) && !(c.key === "dueWeek" && on.listed === c.value));
}
