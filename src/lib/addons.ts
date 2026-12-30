import { MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, cleanOptionMinutes, isOptionId, oldIds, parseOptionGroups, wasOf, type GoneChoice, type OptionChoice, type OptionGroup } from "./cart";
import { optionPriceError } from "./option-check";
import { cleanPriceType, requiredExtra } from "./price-type";

/* ==========================================================================
   Adicionais da loja: um grupo ("Adicionais": Bacon, Cheddar…) cadastrado uma
   vez e usado em vários itens. O item guarda uma cópia em Product.options, com
   `lib` = id do grupo; quem reescreve as cópias é lib/addons-server.ts. Assim
   vitrine, sacola, busca, combo e pedido continuam lendo só o produto.
   Regras puras: servem na tela e no servidor.
   ========================================================================== */

/** grupos de adicionais por loja */
export const MAX_ADDON_GROUPS = 40;

export type AddonChoice = Pick<OptionChoice, "id" | "name" | "price" | "minutes" | "off">;
/** O conteúdo de um grupo da loja. `max` é o que a loja escolheu, mesmo que hoje existam menos escolhas */
export type AddonGroupData = { id: string; name: string; min: number; max: number; choices: AddonChoice[] };

/** id curto, sem "_" (as escolhas do combo e da medida usam prefixo com ele) */
export const newAddonId = () => Array.from(crypto.getRandomValues(new Uint8Array(14)), (b) => (b % 36).toString(36)).join("");

const squash = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
const listOf = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

/* ------------------------------ o que o cliente vê ------------------------------ */

const left = (g: Pick<OptionGroup, "choices">) => g.choices.filter((c) => !c.off);

/** Grupos obrigatórios que ficaram sem escolha suficiente: com um deles o item não pode ser pedido */
export const shortGroups = (groups: readonly OptionGroup[]) => groups.filter((g) => g.min > 0 && left(g).length < g.min);

/**
 * As opções como o cliente vê: sem o que acabou e com o máximo ajustado ao que sobrou. É o ÚNICO lugar que tira as
 * escolhas `off`. Grupo opcional sem nada some; o obrigatório sem o bastante fica, e o item sai de venda (shortGroups).
 */
export function saleOptions(groups: readonly OptionGroup[]): OptionGroup[] {
  return groups.flatMap(({ lib: _lib, ...g }) => {
    void _lib;
    if (!g.choices.some((c) => c.off)) return [g];
    const choices = left(g);
    return choices.length || g.min > 0 ? [{ ...g, choices, max: Math.max(1, Math.min(g.max, choices.length)) }] : [];
  });
}

/** O mesmo, direto de Product.options */
export const customerOptions = (raw: unknown) => saleOptions(parseOptionGroups(raw));

/** As opções que fazem o preço mostrado: com um obrigatório todo em falta o item não vende, e o preço continua o de sempre (sem isso apareceria "Grátis") */
export function priceOptions(raw: unknown): OptionGroup[] {
  const all = parseOptionGroups(raw);
  return shortGroups(all).length ? all : saleOptions(all);
}

/** Escolhas que acabaram, para a sacola dizer o nome */
export const goneChoices = (groups: readonly OptionGroup[]): GoneChoice[] =>
  groups.flatMap((g) => g.choices.filter((c) => c.off).map((c) => ({ id: c.id, name: c.name, ...(c.was ? { was: c.was } : {}) })));

/** O que passou a valer num item depois de mudar as opções dele: parou de vender, voltou a vender ou ficou de graça */
export function saleChange(p: { price: number; priceType?: string | null }, before: readonly OptionGroup[], after: readonly OptionGroup[]) {
  const [was, is] = [shortGroups(before).length > 0, shortGroups(after).length > 0];
  return {
    blocked: !was && is,
    back: was && !is,
    // preço zero com o valor nas escolhas obrigatórias (P, M, G): sem elas o pedido sairia por R$ 0,00
    free: p.price === 0 && cleanPriceType(p.priceType) !== "QUOTE" && requiredExtra(before) > 0 && requiredExtra(after) === 0,
  };
}

