import { z } from "zod";
import { MAX_ADDON_GROUPS, checkAddonGroup, newAddonId, sameName, type AddonChoice, type AddonGroupData } from "@/lib/addons";
import { addonKey, plainAddonName } from "@/lib/addon-suspects";
import { MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, MAX_OPTION_PRICE } from "@/lib/cart";
import { centsToInput, parseMoney } from "@/lib/format";
import { normalize } from "@/lib/utils";

/**
 * Adicionais lidos da foto: o que a IA devolveu vira grupos editáveis (preço em texto, como nas linhas), sem repetir
 * entre fotos. Também compara com os grupos que a loja já tem. Regras puras: tela e servidor.
 */

export type PhotoChoice = { name: string; /** "3,00"; "0,00" = sem acréscimo; vazio = a foto não mostra, a loja confere */ price: string };
export type PhotoGroup = {
  key: string;
  name: string;
  min: number;
  /** MAX_OPTION_CHOICES = quantos quiser */
  max: number;
  choices: PhotoChoice[];
  /** a IA teve dúvida, ou o grupo não ficou em nenhum item: a loja confere */
  unsure: boolean;
};

/** grupos numa lista em conferência; ao salvar vale o limite da loja (MAX_ADDON_GROUPS) */
export const PHOTO_MAX_GROUPS = 100;
/** escolhas que a tela aceita receber num grupo; acima de MAX_OPTION_CHOICES ela pede para dividir */
const READ_CHOICES = 200;

const clean = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max).trim();
/** Preço do adicional em centavos: 0 = sem acréscimo; null = vazio ou não dá para entender */
export function choiceCents(text: string): number | null {
  const s = text.replace(/^\s*\+/, "").trim();
  if (!s) return null;
  if (/^(gr[aá]tis|inclus[oa]|sem (custo|acr[eé]scimo))$/i.test(s)) return 0;
  const v = parseMoney(s);
  return Number.isFinite(v) && v >= 0 && v <= MAX_OPTION_PRICE ? v : null;
}

/* ------------------------------ resposta da IA ------------------------------ */

const aiGroup = z.object({
  id: z.string().min(1),
  name: z.string().catch(""),
  min: z.number().catch(0),
  max: z.number().catch(0),
  choices: z.array(z.unknown()),
  unsure: z.boolean().catch(true),
});
const aiChoice = z.object({ name: z.string(), price: z.string().catch("") });

/** Igual para o cliente: nome, regra e escolhas com preço, em qualquer ordem */
export const contentKey = (g: Omit<PhotoGroup, "key" | "unsure">) =>
  JSON.stringify([normalize(g.name), g.min, Math.min(g.max, g.choices.length), g.choices.map((c) => `${normalize(c.name)}:${c.price}`).sort()]);

/** Um grupo como veio -> grupos limpos (mais de um quando a lista passa do que cabe); vazio = sem escolha nenhuma */
function cleanGroup(raw: z.infer<typeof aiGroup>): Omit<PhotoGroup, "key">[] {
  let unsure = raw.unsure;
  /** algum preço ou a regra não deu para entender: nada de supor "sem acréscimo" */
  let odd = false;
  const seen = new Map<string, string>();
  const choices: PhotoChoice[] = [];
  for (const it of raw.choices) {
    const c = aiChoice.safeParse(it);
    const name = c.success ? clean(plainAddonName(c.data.name), 60) : "";
    if (!c.success || !name) continue;
    const cents = choiceCents(c.data.price);
    const price = cents == null ? "" : centsToInput(cents);
    // tinha preço escrito, mas não deu para entender
    if (cents == null && c.data.price.trim()) unsure = odd = true;
    const before = seen.get(normalize(name));
    if (before === price) continue;
    // mesmo nome com dois preços: ficam os dois, e a tela aponta o repetido
    if (before != null) unsure = true;
    else seen.set(normalize(name), price);
    if (choices.length < READ_CHOICES) choices.push({ name, price });
  }
  if (!choices.length) return [];
  const whole = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);
  let [min, max] = [whole(raw.min), whole(raw.max)];
  if (min > choices.length || (max && min > max)) {
    unsure = odd = true;
    min = Math.min(min, choices.length);
    max = max && Math.max(min, max);
  }
  // "até 5" com 5 escolhas também é quantos quiser
  if (!max || (max >= choices.length && choices.length > 1 && min < choices.length)) max = MAX_OPTION_CHOICES;
  max = Math.min(max, MAX_OPTION_CHOICES);
  // escolha obrigatória sem preço nenhum ("sabores, R$ 9 cada"): já está no preço do item
  if (min > 0 && !odd && choices.every((c) => !c.price)) for (const c of choices) c.price = "0,00";
  const name = clean(raw.name, 40) || "Adicionais";
  // só a lista livre se divide sem mudar a regra; a outra fica inteira e a tela avisa que passou
  if (choices.length > MAX_OPTION_CHOICES && !min && max >= MAX_OPTION_CHOICES)
    return Array.from({ length: Math.ceil(choices.length / MAX_OPTION_CHOICES) }, (_, i) => ({
      name: i ? `${clean(name, 37)} ${i + 1}` : name, min, max, choices: choices.slice(i * MAX_OPTION_CHOICES, (i + 1) * MAX_OPTION_CHOICES), unsure,
    }));
  return [{ name, min, max, choices, unsure }];
}

