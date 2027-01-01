import { makesSweets } from "./client-card";
import { livesByHour } from "./home-kit";
import type { PanelStore } from "./painel-kit";
import { packOf } from "./trade-packs";
import { SERVICE_CATEGORY_SLUGS } from "./verticals";

/** Tela Desempenho: responde "estou indo bem?" com uma frase e poucos números. Puro, sem servidor. */

type Word = { one: string; many: string };
export type Metric = "views" | "contacts" | "quotes" | "orders";
/** `before` null = a tela não tem período anterior ("Tudo") */
export type Counts = Record<Metric, { now: number; before: number | null }>;
export type Cell = { key: Metric; label: string; value: number; diff: { up: boolean; text: string; /** para o leitor de tela */ say: string } | null };
export type Performance = {
  empty: boolean;
  verdict: { trend: "up" | "down" | "same" | "first"; lead: string; rest: string } | null;
  cells: Cell[];
  rate: string | null;
};

/** Como a loja chama o pedido que chega pelo app */
export function orderWords(s: PanelStore): Word {
  const slug = s.category.slug;
  const pack = packOf({ ...s, categorySlug: slug });
  if (pack ? pack.kind === "health" : slug === "saude") return { one: "consulta", many: "consultas" };
  if (pack && ["personal", "aulas", "idiomas"].includes(pack.id)) return { one: "aula", many: "aulas" };
  if (livesByHour(pack) || (!pack && slug === "beleza" && SERVICE_CATEGORY_SLUGS.has(slug))) return { one: "atendimento", many: "atendimentos" };
  return makesSweets(s) ? { one: "encomenda", many: "encomendas" } : { one: "pedido", many: "pedidos" };
}

const ORDER: readonly Metric[] = ["views", "contacts", "quotes", "orders"];
/** com menos que isto nos dois períodos juntos, a comparação é sorte */
const ENOUGH = 3;
/** mudança menor que esta parte é o mesmo ritmo */
const SMALL = 0.1;
const MIN_VISITS = 20;
const capital = (t: string) => t[0].toUpperCase() + t.slice(1);

export function performanceView(counts: Counts, days: number | null, orders: Word): Performance {
  const words: Record<Metric, Word> = { views: { one: "visita", many: "visitas" }, contacts: { one: "contato", many: "contatos" }, quotes: { one: "orçamento", many: "orçamentos" }, orders };
  const before = ORDER.reduce((n, k) => n + (counts[k].before ?? 0), 0);
  const compares = days !== null && before > 0;
  return {
    empty: ORDER.every((k) => counts[k].now === 0),
    verdict: days === null ? null : verdictOf(counts, days, words, compares),
    cells: ORDER.filter((k) => counts[k].now > 0).map((key) => {
      const { now } = counts[key];
      const gap = now - (counts[key].before ?? 0);
      const diff = compares && gap !== 0 ? { up: gap > 0, text: `${gap > 0 ? "+" : "−"}${Math.abs(gap)}`, say: `${Math.abs(gap)} a ${gap > 0 ? "mais" : "menos"} que antes` } : null;
      return { key, label: capital(words[key][now === 1 ? "one" : "many"]), value: now, diff };
    }),
    rate: rateOf(counts.contacts.now, counts.views.now),
  };
}

/** Diz o rumo e em quê; o tamanho da diferença já está ao lado de cada número */
function verdictOf(counts: Counts, days: number, words: Record<Metric, Word>, compares: boolean): Performance["verdict"] {
  if (!compares) return { trend: "first", lead: "Bom começo", rest: `Nos ${days} dias anteriores não houve movimento.` };
  const both = (k: Metric) => counts[k].now + (counts[k].before ?? 0);
  const main = (["orders", "quotes"] as const).find((k) => both(k) >= ENOUGH) ?? (both("views") > 0 ? "views" : "contacts");
  const prev = counts[main].before ?? 0;
  const gap = counts[main].now - prev;
  const size = Math.abs(gap);
  if (size === 0 || size < prev * SMALL) return { trend: "same", lead: "No mesmo ritmo", rest: `Quase igual aos ${days} dias anteriores.` };
  const up = gap > 0;
  return { trend: up ? "up" : "down", lead: up ? "Você está crescendo" : "Mais devagar", rest: `${up ? "Mais" : "Menos"} ${words[main].many} que nos ${days} dias anteriores.` };
}

/** Em gente, e não em porcentagem. Na mesma visita a pessoa pode ligar e chamar no WhatsApp: nunca passa de todas */
function rateOf(contacts: number, views: number): string | null {
  if (views < MIN_VISITS || !contacts) return null;
  const rate = Math.min(1, contacts / views);
  if (rate >= 0.95) return "Quase toda visita virou contato.";
  if (rate < 0.15) return `1 de cada ${Math.round(1 / rate)} visitas virou contato.`;
  return `${Math.round(rate * 10)} de cada 10 visitas viraram contato.`;
}