/** Desligar esta escolha deixa um grupo obrigatório sem o bastante? (a tela avisa antes; o servidor também pergunta) */
export function offBlocks(g: Pick<AddonGroupData, "min" | "choices">, choiceId: string): boolean {
  const on = g.choices.filter((c) => !c.off);
  return g.min > 0 && on.length >= g.min && on.filter((c) => c.id !== choiceId).length < g.min;
}

/* ------------------------------ a regra em português ------------------------------ */

/** "Escolha até 3". `total` = quantas escolhas o grupo tem */
export function ruleText({ min, max }: Pick<OptionGroup, "min" | "max">, total: number): string {
  const all = max >= total;
  if (min === 0) return max === 1 || total === 1 ? "Escolha 1, se quiser" : all ? "Escolha quantos quiser" : `Escolha até ${max}`;
  if (min === max || min >= total) return `Escolha ${min} (obrigatório)`;
  return all ? `Escolha pelo menos ${min} (obrigatório)` : `Escolha de ${min} a ${max} (obrigatório)`;
}

/** Os três botões da regra. "vários" leva o número que a pessoa disser; quantos quiser = MAX_OPTION_CHOICES */
export const ADDON_RULES = [
  { key: "one", label: "Escolhe 1, obrigatório", min: 1, max: 1 },
  { key: "maybe", label: "Escolhe 1, se quiser", min: 0, max: 1 },
  { key: "many", label: "Escolhe vários", min: 0, max: MAX_OPTION_CHOICES },
] as const;
export type AddonRule = (typeof ADDON_RULES)[number]["key"];
/** null = regra que os botões não montam ("de 2 a 3, obrigatório") */
export const ruleOf = ({ min, max }: Pick<OptionGroup, "min" | "max">): AddonRule | null => (min === 1 && max === 1 ? "one" : min === 0 ? (max === 1 ? "maybe" : "many") : null);

/** "X-Tudo", "X-Tudo e X-Salada" ou "X-Tudo, X-Salada e mais 3" */
export const namesText = (names: readonly string[]) => (names.length > 2 ? `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}` : names.join(" e "));

/** Preço que parece faltar a vírgula (5000 = R$ 5.000,00): alto e muito acima dos outros da lista */
export function oddPrice(cents: number, others: readonly number[]): boolean {
  return cents >= 50_000 && cents >= 10 * Math.max(0, ...others);
}

export const itemsText = (n: number) => (n === 1 ? "1 item" : `${n} itens`);

/* ------------------------------ conferir o que foi digitado ------------------------------ */

export type AddonChoiceInput = { /** id da escolha que já existe, ou um novo da tela (newAddonId): repetir o envio não duplica */ id?: string; name: string; /** centavos */ price: number; minutes?: number };
export type AddonGroupInput = { name: string; min: number; max: number; choices: AddonChoiceInput[] };
export type Checked<T> = { ok: true; value: T } | { ok: false; message: string; /** onde está o erro: "name", "choices" ou "choice:<posição>" */ field: string };

/** Confere um grupo inteiro. Linha sem nome e sem preço não conta (a loja abriu e não usou); `off` nunca vem da tela */
export function checkAddonGroup(raw: unknown): Checked<Omit<AddonGroupData, "id">> {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fail = (message: string, field: string) => ({ ok: false as const, message, field });
  const name = squash(o.name, 41);
  if (!name) return fail("Dê um nome ao grupo. Ex.: Adicionais.", "name");
  if (name.length > 40) return fail("Use no máximo 40 letras no nome do grupo.", "name");
  const choices: AddonChoice[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const [i, c] of listOf(o.choices).entries()) {
    const at = `choice:${i}`;
    const label = squash(c.name, 61);
    if (!label && !c.price) continue;
    if (!label) return fail("Dê um nome a cada adicional.", at);
    if (label.length > 60) return fail("Use no máximo 60 letras no nome do adicional.", at);
    if (names.has(fold(label))) return fail(`“${label}” está repetido.`, at);
    const wrong = optionPriceError([{ name, choices: [{ name: label, price: c.price }] }]);
    if (wrong) return fail(wrong.replace("Opção ", ""), at);
    names.add(fold(label));
    const id = isOptionId(c.id) && !ids.has(c.id) ? c.id : newAddonId();
    ids.add(id);
    const minutes = cleanOptionMinutes(c.minutes);
    choices.push({ id, name: label, price: c.price as number, ...(minutes ? { minutes } : {}) });
  }
  if (!choices.length) return fail("Coloque pelo menos um adicional.", "choices");
  if (choices.length > MAX_OPTION_CHOICES) return fail(`São até ${MAX_OPTION_CHOICES} adicionais em cada grupo. Crie outro grupo para o restante.`, "choices");
  const whole = (v: unknown, or: number) => (typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : or);
  const min = Math.max(0, whole(o.min, 0));
  const max = Math.min(MAX_OPTION_CHOICES, Math.max(1, min, whole(o.max, 1)));
  if (min > choices.length) return fail(`O cliente precisa escolher ${min}, mas o grupo só tem ${choices.length}.`, "choices");
  return { ok: true, value: { name, min, max, choices } };
}