/** Grupo solto da IA (conferência) -> grupos limpos, como na leitura */
export function readGroup(raw: unknown): Omit<PhotoGroup, "key">[] {
  const p = aiGroup.safeParse(raw);
  return p.success ? cleanGroup(p.data) : [];
}

/** Junta os grupos de cada foto. Os ids da IA só valem dentro da foto dela; grupo igual vira um só */
export function groupCollector() {
  const groups: PhotoGroup[] = [];
  const known = new Map<string, PhotoGroup>();
  let lost = false;
  return {
    groups,
    /** passou do limite de grupos: a tela avisa que a lista ficou incompleta */
    lost: () => lost,
    /** grupos de uma foto -> id da IA: chaves da lista */
    add(raw: unknown): Map<string, string[]> {
      const ids = new Map<string, string[]>();
      for (const it of Array.isArray(raw) ? raw : []) {
        const p = aiGroup.safeParse(it);
        if (!p.success) continue;
        const keys = cleanGroup(p.data).flatMap((g) => {
          const k = contentKey(g);
          const twin = known.get(k);
          if (twin) {
            twin.unsure ||= g.unsure;
            return [twin.key];
          }
          if (groups.length >= PHOTO_MAX_GROUPS) {
            lost = true;
            return [];
          }
          const made = { key: `g${groups.length}`, ...g };
          groups.push(made);
          known.set(k, made);
          return [made.key];
        });
        // o mesmo id em dois grupos diferentes: não dá para saber de qual o item fala, vale o primeiro
        if (keys.length && !ids.has(p.data.id)) ids.set(p.data.id, keys);
      }
      return ids;
    },
  };
}

/* ------------------------------ conferir na tela ------------------------------ */

/** problema que impede salvar a escolha, ou null */
export function choiceIssue(c: PhotoChoice): string | null {
  if (!c.name.trim()) return "Falta o nome";
  if (!c.price.trim()) return "Falta o preço";
  return choiceCents(c.price) == null ? "Preço inválido" : null;
}

/** problema que impede salvar o grupo, ou null */
export function groupIssue(g: Pick<PhotoGroup, "name" | "min" | "choices">): string | null {
  if (!g.name.trim()) return "Dê um nome ao grupo";
  if (!g.choices.length) return "Sem escolhas";
  if (g.choices.length > MAX_OPTION_CHOICES) return `Cabem ${MAX_OPTION_CHOICES} escolhas em cada grupo: tire ${g.choices.length - MAX_OPTION_CHOICES}`;
  const seen = new Set<string>();
  for (const c of g.choices) {
    const issue = choiceIssue(c);
    if (issue) return c.name.trim() ? `${issue} em “${c.name.trim()}”` : issue;
    if (seen.has(normalize(c.name))) return `“${c.name.trim()}” está repetido`;
    seen.add(normalize(c.name));
  }
  return g.min > g.choices.length ? `O cliente escolhe ${g.min}, mas só há ${g.choices.length}` : null;
}

/* ------------------------------ conferir no servidor ------------------------------ */

/** O que a tela manda de cada grupo ao salvar */
export type SentPhotoGroup = Pick<PhotoGroup, "key" | "name" | "min" | "max" | "choices"> & {
  /** resposta da pergunta (matchGroups, to: "ask"): o id do grupo da loja a atualizar, ou "new" para criar outro */
  into?: string;
  /** versão do grupo que a tela mostrou, com `into` = id */
  rev?: number;
  /** itens que a loja já tem e que também recebem o grupo (além das linhas da lista) */
  items?: string[];
};
export type PhotoAddons = {
  groups: SentPhotoGroup[];
  /** produtos soltos que a loja deixou marcados para sair (looseAddons) */
  remove?: string[];
  /** a loja já respondeu "sim" à pergunta de code CONFIRM */
  sure?: boolean;
};
export type CheckedPhotoGroup = Omit<AddonGroupData, "id"> & { key: string; into?: string; rev?: number; items: string[] };
export type CheckedPhotoAddons = { groups: CheckedPhotoGroup[]; remove: string[]; sure: boolean };

