import { z } from "zod";
import { centsToInput, MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import type { ImportRow } from "@/lib/product-import";
import { isDrink } from "@/lib/home-shelves";
import { AMOUNT_MAX, MEASURE_UNITS, SERVES_MAX, UNIT, amountText, defaultMeasure, type MeasureUnit } from "@/lib/measure";
import { LEAD_DAYS_MAX } from "@/lib/made-to-order";
import { normalize } from "@/lib/utils";
import { PHOTO_MAX_GROUPS, draftGroup, groupCollector, type PhotoGroup } from "./groups";
import { DEFAULT_SECTION, withSection } from "./names";

/**
 * Linhas do cadastro por foto: o que a IA leu vira uma lista editável (preço em texto,
 * do jeito que o lojista digita) e, na confirmação, o servidor confere tudo de novo.
 */

export const PHOTO_MAX_ROWS = 300;
/** QUOTE = "sob consulta" escrito na foto: entra sem preço */
export type PhotoPriceType = "FIXED" | "FROM" | "QUOTE";
export type PhotoRow = {
  key: string;
  name: string;
  /** "12,90"; vazio quando a foto não mostra preço */
  price: string;
  priceType: PhotoPriceType;
  description: string;
  section: string;
  /** a IA não teve certeza da leitura: o lojista confere */
  unsure: boolean;
  /** grupos de adicionais que o item usa (PhotoGroup.key); rascunho antigo não tem */
  groups?: string[];
  /** "de 30 por 25": `price` é o 30 e aqui vai o 25 */
  promo?: string;
  /** serve quantas pessoas (por medida: 1 kg serve quantas) */
  serves?: number;
  /** vendido por medida: `price` é o de 1 kg, 100 g…; `min` = menor pedido, em milésimos da medida */
  measure?: { unit: MeasureUnit; min?: number };
  /** prazo de encomenda, em dias */
  leadDays?: number;
  /** a foto (ou outra foto) mostra também este preço: a loja escolhe */
  alt?: string;
  /** número da foto da página (LinkPhoto.n); só em leitura de link */
  photo?: number;
};
/** Leitura pronta para conferir */
export type PhotoList = { items: PhotoRow[]; groups: PhotoGroup[] };

const clean = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);
const cents = (s: string) => {
  const v = parseMoney(s);
  return Number.isFinite(v) && v > 0 && v <= MAX_MONEY_CENTS ? v : null;
};

/** campo torto não derruba o item. Sem preço nem seção escritos, a resposta foi cortada no meio dele: aí não vale */
const aiItem = z.object({
  name: z.string().catch(""),
  price: z.union([z.string(), z.number().transform(String)]),
  priceType: z.string().toUpperCase().pipe(z.enum(["FIXED", "FROM", "QUOTE", "NONE"])).catch("FIXED"),
  description: z.string().catch(""),
  section: z.string(),
  unsure: z.boolean().catch(true),
  groups: z.array(z.string()).catch([]),
  promo: z.string().optional().catch(undefined),
  serves: z.number().optional().catch(undefined),
  unit: z.enum(MEASURE_UNITS).optional().catch(undefined),
  minimum: z.string().optional().catch(undefined),
  leadDays: z.number().optional().catch(undefined),
  photo: z.number().optional().catch(undefined),
});

const between = (v: number | undefined, max: number) => (v != null && Number.isInteger(v) && v >= 1 && v <= max ? v : undefined);
export const cleanServes = (v: number | undefined) => between(v, SERVES_MAX);
export const cleanLead = (v: number | undefined) => between(v, LEAD_DAYS_MAX);
const cleanPhoto = (v: number | undefined) => between(v, 999);

/** "500 g", "1 kg", "2" -> milésimos da medida; undefined = não dá para saber */
export function readMinimum(unit: MeasureUnit, text: string): number | undefined {
  const m = /^\D*(\d{1,6}(?:[.,]\d{1,3})?)\s*(kg|quilos?|gramas?|gr?|ml|litros?|l)?\b/i.exec(text);
  if (!m) return undefined;
  const v = Number(m[1].replace(",", "."));
  const word = (m[2] ?? "").toLowerCase();
  const small = /^(g|ml)/.test(word);
  const grams = unit === "kg" || unit === "100g";
  if (word && (word.startsWith("k") || word.startsWith("q") || word.startsWith("g") ? !grams : unit !== "l")) return undefined;
  // sem a palavra, em "100 g" o número é de gramas
  const milli = Math.round(unit === "100g" ? (word && !small ? v * 10_000 : v * 10) : small ? v : v * 1000);
  return milli >= 1 && milli <= AMOUNT_MAX ? milli : undefined;
}

