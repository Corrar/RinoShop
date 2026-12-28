import { normalize } from "./utils";

/**
 * Ordem do cardápio. Não existe tabela de seções: a seção é um texto no produto e a ordem é um
 * número só (`sortOrder`) por loja. A vitrine percorre os produtos por esse número e abre cada
 * seção na primeira vez que ela aparece, então numerar os produtos em sequência, seção por
 * seção, define de uma vez a ordem das seções e a dos produtos dentro delas.
 */

export const NO_SECTION = "Outros";

export function sectionOf(p: { section?: string | null }): string {
  return p.section?.trim() || NO_SECTION;
}

/** Agrupa por seção na ordem da vitrine (seção do produto de menor `sortOrder` primeiro) */
export function groupBySection<T extends { section?: string | null; sortOrder: number }>(products: T[]): { section: string; items: T[] }[] {
  const sorted = products.map((p, i) => ({ p, i })).sort((a, b) => a.p.sortOrder - b.p.sortOrder || a.i - b.i);
  const map = new Map<string, T[]>();
  for (const { p } of sorted) {
    const key = sectionOf(p);
    const list = map.get(key);
    if (list) list.push(p);
    else map.set(key, [p]);
  }
  return [...map.entries()].map(([section, items]) => ({ section, items }));
}

/**
 * Numeração nova a partir da ordem escolhida na tela (ids em sequência). Só entram produtos da
 * loja (`current`); cada seção fica inteira no lugar em que apareceu primeiro; os produtos que não
 * vieram (criados em outra aba) vão para o fim da própria seção, e seção nova para o fim do cardápio.
 */
export function renumber<T extends { id: string; section?: string | null; sortOrder: number }>(current: T[], wanted: string[]): { id: string; sortOrder: number }[] {
  const byId = new Map(current.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const picked: T[] = [];
  for (const id of wanted) {
    const p = byId.get(id);
    if (!p || seen.has(id)) continue;
    seen.add(id);
    picked.push(p);
  }
  const rest = current.filter((p) => !seen.has(p.id)).sort((a, b) => a.sortOrder - b.sortOrder);
  // posição na lista vira a ordem provisória; groupBySection junta cada seção onde ela começou
  const ordered = [...picked, ...rest].map((p, i) => ({ id: p.id, section: p.section, sortOrder: i }));
  return groupBySection(ordered)
    .flatMap((s) => s.items)
    .map((p, i) => ({ id: p.id, sortOrder: i }));
}

/**
 * Produtos que ficam fora da loja pelo limite do plano (a vitrine pega os N primeiros pela
 * ordem gravada, `sortOrder`). Sem mudanças na tela vale a ordem gravada (`raw`), que pode
 * intercalar seções; depois de mexer, vale a ordem da tela (`shown`), que é a que será gravada.
 */
export function hiddenByPlan({ raw, shown, limit, dirty }: { raw: string[]; shown: string[]; limit: number | null; dirty: boolean }): Set<string> {
  if (limit == null) return new Set();
  return new Set((dirty ? shown : raw).slice(limit));
}

/** mesmo limite do formulário do produto */
export const SECTION_MAX = 40;

/** Nome de seção limpo (espaços sobrando, até 40 caracteres); vazio = inválido */
export function cleanSectionName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim().slice(0, SECTION_MAX).trim();
  return s || null;
}

/**
 * Renomeia uma seção na tela de organizar. Se o nome novo já é de outra seção, as duas viram
 * uma só, no lugar da que já existia (os produtos da renomeada vão para o fim dela).
 */
export function renameSection<G extends { section: string; items: unknown[] }>(groups: G[], from: string, to: string): G[] {
  const name = cleanSectionName(to);
  if (!name || name === from) return groups;
  const source = groups.find((g) => g.section === from);
  if (!source) return groups;
  const target = groups.find((g) => g.section === name);
  if (!target) return groups.map((g) => (g === source ? { ...g, section: name } : g));
  return groups.filter((g) => g !== source).map((g) => (g === target ? { ...g, items: [...g.items, ...source.items] } : g));
}

/** produtos que trocaram de seção entre duas versões da tela: { id: seção nova } */
export function sectionChanges(before: { section: string; items: { id: string }[] }[], after: { section: string; items: { id: string }[] }[]): Record<string, string> {
  const was = new Map(before.flatMap((g) => g.items.map((i) => [i.id, g.section] as const)));
  const out: Record<string, string> = {};
  for (const g of after) for (const i of g.items) if (was.get(i.id) !== g.section) out[i.id] = g.section;
  return out;
}

/**
 * Seção nova na tela de organizar: entra vazia, no começo ou no fim. Ela só fica gravada quando
 * receber produtos (não existe tabela de seções). Nome vazio ou de seção que já existe: nada muda.
 */
export function addSection<G extends { section: string; items: unknown[] }>(groups: G[], name: string, at: "start" | "end"): G[] {
  const clean = cleanSectionName(name);
  if (!clean || groups.some((g) => g.section === clean)) return groups;
  const fresh = { section: clean, items: [] } as unknown as G;
  return at === "start" ? [fresh, ...groups] : [...groups, fresh];
}

/**
 * Leva produtos para outra seção (no fim dela, na ordem em que estavam na tela). A seção que
 * ficar vazia continua na tela, para o lojista ver o que aconteceu; ao salvar ela some sozinha.
 */
export function moveItems<I extends { id: string }, G extends { section: string; items: I[] }>(groups: G[], ids: string[], to: string): G[] {
  if (!groups.some((g) => g.section === to)) return groups;
  const wanted = new Set(ids);
  const moving = groups.flatMap((g) => (g.section === to ? [] : g.items.filter((i) => wanted.has(i.id))));
  if (!moving.length) return groups;
  return groups.map((g) =>
    g.section === to ? { ...g, items: [...g.items, ...moving] } : { ...g, items: g.items.filter((i) => !wanted.has(i.id)) },
  );
}

/** Tira da tela uma seção sem produtos (seção com produto não se apaga por aqui) */
export function removeEmptySection<G extends { section: string; items: unknown[] }>(groups: G[], name: string): G[] {
  return groups.some((g) => g.section === name && g.items.length === 0) ? groups.filter((g) => g.section !== name) : groups;
}

const sectionKey = (s: string) => normalize(s.trim());

/**
 * Seções da promoção depois de mexer no cardápio (null = nada muda). A promoção acompanha a seção quando TODOS os
 * produtos dela foram para um nome só, e esse nome não traz item de fora: o desconto nunca passa a valer para algo
 * que a loja não escolheu.
 */
export function followRenamedSections(sections: readonly string[], products: readonly { before: string; after: string }[]): string[] | null {
  const mine = new Set(sections.map(sectionKey));
  const next = sections.map((s) => {
    const was = products.filter((p) => sectionKey(p.before) === sectionKey(s));
    const to = was[0]?.after.trim();
    if (!to || was.some((p) => sectionKey(p.after) !== sectionKey(to))) return s;
    return products.every((p) => sectionKey(p.after) !== sectionKey(to) || mine.has(sectionKey(p.before))) ? to : s;
  });
  const out = next.filter((s, i) => next.findIndex((x) => sectionKey(x) === sectionKey(s)) === i);
  return out.length !== sections.length || out.some((s, i) => s !== sections[i]) ? out : null;
}