const drafted = z.object({ key: z.string(), name: z.string(), min: z.number(), max: z.number(), choices: z.array(z.object({ name: z.string(), price: z.string() })).max(READ_CHOICES), unsure: z.boolean().catch(true) });

/** Grupo do rascunho que o navegador mandou para a conferência: mesma limpeza da leitura, sem mexer na chave nem dividir */
export function draftGroup(raw: unknown): PhotoGroup | null {
  const p = drafted.safeParse(raw);
  if (!p.success) return null;
  const whole = (n: number) => Math.min(MAX_OPTION_CHOICES, Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)));
  const choices = p.data.choices.flatMap((c) => {
    const name = clean(c.name, 60);
    const cents = choiceCents(c.price);
    return name ? [{ name, price: cents == null ? "" : centsToInput(cents) }] : [];
  });
  return { key: p.data.key, name: clean(p.data.name, 40) || "Adicionais", min: whole(p.data.min), max: whole(p.data.max) || MAX_OPTION_CHOICES, choices, unsure: p.data.unsure };
}

const id = z.string().min(1).max(40);
const sentAddons = z.object({
  groups: z
    .array(
      z.object({
        key: id,
        name: z.string(),
        min: z.number(),
        max: z.number(),
        choices: z.array(z.object({ name: z.string(), price: z.string() })).max(READ_CHOICES),
        into: id.optional(),
        rev: z.number().optional(),
        items: z.array(id).max(5000).optional(),
      }),
    )
    .max(PHOTO_MAX_GROUPS),
  remove: z.array(id).max(5000).optional(),
  sure: z.boolean().optional(),
});

/** Confere de novo, no servidor, os grupos que o navegador mandou. Sem nada = lista sem adicionais (aba antiga) */
export function validatePhotoAddons(input: unknown): { ok: true; value: CheckedPhotoAddons } | { ok: false; message: string } {
  if (input == null) return { ok: true, value: { groups: [], remove: [], sure: false } };
  const p = sentAddons.safeParse(input);
  if (!p.success) return { ok: false, message: "Lista inválida. Leia as fotos de novo." };
  if (p.data.groups.length > MAX_ADDON_GROUPS) return { ok: false, message: `São até ${MAX_ADDON_GROUPS} grupos de adicionais por loja. Tire ${p.data.groups.length - MAX_ADDON_GROUPS}.` };
  const groups: CheckedPhotoGroup[] = [];
  const keys = new Set<string>();
  const targets = new Set<string>();
  for (const g of p.data.groups) {
    if (keys.has(g.key)) return { ok: false, message: "Lista inválida. Leia as fotos de novo." };
    keys.add(g.key);
    const issue = groupIssue(g);
    if (issue) return { ok: false, message: `Grupo “${clean(g.name, 40) || "sem nome"}”: ${issue}.` };
    const checked = checkAddonGroup({ ...g, choices: g.choices.map((c) => ({ name: c.name, price: choiceCents(c.price) })) });
    if (!checked.ok) return { ok: false, message: `Grupo “${clean(g.name, 40)}”: ${checked.message}` };
    if (g.into && g.into !== "new") {
      if (targets.has(g.into)) return { ok: false, message: `Dois grupos não podem atualizar o mesmo “${checked.value.name}”. Em um deles, escolha criar outro.` };
      targets.add(g.into);
    }
    groups.push({ key: g.key, ...checked.value, ...(g.into ? { into: g.into } : {}), ...(g.rev != null ? { rev: g.rev } : {}), items: g.items ?? [] });
  }
  return { ok: true, value: { groups, remove: p.data.remove ?? [], sure: p.data.sure === true } };
}

/* ------------------------------ os grupos que a loja já tem ------------------------------ */

type Priced = { name: string; /** centavos; null = sem preço */ price: number | null };
type ToMatch = { key: string; name: string; min: number; max: number; choices: readonly Priced[]; /** produtos da loja em que a lista usa o grupo */ items?: readonly string[] };
export type ShopGroup = AddonGroupData & { rev: number; productIds?: readonly string[] };
/** O que "atualizar o da loja" faria. `stay` = o que só a loja tem, e continua */
export type GroupChange = { prices: { name: string; from: number; to: number }[]; added: { name: string; price: number | null }[]; stay: string[] };
/** new = entra como novo; same = já existe, é reaproveitado; ask = mesmo nome com preço ou escolha nova: pergunte (into) */
export type GroupMatch = { to: "new" } | { to: "same"; id: string } | { to: "ask"; id: string; rev: number; change: GroupChange };