/** Grupo da loja como está na tabela; null = linha que não dá para ler */
export function readAddonGroup(row: { id: string; name: string; min: number; max: number; choices: unknown }): AddonGroupData | null {
  const [g] = parseOptionGroups([{ id: row.id, name: row.name, min: row.min, max: row.max, choices: row.choices }]);
  return g ? { id: row.id, name: g.name, min: g.min, max: Math.min(MAX_OPTION_CHOICES, Math.max(g.max, row.max)), choices: g.choices.map(plainChoice) } : null;
}
const plainChoice = (c: AddonChoice): AddonChoice => ({ id: c.id, name: c.name, price: c.price, ...(c.minutes ? { minutes: c.minutes } : {}), ...(c.off ? { off: true } : {}) });

/* ------------------------------ a cópia dentro do item ------------------------------ */

type WithWas = { choices: readonly Pick<OptionChoice, "id" | "was">[] };
/** A cópia do grupo que vai em Product.options. `prev` = a cópia que o item já tinha (de onde vêm os ids antigos) */
export function copyOf(g: AddonGroupData, prev?: WithWas | null): OptionGroup {
  const was = new Map((prev?.choices ?? []).map((c) => [c.id, wasOf(c)] as const));
  return {
    id: g.id,
    lib: g.id,
    name: g.name,
    min: g.min,
    max: Math.max(1, Math.min(g.max, g.choices.length)),
    choices: g.choices.map((c) => ({ ...plainChoice(c), ...oldIds(c.id, was.get(c.id) ?? []) })),
  };
}

/** Reescreve a cópia do grupo nas opções de um item: mesma posição, e o que não é dela fica byte a byte como estava */
export const rewriteCopy = (raw: unknown, g: AddonGroupData): unknown[] => listOf(raw).map((x) => (x.lib === g.id ? copyOf(g, asGroup(x)) : x));
/** Tira o grupo do item */
export const dropCopy = (raw: unknown, id: string): unknown[] => listOf(raw).filter((x) => x.lib !== id);
/** O grupo vira só deste item, com o conteúdo de agora */
export const looseCopy = (raw: unknown, id: string): unknown[] => listOf(raw).map((x) => (x.lib === id ? withoutLib(x) : x));

const asGroup = (x: Record<string, unknown>) => ({ choices: listOf(x.choices) as unknown as OptionChoice[] });
const withoutLib = ({ lib: _lib, share: _share, ...x }: Record<string, unknown>) => {
  void _lib;
  void _share;
  return x;
};

/** Onde o grupo estava num item, para o "Desfazer" pôr de volta no mesmo lugar. `own` = o grupo de mesmo nome que saiu para ele entrar: só do item ou, com `lib`, outro da loja */
export type ItemPlace = { id: string; at: number; was?: Record<string, string[]>; own?: OptionGroup };

export const sameName = (a: string, b: string) => fold(a) === fold(b);
/** O grupo só do item com o nome do grupo da loja (ou a cópia que ele deixou no item, que pode ter mudado): ligar sem perguntar deixaria "Adicionais" duas vezes para o cliente */
export const ownTwin = (options: readonly OptionGroup[], g: Pick<AddonGroupData, "id" | "name">): OptionGroup | undefined =>
  options.find((x) => !x.lib && !x.role && (x.id === g.id || sameName(x.name, g.name)));