/** junta um detalhe que o app não guarda em campo próprio, sem repetir */
const describe = (description: string, more: string) => (normalize(description).includes(normalize(more)) ? description : [description, more].filter(Boolean).join(description.endsWith(".") ? " " : ". ").slice(0, 400));

/** Um item como a IA devolveu -> linha limpa, sem chave nem grupos; null = sem sentido */
export function cleanRow(it: unknown, noSection = DEFAULT_SECTION): { row: Omit<PhotoRow, "key" | "groups">; ids: string[] } | null {
  const p = aiItem.safeParse(it);
  if (!p.success) return null;
  const d = p.data;
  const name = clean(d.name, 80);
  const none = d.priceType === "NONE" || d.priceType === "QUOTE";
  let value = none ? null : cents(d.price);
  let promo = none ? null : cents(d.promo ?? "");
  // nome cortado na foto, com preço: a linha fica, e a tela pede o nome antes de salvar
  if (name.length < 2 && value == null && promo == null) return null;
  // tinha preço escrito, mas não deu para entender
  let unsure = d.unsure || name.length < 2 || (!none && value == null);
  if (promo != null && value == null) [value, promo] = [promo, null];
  // "de 25 por 30": lidos ao contrário
  if (promo != null && promo > value!) [value, promo, unsure] = [promo, value, true];
  const min = d.unit && d.minimum ? readMinimum(d.unit, d.minimum) : undefined;
  let description = d.description.trim().slice(0, 400);
  if (d.minimum?.trim() && min == null) description = describe(description, `Pedido mínimo: ${clean(d.minimum, 40)}`);
  const [serves, leadDays, photo] = [cleanServes(d.serves), cleanLead(d.leadDays), cleanPhoto(d.photo)];
  return {
    row: {
      name,
      price: value == null ? "" : centsToInput(value),
      priceType: d.priceType === "FROM" || d.priceType === "QUOTE" ? d.priceType : "FIXED",
      description,
      section: clean(d.section, 40) || noSection,
      unsure,
      ...(promo != null && promo !== value ? { promo: centsToInput(promo) } : {}),
      ...(serves ? { serves } : {}),
      ...(d.unit ? { measure: { unit: d.unit, ...(min ? { min } : {}) } } : {}),
      ...(leadDays ? { leadDays } : {}),
      ...(photo ? { photo } : {}),
    },
    ids: d.groups,
  };
}

/**
 * O mesmo item lido duas vezes: fica o primeiro, com o que só o outro tinha. Preço diferente vai para `alt`, e a loja
 * escolhe. null = seria o terceiro preço, que se perderia
 */
export function joinTwin(keep: PhotoRow, other: PhotoRow): PhotoRow | null {
  const [price = "", alt, more] = new Set([keep.price, keep.alt, other.price === keep.promo ? "" : other.price, other.alt].filter((p): p is string => Boolean(p)));
  if (more) return null;
  const { alt: _alt, ...rest } = keep;
  void _alt;
  const promo = keep.promo || (price === other.price ? other.promo : undefined);
  const measure = keep.measure ?? (price === other.price ? other.measure : undefined);
  const [serves, leadDays, photo] = [keep.serves ?? other.serves, keep.leadDays ?? other.leadDays, keep.photo ?? other.photo];
  const groups = [...new Set([...(keep.groups ?? []), ...(other.groups ?? [])])];
  return {
    ...rest,
    price,
    priceType: keep.price || !other.price ? keep.priceType : other.priceType,
    description: keep.description || other.description,
    unsure: keep.unsure || alt != null || (!other.price && other.unsure) || (keep.priceType === "QUOTE") !== (other.priceType === "QUOTE"),
    ...(promo ? { promo } : {}),
    ...(serves ? { serves } : {}),
    ...(measure ? { measure } : {}),
    ...(leadDays ? { leadDays } : {}),
    ...(groups.length ? { groups } : {}),
    ...(alt ? { alt } : {}),
    ...(photo ? { photo } : {}),
  };
}

