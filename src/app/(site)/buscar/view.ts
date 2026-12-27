import { NO_FILTERS, TOGGLE_KEYS, writeFilters, type DiscoveryFilters, type ToggleKey } from "@/components/site/discovery/filters";
import { parseIntents, withoutFilterWords } from "@/lib/search-text";
import { SERVED_CITIES, type ServedCity } from "@/lib/served-cities";
import { withoutCity } from "@/lib/store-request";

/* Links e textos da página de busca, sem banco nem tela (testes: tests/unit/search-view.test.ts) */

export type Tab = "lojas" | "produtos";
export type Params = DiscoveryFilters & { q: string; categoria: string | null; aba: Tab };

export function hrefWith(p: Params, patch: Partial<Params>) {
  const n = { ...p, ...patch };
  const qs = new URLSearchParams();
  if (n.q) qs.set("q", n.q);
  if (n.categoria) qs.set("categoria", n.categoria);
  writeFilters(qs, n);
  if (n.aba !== "lojas") qs.set("aba", n.aba);
  const s = qs.toString();
  return `/buscar${s ? `?${s}` : ""}`;
}

/** Filtros que a pessoa escreveu ("pizza aberta agora com cupom"): valem sem estar no endereço */
export function typedFilters(q: string) {
  const { intents } = parseIntents(q);
  return { aberto: intents.open, entrega: intents.delivery, cupom: intents.coupon };
}

/**
 * Link de um chip. Filtro que veio do texto só desliga tirando a palavra de lá; os outros que estavam
 * escritos viram parâmetro, para continuarem ligados. `searched`: o texto que a busca usou (pode ter sido corrigido).
 */
export function filterHref(p: Params, patch: Partial<DiscoveryFilters>, searched = p.q) {
  const typed = typedFilters(searched);
  const off = (["aberto", "entrega", "cupom"] as const).some((k) => typed[k] && patch[k] === false);
  if (!off) return hrefWith(p, patch);
  const on = { aberto: p.aberto || typed.aberto, entrega: p.entrega || typed.entrega, cupom: p.cupom || typed.cupom };
  return hrefWith({ ...p, ...on, q: withoutFilterWords(searched) }, patch);
}

/** A mesma busca sem filtro nenhum: nem os da tela, nem os escritos */
export const clearHref = (p: Params) => hrefWith(p, { ...NO_FILTERS, categoria: null, q: withoutFilterWords(p.q) });

/** o filtro no título e na explicação, quando é ele sozinho que tira as lojas da tela */
const FILTER_TEXT: Record<ToggleKey, [title: string, why: string]> = {
  aberto: ["aberta agora", "nenhuma está aberta neste momento"],
  cupom: ["com cupom", "nenhuma está com cupom neste momento"],
  entrega: ["com entrega", "nenhuma faz entrega"],
  gratis: ["com entrega grátis", "nenhuma tem entrega grátis"],
  retirada: ["para retirar", "nenhuma deixa retirar no local"],
  verificadas: ["verificada", "nenhuma é verificada"],
};

export const shortTerm = (q: string) => (q.length > 28 ? `${q.slice(0, 27).trimEnd()}…` : q);

export type EmptyView = {
  title: string;
  description: string;
  /** a cidade ainda não tem loja: no lugar dos filtros vai o caminho para `jump` e para o cadastro */
  emptyCity: boolean;
  jump: ServedCity | null;
  /** botão para ver as lojas que existem e o filtro escondeu */
  see: { label: string; href: string } | null;
  /** botão "Limpar filtros" */
  clear: boolean;
};

/** "loja de roupa", "quero uma pizza" → "roupa", "pizza": o texto da tela já diz "lojas de" */
const bareTerm = (t: string) => t.replace(/^(?:(?:quero|queria|preciso|procuro|busco)\s+(?:de\s+)?(?:uma?\s+)?)?(?:lojas?\s+(?:de|da|do)\s+)?/i, "") || t;

/** Nenhuma loja na tela: por quê, e para onde a pessoa pode ir */
export function emptyView(i: {
  p: Params;
  /** a busca diz o que a pessoa procura (não é só "lojas", "aberto agora") */
  hasTerms: boolean;
  /** cidade do app */
  city: ServedCity;
  /** outra cidade escrita na busca: é dela que o texto fala */
  elsewhere: ServedCity | null;
  /** lá aparece loja do tipo procurado nesta mesma busca, com os filtros escritos */
  thereNow: boolean;
  /** sem os filtros, existe loja do tipo procurado */
  fit: boolean;
  /** sem os filtros, aparece alguma loja, mesmo que só parecida */
  found: boolean;
  hasCategories: boolean;
  didYouMean: boolean;
}): EmptyView {
  const { p, city, elsewhere } = i;
  const typed: Partial<Record<ToggleKey, boolean>> = typedFilters(p.q);
  const chosen = TOGGLE_KEYS.some((k) => p[k]) || Boolean(p.categoria);
  const on = TOGGLE_KEYS.filter((k) => p[k] || typed[k]);
  const filtered = chosen || on.length > 0;
  const [which, why] = on.length === 1 && !p.categoria ? FILTER_TEXT[on[0]] : ["com esses filtros", "nenhuma passa em todos os filtros"];
  const view = { emptyCity: false, jump: null, see: null, clear: false };

  if (!i.hasTerms && !filtered) {
    const jump = elsewhere ?? SERVED_CITIES.find((c) => c.slug !== city.slug) ?? null;
    return {
      ...view,
      emptyCity: true,
      jump,
      title: `Ainda não temos lojas em ${city.name}`,
      description: `O Vitraa está chegando em ${city.name}.${jump ? ` Enquanto isso, veja as lojas de ${jump.name}.` : ""} Tem um comércio aqui? O cadastro é grátis.`,
    };
  }
  if (!i.hasTerms)
    return { ...view, clear: true, title: `Nenhuma loja ${which}`, description: "Tente sem os filtros para ver todas as lojas da cidade." };

  const text = withoutFilterWords(p.q);
  const term = bareTerm(withoutCity(text, elsewhere ?? city));
  const what = `“${shortTerm(term)}”`;
  if (elsewhere && i.thereNow)
    return {
      ...view,
      title: `Nenhuma loja de ${what} ${filtered ? `${which} ` : ""}em ${city.name}`,
      description: `Em ${elsewhere.name} tem. Toque em “Ver lojas de ${elsewhere.name}”, no aviso acima.`,
    };
  if (i.fit && filtered)
    return {
      ...view,
      title: `Nenhuma loja de ${what} ${which}${elsewhere ? ` em ${elsewhere.name}` : ""}`,
      description: `Já temos lojas assim, mas ${why}.`,
      // com outra cidade escrita, o aviso do topo já leva até lá
      see: elsewhere
        ? null
        : { label: term.length > 20 ? "Ver essas lojas" : `Ver lojas de ${term}`, href: hrefWith(p, { ...NO_FILTERS, categoria: null, aba: "lojas", q: text }) },
    };
  return {
    ...view,
    clear: chosen,
    title: `Ainda não temos ${what} ${elsewhere ? `em ${elsewhere.name}` : "por aqui"}`,
    description: i.didYouMean
      ? `Pode ser só a grafia. Toque na sugestão abaixo${i.hasCategories ? " ou veja as categorias" : ""}.`
      : chosen && i.found
        ? "Sem os filtros aparecem outras lojas que podem ajudar."
        : `Estamos trazendo mais lojas para o app.${i.hasCategories ? " Enquanto isso, veja o que já tem nas categorias abaixo." : ""}`,
  };
}
