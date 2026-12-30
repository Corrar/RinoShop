import { applyLinks, copyOf, newAddonId, sameName, type AddonGroupData, type AddonGroupInput, type SentGroup } from "@/lib/addons";
import { MAX_OPTION_CHOICES, parseOptionGroups, type OptionAxis, type OptionGroup } from "@/lib/cart";
import { centsToInput, parseMoney } from "@/lib/format";
import type { PresetChoice } from "@/lib/service-kinds";

/* ==========================================================================
   Opções no cadastro do item: o que fica na tela e o que vai para o servidor.
   Grupo da loja é só a ligação (`lib`); o conteúdo vem sempre de `library`.
   Regras puras, sem React.
   ========================================================================== */

export type DraftChoice = { id: string; name: string; price: string; minutes: number; per?: true; /** só quando a loja mexeu na chave; sem ele vale o gravado */ off?: boolean };
export type DraftGroup = {
  id: string;
  /** grupo da loja. Sem ele, o grupo é só deste item */
  lib?: string;
  /** desmarcado agora: não vai para o servidor, mas marcar de novo volta para o mesmo lugar */
  out?: true;
  /** "Mudar só neste": era da loja e virou cópia deste item */
  loose?: true;
  /** guardar nos adicionais da loja ao salvar */
  share?: boolean;
  /** tamanho ou cor da roupa, com quantidade em cada um */
  axis?: OptionAxis;
  name: string;
  min: number;
  max: number;
  choices: DraftChoice[];
};
/** Uma cópia do que a loja tem, com o que a tela mostra ("Em 12 itens") */
export type LibraryGroup = AddonGroupData & { rev: number; productIds: string[]; short?: boolean };

export type Preset = { label: string; min: number; max: number; choices: readonly PresetChoice[] };

export const blankChoice = (): DraftChoice => ({ id: newAddonId(), name: "", price: "", minutes: 0 });

/** Máximo igual ao total é "quantos quiser": acrescentar uma opção não vira "até 3" */
const openMax = (min: number, max: number, total: number) => (max > 1 && max > min && max >= total ? MAX_OPTION_CHOICES : max);

const draftChoices = (choices: OptionGroup["choices"]): DraftChoice[] =>
  choices.map((c) => ({ id: c.id, name: c.name, price: c.price ? centsToInput(c.price) : "", minutes: c.minutes ?? 0, ...(c.per ? { per: true as const } : {}), ...(typeof c.off === "boolean" ? { off: c.off } : {}) }));

/** Grupo como texto para editar */
export const editable = (g: AddonGroupData): DraftGroup => ({ id: g.id, name: g.name, min: g.min, max: openMax(g.min, g.max, g.choices.length), choices: draftChoices(g.choices) });

/** As opções gravadas no item como a tela guarda: do grupo da loja, só a ligação (mudar o preço dele não mexe no rascunho) */
export const itemGroups = (saved: readonly OptionGroup[]): SentGroup[] => saved.map((g) => (g.lib ? { id: g.lib, lib: g.lib } : g));

export function toDraft(groups: readonly SentGroup[], saved: readonly OptionGroup[] = []): DraftGroup[] {
  const known = new Map(saved.flatMap((g) => g.choices.map((c) => [c.id, c.off === true] as const)));
  return groups.map((g) => {
    if (g.lib) return { id: g.lib, lib: g.lib, name: "", min: 0, max: 1, choices: [] };
    const choices = draftChoices(g.choices ?? []);
    // o que está igual ao gravado não é mexida da pessoa
    for (const c of choices) if (c.off === known.get(c.id)) delete c.off;
    const [min, max] = [g.min ?? 0, g.max ?? 1];
    return { id: g.id, ...(g.lib === null ? { loose: true as const } : {}), ...(g.share ? { share: true } : {}), ...(g.axis ? { axis: g.axis } : {}), name: g.name ?? "", min, max: openMax(min, max, choices.length), choices };
  });
}

const sentChoices = (g: DraftGroup) =>
  g.choices.map((c) => ({
    id: c.id,
    name: c.name,
    // o que não dá para ler vai vazio (NaN vira null no JSON) e o servidor recusa; antes virava grátis
    price: c.price.trim() ? parseMoney(c.price) : 0,
    ...(c.minutes ? { minutes: c.minutes } : {}),
  }));

/** O que vai para o servidor (que ainda limpa e confere tudo de novo) */
export const serialize = (groups: readonly DraftGroup[]): SentGroup[] =>
  groups
    .filter((g) => !g.out)
    .map((g) =>
      g.lib
        ? { id: g.lib, lib: g.lib }
        : {
            id: g.id,
            name: g.name,
            min: g.min,
            max: g.max,
            ...(g.axis ? { axis: g.axis } : {}),
            // `per`: a escolha que já somava por kg continua somando
            choices: sentChoices(g).map((c, i) => ({ ...c, ...(g.choices[i].per ? { per: true as const } : {}), ...(g.choices[i].off === undefined ? {} : { off: g.choices[i].off }) })) as OptionGroup["choices"],
            ...(g.loose ? { lib: null } : {}),
            ...(g.share ? { share: true as const } : {}),
          },
    );

/** O grupo da loja editado aqui, como as ações de adicionais recebem */
export const groupInput = (g: DraftGroup): AddonGroupInput => ({ name: g.name, min: g.min, max: g.max, choices: sentChoices(g) });

const libsOf = (library: readonly AddonGroupData[]) => new Map(library.map((g) => [g.id, g]));