/** O mesmo, contando outro grupo da loja com esse nome. A pergunta que muda o preço (`role`) não é trocada: veja pricedTwin */
export const nameTwin = (options: readonly OptionGroup[], g: Pick<AddonGroupData, "id" | "name">): OptionGroup | undefined =>
  ownTwin(options, g) ?? options.find((x) => x.lib && x.lib !== g.id && !x.role && sameName(x.name, g.name));
/** O item já faz essa pergunta junto do preço ("Sabor"): com o grupo da loja, o cliente responderia duas vezes */
export const pricedTwin = (options: readonly OptionGroup[], g: Pick<AddonGroupData, "name">): boolean => options.some((x) => x.role && sameName(x.name, g.name));

/**
 * Liga o grupo ao item: no lugar da cópia solta dele, se houver, no lugar que `place` diz, ou no fim. `swap` = o outro
 * grupo com o mesmo nome sai e este entra no lugar. null = o item já tem 8 grupos
 */
export function linkCopy(raw: unknown, g: AddonGroupData, { swap = false, place }: { swap?: boolean; place?: ItemPlace } = {}): unknown[] | null {
  const list = listOf(raw);
  const twin = swap ? nameTwin(parseOptionGroups(list), g) : undefined;
  if (list.some((x) => x.lib === g.id)) return rewriteCopy(twin ? list.filter((x) => x.id !== twin.id) : list, g);
  if (twin) return adoptCopy(list, twin.id, g);
  const at = list.findIndex((x) => x.id === g.id);
  if (at >= 0) return freshIds(list.map((x, i) => (i === at ? copyOf(g, asGroup(x)) : x)));
  if (parseOptionGroups(list).length >= MAX_OPTION_GROUPS) return null;
  const copy = copyOf(g, place && { choices: g.choices.map((c) => ({ id: c.id, was: place.was?.[c.id] })) });
  return freshIds([...list.slice(0, place?.at ?? list.length), copy, ...list.slice(place?.at ?? list.length)]);
}

/** Tira o grupo do item e, no "Desfazer", devolve o que ele tinha substituído */
export function unlinkCopy(raw: unknown, id: string, place?: ItemPlace): unknown[] {
  const list = dropCopy(raw, id);
  if (!place?.own || list.some((x) => (x as { id?: unknown }).id === place.own!.id)) return list;
  return freshIds([...list.slice(0, place.at), place.own, ...list.slice(place.at)]);
}

/** Onde o grupo está no item agora (ou o de mesmo nome que `swap` vai tirar) */
export function placeOf(id: string, raw: unknown, g: Pick<AddonGroupData, "id" | "name">, swap = false): ItemPlace | null {
  const list = listOf(raw);
  const at = list.findIndex((x) => x.lib === g.id);
  if (at >= 0) return { id, at, was: Object.fromEntries((asGroup(list[at]).choices ?? []).flatMap((c) => (wasOf(c).length ? [[c.id, wasOf(c)]] : []))) };
  const own = swap ? nameTwin(parseOptionGroups(list), g) : undefined;
  return own ? { id, at: list.findIndex((x) => x.id === own.id), own } : null;
}

/** O que a tela mandou de volta no "Desfazer": nada dela é usado sem conferir */
export function readPlaces(v: unknown): Map<string, ItemPlace> {
  return new Map(
    listOf(v).flatMap((x) => {
      if (typeof x.id !== "string") return [];
      const at = typeof x.at === "number" && Number.isInteger(x.at) && x.at >= 0 ? x.at : MAX_OPTION_GROUPS;
      const was = Object.fromEntries(Object.entries(x.was && typeof x.was === "object" ? x.was : {}).flatMap(([id, old]) => (Array.isArray(old) ? [[id, old.filter(isOptionId)]] : [])));
      const own = parseOptionGroups([x.own]).find((g) => !g.role);
      return [[x.id, { id: x.id, at, was, ...(own ? { own } : {}) }] as const];
    }),
  );
}

/** Dois grupos do item com o mesmo id (cópia solta + o grupo de novo): o solto ganha ids novos, o da loja nunca muda */
function freshIds(list: readonly Record<string, unknown>[] | readonly unknown[]): unknown[] {
  const all = list as readonly Record<string, unknown>[];
  const used = new Set(all.flatMap((x) => (x.lib ? [x.id, ...listOf(x.choices).map((c) => c.id)] : [])));
  if (!used.size) return [...all];
  const own = (id: unknown) => (used.has(id) ? newAddonId() : id);
  return all.map((x) => (x.lib ? x : { ...x, id: own(x.id), choices: listOf(x.choices).map((c) => (used.has(c.id) ? { ...c, id: newAddonId(), was: undefined } : c)) }));
}

