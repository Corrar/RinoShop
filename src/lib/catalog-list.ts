/**
 * Painel › Cardápio, Serviços ou Produtos: o que dá para mudar na própria lista, a informação de cada linha e os
 * filtros. Regras puras, sem React: a ação do servidor confere com as mesmas (produtos/quick-actions.ts).
 */
import { parseOptionGroups } from "./cart";
import { parseComboItems, soldByAmount, type SaleView } from "./combo";
import { parseCourse } from "./course";
import { wordsOf } from "./home/words";
import { daysText } from "./made-to-order";
import { cleanPriceType } from "./price-type";
import { saleText } from "./sale-hours";
import { durationText } from "./service-questions";
import { packOf, type PackStore } from "./trade-packs";
import { storeKindOf, type StoreKind } from "./verticals";

/** O que a regra do preço lê de um item, como vem do banco. Campo ausente = a tela não buscou, e vale "não tem" */
export type PricedItem = { priceType: string; promoPrice: number | null; measure?: unknown; course?: unknown; monthly?: unknown; comboItems?: unknown; build?: unknown; options: unknown };
type StockItem = { stock: number | null; leadTimeDays: number | null; priceType: string; course?: unknown; comboItems?: unknown; measure?: unknown; options: unknown };
export type ListItem = PricedItem & StockItem & { available: boolean; price: number; durationMin: number | null; imageUrl: string | null; featured: boolean; stockAlerts: readonly unknown[] };
export type ListSale = Pick<SaleView, "available" | "short" | "windows">;

/* ------------------------------ mudar ali mesmo ------------------------------ */

/**
 * O preço é um número só, e dá para trocar na lista: FIXED, ou FROM ("a partir de"). null = o toque abre o cadastro.
 * Escolha obrigatória que soma preço (tamanho, sabor, quantidade) conta como variação; adicional opcional, não.
 */
export function priceEdit(p: PricedItem): "FIXED" | "FROM" | null {
  const type = cleanPriceType(p.priceType);
  if (type === "QUOTE" || p.promoPrice != null) return null;
  if ([p.measure, p.course, p.monthly, p.build].some((v) => v != null) || parseComboItems(p.comboItems).length) return null;
  const varies = parseOptionGroups(p.options).some((g) => g.role || (g.min > 0 && g.choices.some((c) => c.price > 0)));
  return varies ? null : type;
}

/** O máximo que o cadastro e a lista aceitam */
export const STOCK_MAX = 99_999;
/** A loja controla quantas tem, com um número só. Roupa conta por tamanho, em "Repor" */
export const stockEdit = (p: StockItem, kind: StoreKind): boolean =>
  (kind === "food" || kind === "retail") && p.stock != null && p.leadTimeDays == null && p.course == null && !soldByAmount(p) && !parseComboItems(p.comboItems).length;

/* ------------------------------ a linha ------------------------------ */

/** Ligado e desligado na palavra de cada um: serviço não "esgota" */
export const switchWords = (kind: StoreKind, course: boolean) =>
  course ? { onLabel: "Matrículas abertas", offLabel: "Matrículas fechadas" } : kind === "service" ? { onLabel: "Disponível", offLabel: "Pausado" } : { onLabel: "À venda", offLabel: "Esgotado" };

/** "À venda" ligado, mas acabou tudo numa escolha obrigatória: o cliente vê esgotado */
export const isStuck = (p: Pick<ListItem, "available">, s: Pick<ListSale, "short">) => p.available && s.short.length > 0;

export type RowNote = { text: string; tone: "bad" | "warn" | "plain" };
/** A única informação ao lado do preço: primeiro o que impede a venda, depois o que aquela profissão confere */
export function rowNote(p: ListItem, sale: ListSale, kind: StoreKind, classes: number): RowNote | null {
  const course = parseCourse(p.course);
  const plain = (text: string): RowNote => ({ text, tone: "plain" });
  if (!p.available) return plain(switchWords(kind, course !== null).offLabel);
  if (course?.format === "CLASS" && !classes) return { text: "Falta criar as turmas", tone: "warn" };
  if (!sale.available && parseComboItems(p.comboItems).length) return { text: "Falta item do combo", tone: "bad" };
  if (isStuck(p, sale)) return { text: `Acabou tudo em ${sale.short[0]}`, tone: "bad" };
  if (p.leadTimeDays != null) return plain(`Prazo de ${daysText(p.leadTimeDays)}`);
  if (kind === "service" && p.durationMin) return plain(durationText(p.durationMin).replace("≈ ", ""));
  // some da página fora do horário: a loja precisa saber por quê
  return sale.windows.length ? plain(`Só ${saleText(sale.windows)}`) : null;
}