/** Linhas da tela no formato das comparações (matchGroups, looseAddons) */
export const pricedGroup = <G extends Pick<PhotoGroup, "choices">>(g: G) => ({ ...g, choices: g.choices.map((c) => ({ name: c.name, price: choiceCents(c.price) })) });

export function groupChange(shop: Pick<AddonGroupData, "choices">, read: { choices: readonly Priced[] }): GroupChange {
  const mine = new Map(shop.choices.map((c) => [addonKey(c.name), c]));
  const theirs = new Set(read.choices.map((c) => addonKey(c.name)));
  return {
    prices: read.choices.flatMap((c) => {
      const m = mine.get(addonKey(c.name));
      return m && c.price != null && c.price !== m.price ? [{ name: m.name, from: m.price, to: c.price }] : [];
    }),
    added: read.choices.filter((c) => !mine.has(addonKey(c.name))).map((c) => ({ name: c.name, price: c.price })),
    stay: shop.choices.filter((c) => !theirs.has(addonKey(c.name))).map((c) => c.name),
  };
}
export const noChange = (c: GroupChange) => !c.prices.length && !c.added.length;

/** O grupo da loja com os preços e as escolhas novas. Nome, regra, ordem, "acabou" e o que a foto não mostra ficam como a loja deixou */
export function updatedGroup(shop: AddonGroupData, read: { choices: readonly Priced[] }): AddonGroupData {
  const change = groupChange(shop, read);
  const to = new Map(change.prices.map((p) => [p.name, p.to]));
  const added = read.choices.filter((c) => change.added.some((a) => a.name === c.name)).map((c): AddonChoice => ({ ...c, id: newAddonId(), price: c.price ?? 0 }));
  return { ...shop, choices: [...shop.choices.map((c) => (to.has(c.name) ? { ...c, price: to.get(c.name)! } : c)), ...added] };
}

/**
 * Cada grupo da lista com o da loja que é o mesmo: mesmo nome e pelo menos metade das escolhas em comum ("Sabor" do
 * suco não é "Sabor" do milk-shake). Com dois candidatos ganha o que já está nos mesmos itens, depois o mais parecido;
 * cada grupo da loja serve a um só. `share` = quanto precisa ser comum (0 = basta o nome).
 */
export function matchGroups(read: readonly ToMatch[], shop: readonly ShopGroup[], share = 0.5): Map<string, GroupMatch> {
  const pairs = read.flatMap((r) =>
    shop.flatMap((g) => {
      if (!sameName(r.name, g.name)) return [];
      const change = groupChange(g, r);
      const common = r.choices.length - change.added.length;
      if (common / Math.max(r.choices.length, g.choices.length) < share) return [];
      const inItems = (g.productIds ?? []).filter((x) => r.items?.includes(x)).length;
      const rule = Number(r.min === g.min && Math.min(r.max, r.choices.length) === Math.min(g.max, g.choices.length));
      return [{ r, g, change, score: [inItems, common, -change.prices.length, -change.stay.length, rule] }];
    }),
  );
  pairs.sort((a, b) => a.score.reduce((d, n, i) => d || b.score[i] - n, 0));
  const out = new Map<string, GroupMatch>();
  const taken = new Set<string>();
  for (const { r, g, change } of pairs) {
    if (out.has(r.key) || taken.has(g.id)) continue;
    taken.add(g.id);
    out.set(r.key, noChange(change) ? { to: "same", id: g.id } : { to: "ask", id: g.id, rev: g.rev, change });
  }
  for (const r of read) if (!out.has(r.key)) out.set(r.key, { to: "new" });
  return out;
}

/** "Com Proteínas e Complementos", para a linha do produto; vazio = sem grupo */
export function withGroupsText(keys: readonly string[] | undefined, groups: readonly Pick<PhotoGroup, "key" | "name">[]): string {
  const names = [...new Set(groups.filter((g) => keys?.includes(g.key)).map((g) => g.name.trim()))];
  return names.length ? `Com ${names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0]}` : "";
}

export const TOO_MANY_GROUPS = `Cabem ${MAX_OPTION_GROUPS} grupos em cada item`;