/* ------------------------------ o formulário do item ------------------------------ */

/**
 * Um grupo como o cadastro do item manda:
 * - `lib: "<id>"`: grupo da loja. O resto pode faltar: o conteúdo vem sempre da tabela;
 * - `lib: null`: "Mudar só neste". Deixa de acompanhar o grupo da loja, com o que veio da tela;
 * - `share: true` (num grupo solto): "guardar para usar em outros". Vira grupo da loja ao salvar;
 * - sem `lib`: grupo só do item. Se neste item ele já era da loja, continua sendo (tela antiga aberta não desliga ninguém);
 * - `off` numa escolha de grupo solto: true/false; sem ele, fica como estava.
 */
export type SentGroup = { id: string; lib?: string | null; share?: true } & Partial<Omit<OptionGroup, "id" | "lib" | "role">>;

/**
 * Troca o que veio da tela pelo que vale: grupo da loja com o conteúdo da tabela, ids antigos e "acabou" do que já
 * está gravado. `current` = as opções do item no banco. `share` = grupos que a pessoa pediu para guardar na loja.
 */
export function applyLinks(sent: readonly unknown[], current: readonly OptionGroup[], libs: ReadonlyMap<string, AddonGroupData>): { list: unknown[]; share: string[]; /** dos `share`, os que a pessoa deixou em "quantos quiser" (a cópia do item guarda o máximo cortado) */ any: string[]; error: string | null } {
  const out: Record<string, unknown>[] = [];
  const share: number[] = [];
  const seen = new Set<string>();
  for (const g of listOf(sent)) {
    if (g.role) {
      out.push(withoutLib(g));
      continue;
    }
    const cur = current.find((x) => x.id === g.id);
    const lib = typeof g.lib === "string" ? g.lib : g.lib === null ? null : (cur?.lib ?? null);
    if (lib) {
      if (seen.has(lib)) continue;
      seen.add(lib);
      const group = libs.get(lib);
      const mine = current.find((x) => x.lib === lib) ?? current.find((x) => x.id === lib);
      if (group) out.push(copyOf(group, mine) as unknown as Record<string, unknown>);
      // apagado em outro aparelho, deixando a cópia: vale a que ficou no item
      else if (mine && !mine.lib) out.push(mine as unknown as Record<string, unknown>);
      else return { list: [], share: [], any: [], error: `O grupo ${squash(g.name, 40) ? `“${squash(g.name, 40)}” ` : ""}não existe mais nos adicionais da loja. Tire ele deste item e salve de novo.` };
      continue;
    }
    const before = new Map((cur?.choices ?? []).map((c) => [c.id, c]));
    if (g.share === true) share.push(out.length);
    out.push({
      ...withoutLib(g),
      choices: listOf(g.choices).map((c) => {
        const b = before.get(c.id as string);
        return { ...c, off: typeof c.off === "boolean" ? c.off : (b?.off ?? false), was: b?.was };
      }),
    });
  }
  // depois de freshIds: o id do grupo pode ter mudado
  const list = freshIds(out);
  const idAt = (i: number) => String((list[i] as { id: unknown }).id);
  return { list, share: share.map(idAt), any: share.filter((i) => Number(out[i].max) >= MAX_OPTION_CHOICES).map(idAt), error: null };
}

/* ------------------------------ grupos só do item, parecidos com os da loja ------------------------------ */

/** Um grupo só do item, para a página dizer "X-Burguer tem uma lista só dele" */
export type OwnGroup = Pick<OptionGroup, "id" | "name"> & { choices: Pick<AddonChoice, "id" | "name" | "price" | "off">[] };