/** quadro que repete itens do cardápio */
const HIGHLIGHT = /^((os|as|nossos|nossas) )?(mais (pedid|vendid)|destaque|promoc|sugest|novidade|queridinh|campe)/;

/** resposta da ferramenta (lista de produtos) -> linhas editáveis; itens sem sentido saem. `noSection`: ver importSection */
export function cleanPhotoItems(raw: unknown, noSection = DEFAULT_SECTION): PhotoRow[] {
  return cleanRows((Array.isArray(raw) ? raw : []).map((it) => ({ it, photo: 0 })), noSection).rows;
}

/** `ids`: id de grupo da IA -> chaves da lista (os ids só valem dentro da foto de onde a linha veio). `over`: passou do limite de linhas */
function cleanRows(raw: readonly { it: unknown; photo: number; ids?: ReadonlyMap<string, string[]> }[], noSection: string): { rows: PhotoRow[]; over: boolean } {
  /** nome normalizado -> seção normalizada */
  const seen = new Map<string, string>();
  /** nome normalizado -> posição na lista e foto de onde veio com dúvida (-1 = sem dúvida) */
  const byKey = new Map<string, { at: number; doubt: number }>();
  const rows: PhotoRow[] = [];
  for (const { it, photo, ids } of raw) {
    const read = cleanRow(it, noSection);
    if (!read) continue;
    const { section } = read.row;
    let { name } = read.row;
    const groups = [...new Set(read.ids.flatMap((id) => ids?.get(id) ?? []))];
    // cita um grupo que não veio: conferir
    let unsure = read.row.unsure || (ids != null && read.ids.some((id) => !ids.has(id)));
    const row = (): PhotoRow => ({ key: `r${rows.length}`, ...read.row, name, unsure, ...(groups.length ? { groups } : {}) });
    // mesmo nome em outra seção (Calabresa da pizza e da esfiha) é outro produto: leva a seção no nome
    const first = seen.get(normalize(name));
    if (normalize(name) && first != null && first !== normalize(section)) {
      name = withSection(name, section);
      // o quadro "Mais pedidos" costuma repetir o item: a loja olha
      unsure ||= HIGHLIGHT.test(normalize(section)) || HIGHLIGHT.test(first);
    }
    const twin = byKey.get(normalize(name));
    if (twin && normalize(name)) {
      // nomes cortados na mesma foto ("Pastel", "Pastel") são linhas diferentes
      const joined = unsure && twin.doubt === photo ? null : joinTwin(rows[twin.at], row());
      if (joined) {
        rows[twin.at] = joined;
        continue;
      }
      let n = 2;
      while (byKey.has(normalize(`${name} ${n}`))) n++;
      name = `${name.slice(0, 76)} ${n}`;
      unsure = true;
    }
    if (rows.length >= PHOTO_MAX_ROWS) return { rows, over: true };
    const key = normalize(name);
    seen.set(key, normalize(section));
    byKey.set(key, { at: rows.length, doubt: unsure ? photo : -1 });
    rows.push(row());
  }
  return { rows, over: false };
}

const isZero = (v: unknown) => typeof v === "string" && /\d/.test(v) && parseMoney(v) === 0;
/** Foto em que quase todo produto veio por 0 (ordem escondida nela, ou leitura ruim): o 0 dos adicionais também não vale */
function doubtZeros(raw: unknown, groups: unknown): unknown {
  const zero = (Array.isArray(raw) ? raw : []).filter((it) => it?.priceType !== "NONE" && isZero(it?.price)).length;
  if (zero < 2 || zero <= (raw as unknown[]).length / 2 || !Array.isArray(groups)) return groups;
  return groups.map((g) => (Array.isArray(g?.choices) ? { ...g, choices: g.choices.map((c: { price?: unknown } | null) => (isZero(c?.price) ? { ...c, price: "?" } : c)) } : g));
}