/** As opções completas, pela mesma conta do servidor: a prévia mostra o que vai ser gravado */
export const filledGroups = (sent: readonly SentGroup[], saved: readonly OptionGroup[], library: readonly AddonGroupData[]): OptionGroup[] =>
  parseOptionGroups(applyLinks(settle(sent, saved, library), saved, libsOf(library)).list);

/** O grupo da loja foi apagado em outro aparelho: fica a cópia que sobrou no item, ou ele sai da lista */
export function settle<T extends { id: string; lib?: string | null }>(groups: readonly T[], saved: readonly OptionGroup[], library: readonly Pick<AddonGroupData, "id">[]): T[] {
  return groups.filter((g) => !g.lib || library.some((l) => l.id === g.lib) || saved.some((s) => s.id === g.lib && !s.lib));
}

export function fromPreset(p: Preset, share: boolean): DraftGroup {
  return {
    id: newAddonId(),
    name: p.label,
    min: p.min,
    max: openMax(p.min, p.max, p.choices.length),
    choices: p.choices.map((c) => (typeof c === "string" ? { ...blankChoice(), name: c } : { ...blankChoice(), name: c.name, minutes: c.minutes ?? 0 })),
    ...(share ? { share } : {}),
  };
}
export const blankGroup = (share: boolean): DraftGroup => ({ id: newAddonId(), name: "", min: 0, max: MAX_OPTION_CHOICES, choices: [blankChoice()], ...(share ? { share } : {}) });

/** Marcar ou desmarcar um grupo da loja. A cópia solta dele no item dá lugar à ligação, no mesmo ponto da ordem, e também `twin`: o grupo só do item que a pessoa mandou trocar */
export function toggleLink(all: readonly DraftGroup[], id: string, on: boolean, twin?: string): DraftGroup[] {
  const groups = twin && on ? all.filter((g) => g.lib !== id).map((g) => (g.id === twin ? { ...g, id } : g)) : all;
  const link: DraftGroup = { id, lib: id, name: "", min: 0, max: 1, choices: [] };
  if (!on) return groups.map((g) => (g.lib === id ? { ...g, out: true } : g));
  if (groups.some((g) => g.lib === id)) return groups.map((g) => (g.lib === id ? link : g));
  return groups.some((g) => g.id === id) ? groups.map((g) => (g.id === id ? link : g)) : [...groups, link];
}

/** "Mudar só neste": a ligação vira cópia solta, com os mesmos ids (sacola aberta continua valendo) */
export const loosen = (groups: readonly DraftGroup[], from: DraftGroup): DraftGroup[] => groups.map((g) => (g.lib === from.id ? { ...from, loose: true } : g));

/** Troca de lugar com o vizinho que está na tela (os desmarcados não contam) */
export function moveGroup(groups: readonly DraftGroup[], id: string, d: -1 | 1): DraftGroup[] {
  const next = [...groups];
  const shown = next.flatMap((g, i) => (g.out ? [] : [i]));
  const at = shown.findIndex((i) => next[i].id === id);
  const [a, b] = [shown[at], shown[at + d]];
  if (at < 0 || b === undefined) return next;
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

/** Mínimo e máximo coerentes com a quantidade de opções */
export function fitRule(g: DraftGroup): DraftGroup {
  const min = Math.min(g.min, g.max, Math.max(1, g.choices.length));
  return { ...g, min };
}

/** Grupo de mesmo nome mais de uma vez no item: o cliente responde a mesma coisa de novo. Pode ser de propósito, então só avisa */
export type Repeated = { name: string; times: number; /** um deles é o que muda o preço (sabor, tamanho) */ price: boolean; /** o que sai no botão */ drop: string; label: string };
/** `priced` = a pergunta que muda o preço, que não fica nesta lista */
export function repeatedGroups(groups: readonly DraftGroup[], library: readonly Pick<AddonGroupData, "id" | "name">[], priced = ""): Repeated[] {
  const list = groups.flatMap((g) => {
    const name = (g.lib ? (library.find((l) => l.id === g.lib)?.name ?? "") : g.name).trim();
    // sem nome ou sem opção o grupo não é salvo
    return g.out || !name || (!g.lib && !namedChoices(g).length) ? [] : [{ g, name }];
  });
  return list.flatMap(({ name }, i): Repeated[] => {
    if (list.findIndex((x) => sameName(x.name, name)) !== i) return [];
    const same = list.filter((x) => sameName(x.name, name)).map((x) => x.g);
    const price = Boolean(priced) && sameName(priced, name);
    if (same.length + Number(price) < 2) return [];
    const own = same.filter((g) => !g.lib);
    const sizes = own.map((g) => namedChoices(g).length);
    const few = Math.min(...sizes);
    const [drop, label] = price
      ? [own[0] ?? same[0], "Tirar das opções"]
      : own.length && own.length < same.length
        ? [own[0], "Tirar o que é só deste item"]
        : sizes.filter((n) => n === few).length === 1
          ? [own[sizes.indexOf(few)], `Tirar o de ${few === 1 ? "1 opção" : `${few} opções`}`]
          : [same[same.length - 1], same.length === 2 ? "Tirar o segundo" : "Tirar o último"];
    return [{ name, times: same.length + Number(price), price, drop: drop.id, label }];
  });
}
/** "O cliente responde duas vezes." */
export const timesText = (n: number) => (n === 2 ? "duas vezes" : `${n} vezes`);

export const namedChoices = (g: DraftGroup) => g.choices.filter((c) => c.name.trim());
/** Grupo da loja como o item o recebe, para mostrar */
export const asOption = (g: AddonGroupData): OptionGroup => copyOf(g);