/** Os grupos só do item que têm o nome ou alguma escolha dos grupos da loja: o que muda lá não chega neles */
export function ownGroups(options: readonly OptionGroup[], groups: readonly AddonGroupData[]): OwnGroup[] {
  const known = new Set(groups.flatMap((g) => g.choices.map((c) => fold(c.name))));
  return options
    .filter((x) => !x.lib && canShare(x) && (groups.some((g) => sameName(g.name, x.name)) || x.choices.some((c) => known.has(fold(c.name)))))
    .map((x) => ({ id: x.id, name: x.name, choices: x.choices.map((c) => ({ id: c.id, name: c.name, price: c.price, ...(c.off ? { off: true as const } : {}) })) }));
}

/* ------------------------------ grupos iguais em vários itens ------------------------------ */

/** Os acabamentos do item por kg ou medida são refeitos pelo cadastro dele (lib/charge-mode.ts) */
const MEASURE_GROUPS = new Set(["acabamento", "acabamento_mais"]);

/** Dá para virar grupo da loja? Quantidade, sabor e o que soma por kg são do preço do item; tamanho e cor de roupa, da quantidade dela */
export const canShare = (g: OptionGroup) => !g.role && !g.axis && !MEASURE_GROUPS.has(g.id) && !g.choices.some((c) => c.per);

/** Igual para o cliente: mesmo nome, mesma regra e as mesmas escolhas com o mesmo preço, em qualquer ordem */
export function sameKey(g: Pick<OptionGroup, "name" | "min" | "max" | "choices">): string {
  const choices = g.choices.map((c) => [fold(c.name), c.price, c.minutes ?? 0, c.off ? 1 : 0].join(":")).sort();
  return JSON.stringify([fold(g.name), g.min, Math.min(g.max, g.choices.length), choices]);
}

export type RepeatItem = { id: string; name: string };
/** O mesmo grupo escrito em vários itens. `into` = já existe um grupo da loja igual (juntar liga os itens a ele) */
export type RepeatSet = { key: string; name: string; min: number; max: number; choices: AddonChoice[]; items: RepeatItem[]; into: string | null; /** são cópias do mesmo grupo (deixadas ao apagar, ou item duplicado), não algo digitado de novo */ copies: boolean };

/** O que a página oferece em "Juntar num só" (nunca sozinho), do que está em mais itens para o que está em menos */
export function findRepeats(products: readonly { id: string; name: string; options: unknown }[], groups: readonly AddonGroupData[]): RepeatSet[] {
  const sets = new Map<string, RepeatSet & { ids: Set<string> }>();
  const libs = new Map(groups.map((g) => [sameKey(g), g.id]));
  for (const p of products) {
    const options = parseOptionGroups(p.options);
    const linked = new Set(options.map((g) => g.lib));
    const mine = new Set<string>();
    for (const g of options) {
      const key = sameKey(g);
      const into = libs.get(key) ?? null;
      if (g.lib || !canShare(g) || mine.has(key) || (into && linked.has(into))) continue;
      // grupo que a página não aceitaria ("Bacon" duas vezes): oferecer para juntar só daria erro
      if (!checkAddonGroup(g).ok) continue;
      mine.add(key);
      const set = sets.get(key) ?? { key, name: g.name, min: g.min, max: g.max, choices: g.choices.map(plainChoice), items: [], into, copies: false, ids: new Set<string>() };
      set.ids.add(g.id);
      set.items.push({ id: p.id, name: p.name });
      sets.set(key, set);
    }
  }
  return [...sets.values()]
    .filter((s) => s.items.length > 1 || s.into)
    .sort((a, b) => b.items.length - a.items.length)
    .map(({ ids, ...s }) => ({ ...s, copies: ids.size === 1 && s.items.length > 1 }));
}

/** O grupo `groupId` do item (só dele, ou outro da loja) vira este, no mesmo lugar. Os ids das escolhas mudam e ficam os antigos em `was` */
export function adoptCopy(raw: unknown, groupId: string, g: AddonGroupData): unknown[] {
  const byName = new Map(g.choices.map((c) => [fold(c.name), c.id]));
  return freshIds(
    listOf(raw).map((x) => {
      if (x.id !== groupId || x.lib === g.id) return x;
      const old = new Map(asGroup(x).choices.map((c) => [byName.get(fold(String(c.name ?? ""))), [c.id, ...wasOf(c)]]));
      return copyOf(g, { choices: g.choices.map((c) => ({ id: c.id, was: old.get(c.id) })) });
    }),
  );
}