/** respostas da ferramenta, uma por foto -> linhas e grupos de adicionais. `lost`: passou do limite de linhas ou de grupos */
export function cleanPhotoReading(answers: readonly { raw: unknown; groups?: unknown }[], noSection = DEFAULT_SECTION): PhotoList & { lost: boolean } {
  const all = groupCollector();
  const { rows: items, over } = cleanRows(
    answers.flatMap((a, photo) => {
      const ids = all.add(doubtZeros(a.raw, a.groups));
      return (Array.isArray(a.raw) ? a.raw : []).map((it) => ({ it, photo, ids }));
    }),
    noSection,
  );
  for (const g of all.groups) {
    const users = items.filter((r) => r.groups?.includes(g.key));
    // adicional geral, sem dono certo: nunca sobra para a bebida. Grupo que é mais de bebida ("leite condensado") fica
    const drinks = users.filter(isDrink);
    if (g.unsure && drinks.length * 2 <= users.length) for (const r of drinks) dropGroup(r, g.key);
    if (!users.length) g.unsure = true;
  }
  return { items, groups: all.groups, lost: all.lost() || over };
}

function dropGroup(row: PhotoRow, key: string) {
  row.groups = row.groups?.filter((k) => k !== key);
  if (!row.groups?.length) delete row.groups;
}

const extraFields = {
  promo: z.string().optional(),
  serves: z.number().optional().catch(undefined),
  measure: z.object({ unit: z.enum(MEASURE_UNITS), min: z.number().int().min(1).max(AMOUNT_MAX).optional().catch(undefined) }).optional().catch(undefined),
  leadDays: z.number().optional().catch(undefined),
};

/* ------------------------------ rascunho que volta para a conferência ------------------------------ */

const draftKey = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const draftRow = z.object({
  key: draftKey,
  name: z.string().max(5000),
  price: z.string().max(100),
  priceType: z.enum(["FIXED", "FROM", "QUOTE"]),
  description: z.string().max(5000),
  section: z.string().max(1000),
  unsure: z.boolean().catch(true),
  groups: z.array(draftKey).max(PHOTO_MAX_GROUPS).optional(),
  alt: z.string().max(100).optional(),
  photo: z.number().optional().catch(undefined),
  ...extraFields,
});
const sentDraft = z.object({ items: z.array(draftRow).max(PHOTO_MAX_ROWS), groups: z.array(z.unknown()).max(PHOTO_MAX_GROUPS) });

/** O rascunho que o navegador mandou, limpo como a leitura; as chaves ficam. null = estragado */
export function cleanDraft(input: unknown, noSection = DEFAULT_SECTION): PhotoList | null {
  const p = sentDraft.safeParse(input);
  if (!p.success || !(p.data.items.length || p.data.groups.length)) return null;
  const groups: PhotoGroup[] = [];
  for (const raw of p.data.groups) {
    const g = draftGroup(raw);
    if (!g || !draftKey.safeParse(g.key).success) return null;
    groups.push(g);
  }
  const known = new Set(groups.map((g) => g.key));
  const keys = [...known, ...p.data.items.map((r) => r.key)];
  if (new Set(keys).size !== p.data.groups.length + p.data.items.length) return null;
  const text = (s: string | undefined) => (s && cents(s) != null ? centsToInput(cents(s)) : "");
  return {
    items: p.data.items.map((r) => {
      const price = text(r.price);
      const own = [...new Set(r.groups?.filter((g) => known.has(g)))];
      const [serves, leadDays, promo, alt, photo] = [cleanServes(r.serves), cleanLead(r.leadDays), text(r.promo), text(r.alt), cleanPhoto(r.photo)];
      return {
        key: r.key,
        // campo apagado enquanto a pessoa digita: a linha continua, para ela terminar
        name: clean(r.name, 80),
        price,
        priceType: r.priceType,
        description: r.description.trim().slice(0, 400),
        section: clean(r.section, 40) || noSection,
        unsure: r.unsure || (!price && Boolean(r.price.trim())),
        ...(own.length ? { groups: own } : {}),
        ...(promo ? { promo } : {}),
        ...(serves ? { serves } : {}),
        ...(r.measure ? { measure: r.measure } : {}),
        ...(leadDays ? { leadDays } : {}),
        ...(alt ? { alt } : {}),
        ...(photo ? { photo } : {}),
      };
    }),
    groups,
  };
}

/* ------------------------------ salvar ------------------------------ */

const sentRows = z
  .array(
    z.object({
      name: z.string(),
      price: z.string(),
      priceType: z.enum(["FIXED", "FROM", "QUOTE"]),
      description: z.string(),
      section: z.string(),
      groups: z.array(z.string()).max(200).optional(),
      ...extraFields,
    }),
  )
  .max(PHOTO_MAX_ROWS * 2);

