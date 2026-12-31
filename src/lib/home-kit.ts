/**
 * Início de cada profissão ou serviço: um lugar só decide o bloco principal, os três números, os títulos
 * e os atalhos. A página só desenha. Puro, sem servidor.
 *
 * Quem busca o que o bloco mostra: lib/home/ (um arquivo por bloco). Quem desenha: components/painel/home/.
 */
import type { PanelStore } from "./painel-kit";
import { teachesByName } from "./service-kinds";
import { KITS, type ShortcutKey, type TradeKit } from "./trade-kits";
import type { PackId, TradePack } from "./trade-packs";
import { SERVICE_CATEGORY_SLUGS } from "./verticals";

/** A tela Agenda abre? Sem hora marcada funcionando, só para quem tem fichas; para os outros ela é um convite para ligar */
export const agendaOpens = (s: { timed: boolean; kit: Pick<TradeKit, "people">; store: Pick<PanelStore, "clientsTermsAt"> }): boolean => s.timed || Boolean(s.kit.people && s.store.clientsTermsAt);

export type HomeGroup = "clients" | "timed" | "quotes" | "classes" | "preorder" | "kitchen" | "fashion" | "garage" | "shop";
export type HomeShortcut = ShortcutKey | "enrollments";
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
};

/** Vive da agenda: sem hora marcada, fica com os pedidos */
const BY_HOUR: ReadonlySet<PackId> = new Set<PackId>([
  "nutri", "psico", "fisio", "dentist", "fono", "ocupacional", "podologia", "veterinaria", "banho-tosa", "adestrador",
  "barbeiro", "cabelo", "unhas", "cilios", "sobrancelhas", "estetica", "maquiagem", "depilacao", "massagem", "personal", "lava-jato",
]);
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
  const orders = use.preorder ? "preorder" : "shop";
  // gravada no cadastro, a profissão que vive da agenda já fala de horário e convida a ligar a hora marcada
  if (pack && BY_HOUR.has(pack.id)) return use.timed ? "timed" : use.classes ? "classes" : !use.preorder && s.trade === pack.id && kit.id !== "standard" ? "timed" : orders;
  if (pack && TEACHES.has(pack.id)) return use.classes || (use.empty && !use.timed) ? "classes" : use.timed ? "timed" : orders;
  if (pack) return use.quotes || (use.empty && !use.timed && use.takesQuotes) ? "quotes" : use.timed ? "timed" : orders;
  // sem profissão reconhecida: só o que a loja já usa
  if (use.classes && teachesByName(s.name ?? "")) return "classes";
  if (use.timed) return "timed";
  if (kit.id !== "standard") return use.classes ? "classes" : use.quotes ? "quotes" : orders;
  return orders;
}

const QUEUE = ["new", "preparing", "ready"] as const;
const CELLS: Record<HomeGroup, readonly CellKey[]> = {
  clients: ["coming", "back", "people"],
  timed: ["clients", "free", "back"],
  quotes: ["toAnswer", "waitingClient", "accepted"],
  classes: ["lessons", "enrollments", "seats"],
  preorder: ["dueToday", "dueTomorrow", "dueWeek"],
  kitchen: QUEUE,
  fashion: ["orders", "low", "stale"],
  garage: ["vehicles", "views"],
  shop: QUEUE,
};

const SHORTCUTS: Partial<Record<HomeGroup, readonly HomeShortcut[]>> = {
  // também na oficina e em quem marca hora, que têm outro kit
  quotes: KITS.quote.shortcuts,
  classes: ["enrollments", "agenda", "services", "hours", "coupons", "share"],
  // foto do bolo pronto vende mais que promoção do dia
  preorder: ["hours", "delivery", "works", "coupons", "printer", "share"],
};
/** vive da agenda e ainda não ligou a hora marcada: a barra do celular não tem Agenda, o atalho leva a ligar */
const TO_TURN_ON: readonly HomeShortcut[] = ["agenda", "hours", "works", "coupons", "loyalty", "share"];
/** a regra da profissão não aceita cupom, brinde nem anúncio de preço */
const NO_PROMO: readonly HomeShortcut[] = ["agenda", "hours", "services", "share", "printer", "team"];
const NO_PROMO_QUOTES: readonly HomeShortcut[] = ["quotes", "agenda", "hours", "services", "share", "team"];

export function homeOf(store: HomeStore, kit: TradeKit, pack: TradePack | null, use: HomeUse): Home {
  const group = groupOf(store, kit, pack, use);
  const slug = store.category.slug;
  // pet shop que também dá banho vende ração: o dinheiro não é só de atendimento
  const onlyServes = pack !== null || SERVICE_CATEGORY_SLUGS.has(slug);
  const shortcuts = group !== "clients" && pack?.careful.noPromo ? (group === "quotes" ? NO_PROMO_QUOTES : NO_PROMO) : group === "timed" && !use.timed ? TO_TURN_ON : (SHORTCUTS[group] ?? kit.shortcuts);
  const health = slug === "saude" || (pack ? pack.kind === "health" : store.serviceKind === "health");
  return {
    group,
    salesTitle:
      group === "clients" || (group === "timed" && onlyServes && health) ? "Consultas" : group === "timed" && onlyServes ? "Atendimentos" : group === "quotes" && onlyServes ? "Serviços" : "Vendas",
    bestTitle: group === "clients" ? null : ["timed", "quotes", "classes"].includes(group) ? "Mais pedidos" : "Mais vendidos",
    // onde ninguém consegue pedir orçamento, o atalho dele não leva a nada
    shortcuts: use.quotes || use.takesQuotes ? shortcuts : shortcuts.map((k) => (k === "quotes" ? "services" : k)),
    cells: CELLS[group],
  };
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
  clients: ["Cliente hoje", "Clientes hoje", "/painel/agenda"],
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
  new: ["Novos", "Novos", ORDERS, true],
  preparing: ["Em preparo", "Em preparo", ACCEPTED],
  ready: ["Prontos", "Prontos", `${ORDERS}?aba=READY`],
};

/**
 * Os números que o Início mostra. `values`: o que o bloco do grupo trouxe. Sem nenhum, a fila de pedidos de sempre;
 * faltando algum, "Novos pedidos" ocupa o lugar. Nada é inventado.
 */
export function cellsOf(
  home: Pick<Home, "group" | "cells">,
  values: CellValues,
  queue: Record<(typeof QUEUE)[number], number>,
  about: { /** serviço não tem preparo: "Confirmados", como no quadro de Pedidos e na tela do cliente */ service: boolean; /** a tela Agenda abre (senão ela só convida a ligar a hora marcada) */ agenda: boolean; people: { one: string; many: string } | null },
): HomeCell[] {
  const known: CellValues = { ...values, orders: values.orders ?? queue.new };
  const own = home.cells.filter((k) => known[k] !== undefined);
  const missing = own.length < home.cells.length;
  // quem atende com hora não tem pedido pronto esperando: "Prontos" só enquanto existir algum
  const line = home.group === "timed" && about.service && !queue.ready ? QUEUE.slice(0, 2) : QUEUE;
  const keys: readonly CellKey[] = !home.cells.some((k) => values[k] !== undefined) ? line : missing && !own.includes("orders") ? [...own, "orders"] : own;
  return keys.map((k) => {
    const raw = known[k] ?? queue[k as (typeof QUEUE)[number]];
    const value = typeof raw === "number" ? raw : raw.value;
    const [one, many, href, alert] = CELL[k];
    const names = k === "people" && about.people ? about.people : { one, many };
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