/* ------------------------------ busca e filtros ------------------------------ */

/** Cabem umas 8 linhas na tela do celular. A partir daqui a lista passa de uma tela, e procurar é mais rápido que rolar */
export const SEARCH_FROM = 10;
/** O mesmo "acabando" do Início (lib/home/stock-lead.ts) */
export const LOW_STOCK = 3;

type Test = (p: ListItem, s: ListSale) => boolean;
const FILTERS = {
  todos: () => true,
  venda: (p, s) => p.available && !isStuck(p, s),
  parados: isStuck,
  acabando: (p) => p.available && p.stock != null && p.stock > 0 && p.stock <= LOW_STOCK,
  esgotados: (p) => !p.available,
  // acabou o estoque ou tem cliente esperando voltar: é o que o Início conta (o que a loja só tirou do ar fica fora)
  repor: (p) => !p.available && ((p.stock != null && p.stock <= 0) || p.stockAlerts.length > 0),
  semfoto: (p) => !p.imageUrl,
  promo: (p) => p.promoPrice != null && p.promoPrice < p.price,
  destaques: (p) => p.featured,
} satisfies Record<string, Test>;
export type CatalogFilter = keyof typeof FILTERS;
export const filterTest = (key: CatalogFilter): Test => FILTERS[key];
/** A chave vem do endereço: a desconhecida mostra tudo */
export const filterOf = (v: unknown): CatalogFilter => (typeof v === "string" && Object.hasOwn(FILTERS, v) ? (v as CatalogFilter) : "todos");

const LABEL: Record<CatalogFilter, string> = { todos: "Todos", venda: "À venda", parados: "Não dá para pedir", acabando: "Acabando", esgotados: "Esgotados", repor: "Para repor", semfoto: "Sem foto", promo: "Em promoção", destaques: "Destaques" };
/** Só por link de outra tela: à venda é a lista inteira, e repor e destaques têm tela própria */
const BY_LINK: ReadonlySet<CatalogFilter> = new Set<CatalogFilter>(["venda", "repor", "destaques"]);

export type Chip = { key: CatalogFilter; label: string; count?: number; alert?: true };
/**
 * Só o filtro que separa alguma coisa: vazio, ou com a lista inteira dentro, não entra. Sem nenhum, a linha some.
 * "Sem foto" com a lista inteira entra se a linha já existe: assim a tela não ganha outra só para pedir foto
 */
export function chipsOf(rows: readonly { p: ListItem; sale: ListSale }[], o: { active: CatalogFilter; photos: boolean; kind: StoreKind }): Chip[] {
  const chips = (Object.keys(FILTERS) as CatalogFilter[]).flatMap((key): Chip[] => {
    if (key === "todos") return [];
    const count = rows.filter(({ p, sale }) => FILTERS[key](p, sale)).length;
    const shows = count > 0 && (count < rows.length || key === "parados" || key === "semfoto") && !BY_LINK.has(key) && (key !== "semfoto" || o.photos);
    if (!shows && key !== o.active) return [];
    return [{ key, label: key === "esgotados" && o.kind === "service" ? "Pausados" : LABEL[key], count, ...(key === "parados" ? { alert: true as const } : {}) }];
  });
  const alone = chips.length === 1 && chips[0].key === "semfoto" && chips[0].count === rows.length && o.active !== "semfoto";
  return chips.length && !alone ? [{ key: "todos", label: LABEL.todos }, ...chips] : [];
}

/** Foto do item ajuda a vender? Consulta, aula e papelada não têm o que fotografar, e na saúde o conselho limita */
export function photoCounts(s: PackStore): boolean {
  if (storeKindOf(s) !== "service") return true;
  const pack = packOf(s);
  return pack ? wordsOf(pack)?.photo !== undefined : s.categorySlug !== "saude" && s.serviceKind !== "health";
}