/** linha conferida, com os grupos que ela usa */
export type PhotoImportRow = ImportRow & { groups?: string[] };

/** O que este tipo de loja guarda em campo próprio; o que ela não usa vai para a descrição */
export type PhotoFields = { serves: boolean; lead: boolean };

/** confere de novo, no servidor, a lista que o navegador mandou para salvar */
export function validatePhotoRows(input: unknown, noSection = DEFAULT_SECTION, can: PhotoFields = { serves: true, lead: true }): { ok: true; rows: PhotoImportRow[] } | { ok: false; message: string } {
  const p = sentRows.safeParse(input);
  if (!p.success) return { ok: false, message: "Lista inválida. Leia as fotos de novo." };
  if (!p.data.length) return { ok: false, message: "Nenhum produto para salvar." };
  if (p.data.length > PHOTO_MAX_ROWS) return { ok: false, message: `Salve no máximo ${PHOTO_MAX_ROWS} produtos por vez.` };
  const seen = new Map<string, number>();
  const rows: PhotoImportRow[] = [];
  for (const r of p.data) {
    const name = clean(r.name, 80);
    if (name.length < 2) return { ok: false, message: `“${name || "sem nome"}”: nome curto demais.` };
    const quote = r.priceType === "QUOTE";
    const price = quote ? 0 : cents(r.price);
    if (price == null) {
      const v = parseMoney(r.price);
      return {
        ok: false,
        message: Number.isFinite(v) && v > MAX_MONEY_CENTS ? `“${name}”: preço alto demais.` : `“${name}”: falta o preço.`,
      };
    }
    const section = clean(r.section, 40) || noSection;
    // o mesmo nome em outra seção pode ser outro produto: a gravação decide
    const key = `${normalize(name)}|${normalize(section)}`;
    if (seen.has(key) && seen.get(key) !== price) return { ok: false, message: `“${name}” aparece duas vezes com preços diferentes. Troque o nome de um ou tire o que não vale.` };
    if (seen.has(key)) continue;
    seen.set(key, price);
    const promo = quote || !r.promo?.trim() ? null : cents(r.promo);
    if (!quote && r.promo?.trim() && (promo == null || promo >= price)) return { ok: false, message: `“${name}”: a promoção precisa ser menor que o preço.` };
    const extra = extraColumns(r, can);
    rows.push({
      line: rows.length + 1,
      name,
      price,
      promoPrice: promo,
      promoGiven: promo != null,
      section,
      priceType: r.priceType,
      ...extra,
      ...(r.groups?.length ? { groups: [...new Set(r.groups)] } : {}),
    });
  }
  return { ok: true, rows };
}

/** Pessoas, medida e prazo nas colunas do produto. O que não cabe junto (as mesmas regras do cadastro) fica escrito na descrição */
function extraColumns(r: Pick<PhotoRow, "description" | "priceType" | "serves" | "measure" | "leadDays">, can: PhotoFields): Pick<ImportRow, "description" | "serves" | "measure" | "leadDays"> {
  let description = r.description.trim().slice(0, 400);
  const [serves, lead] = [cleanServes(r.serves), cleanLead(r.leadDays)];
  const out: Pick<ImportRow, "serves" | "measure" | "leadDays"> = {};
  // "a partir de R$ 60 o kg" não fecha conta por peso: a loja combina o valor
  if (r.measure && r.priceType === "FIXED") {
    const m = defaultMeasure(r.measure.unit);
    out.measure = { ...m, min: r.measure.min ?? m.min, ...(serves ? { serves } : {}) };
  } else if (r.measure) description = describe(description, `Preço: ${UNIT[r.measure.unit].price}${r.measure.min ? `, mínimo ${amountText(r.measure.unit, r.measure.min)}` : ""}`);
  if (serves && !out.measure) {
    if (can.serves && r.priceType !== "QUOTE") out.serves = serves;
    else description = describe(description, serves === 1 ? "Serve 1 pessoa" : `Serve até ${serves} pessoas`);
  }
  if (lead) {
    if (can.lead) out.leadDays = lead;
    else description = describe(description, `Prazo: ${lead} ${lead === 1 ? "dia" : "dias"}`);
  }
  return { description, ...out };
}
