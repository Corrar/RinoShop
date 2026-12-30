import { COLORS } from "@/components/painel/pieces/choices";
import type { PhotoReading } from "@/lib/piece-names/types";
import { clash, clashes } from "@/lib/piece-names/words";
import { MAX_EXTRA_PHOTOS } from "@/lib/piece-photos";
import { normalize } from "@/lib/utils";
import type { Choice } from "./grid";
import { bestMain, isEdited, patchShot, separate, shotsOf, withShots, type Seen, type Shot } from "./shots";
import type { Piece } from "./work";

/**
 * Fotos da mesma peça viram uma peça só. A leitura demora: quando chega, a pessoa pode ter tirado, mudado ou publicado
 * alguma, então tudo aqui parte da lista como ela está agora. Regras puras.
 */

/** Uma leitura com a chave da foto no lugar da posição no pedido */
export type Reading = Omit<PhotoReading, "same" | "otherColor"> & { key: string; same: string | null; otherColor: string | null };
/** `a` e `b` são fotos da mesma peça, ou do mesmo modelo em outra cor */
export type Link = { a: string; b: string; kind: "same" | "color" };

export const linksOf = (readings: readonly Reading[]): Link[] =>
  readings.flatMap((r) => [...(r.same ? [{ a: r.same, b: r.key, kind: "same" as const }] : []), ...(r.otherColor ? [{ a: r.otherColor, b: r.key, kind: "color" as const }] : [])]);

const seenIn = (r: Reading): Seen => ({
  ...(r.name ? { name: r.name } : {}),
  ...(r.section ? { section: r.section } : {}),
  ...(r.price && r.price > 0 ? { price: r.price } : {}),
  ...(r.oneSize ? { oneSize: true as const } : {}),
  ...(r.color ? { color: r.color } : {}),
  ...(r.extra ? { extra: true as const } : {}),
});
/** Guarda em cada foto o que foi lido. A repetida de um lote para o outro fica com a primeira leitura, a não ser que tenha vindo vazia (a etiqueta longe da peça dela) */
export function noteReadings(list: readonly Piece[], readings: readonly Reading[]): Piece[] {
  const was = new Map(list.flatMap(shotsOf).map((s) => [s.key, s.ai]));
  const known = (ai?: Seen) => Boolean(ai?.name || ai?.price);
  return readings.reduce<Piece[]>((now, r) => {
    const [before, seen] = [was.get(r.key), seenIn(r)];
    return known(before) ? now : patchShot(now, r.key, { ai: known(seen) ? seen : { ...before, ...seen } });
  }, [...list]);
}

/** A cor lida, com o id e o nome dos botões de cor. A que não tem botão entra como se fosse escrita à mão */
export function colorOf(word: string | undefined): Choice | null {
  if (!word) return null;
  const key = normalize(word === "colorido" ? "estampado" : word);
  const ready = COLORS.find((c) => normalize(c.name) === key);
  return ready ? { id: ready.id, name: ready.name } : { id: `cor_${key.replaceAll(" ", "_")}`, name: word.charAt(0).toLocaleUpperCase("pt-BR") + word.slice(1) };
}

/** Quem está ligado a quem. Serve também para a foto que já saiu da lista: as duas ligadas a ela continuam juntas */
function groups() {
  const up = new Map<string, string>();
  const root = (k: string): string => {
    const next = up.get(k);
    return next === undefined || next === k ? k : root(next);
  };
  return { root, tie: (a: string, b: string) => void (root(a) !== root(b) && up.set(root(b), root(a))) };
}

const LIMIT = MAX_EXTRA_PHOTOS + 1;
const count = (list: readonly Piece[]) => list.reduce((n, p) => n + shotsOf(p).length, 0);
const factsOf = (p: Piece): Seen[] => shotsOf(p).flatMap((s) => s.ai ?? []);

/** Uma peça no lugar da primeira. A chave é a da foto principal; foto de etiqueta só é a principal se não houver outra */
function merge(those: readonly Piece[]): Piece {
  const best = bestMain(those.map((p) => shotsOf(p)[0]));
  const base = those.find((p) => shotsOf(p)[0].key === best.key)!;
  const rest = those.filter((p) => p !== base).flatMap(shotsOf).map((s): Shot => ({ ...s, joined: true }));
  return { ...base, more: [...(base.more ?? []), ...rest] };
}

export type Joined = { pieces: Piece[]; /** chaves das peças que nasceram da junção, e quantas fotos têm */ keys: string[]; photos: number };

/** `locked` = peças que talvez já estejam na loja (a resposta do envio se perdeu): não entram em outra */
export function joinPieces(list: readonly Piece[], links: readonly Link[], locked: ReadonlySet<string> = new Set()): Joined {
  const [look, model] = [groups(), groups()];
  const ai = new Map(list.flatMap(shotsOf).map((s) => [s.key, s.ai]));
  for (const l of links) {
    if (clash(ai.get(l.a) ?? {}, ai.get(l.b) ?? {})) continue;
    if (l.kind === "same") look.tie(l.a, l.b);
    model.tie(l.a, l.b);
  }
  for (const p of list) {
    const all = shotsOf(p);
    for (const s of all) {
      model.tie(all[0].key, s.key);
      const twin = all.find((x) => x.c === s.c)!;
      look.tie(twin.key, s.key);
    }
  }
  let now = [...list];
  const free = (p: Piece) => !p.mine && !isEdited(p) && !locked.has(p.key) && Boolean(p.url);
  const roots = (of: typeof look, p: Piece) => new Set(shotsOf(p).map((s) => of.root(s.key)));
  const made = new Set<Piece>();
  const replace = (those: readonly Piece[], one: Piece) => {
    now = now.flatMap((p) => (p === those[0] ? [one] : those.includes(p) ? [] : [p]));
    for (const p of those) made.delete(p);
    made.add(one);
  };
  /** as que cabem numa peça só e não se contradizem, na ordem da lista */
  const fitting = (those: readonly Piece[], ok: (taken: Piece[], p: Piece) => boolean = () => true) =>
    those.reduce<Piece[]>((t, p) => (count([...t, p]) <= LIMIT && !clashes(t.flatMap(factsOf), factsOf(p)) && ok(t, p) ? [...t, p] : t), []);

  for (const root of new Set(list.flatMap((p) => [...roots(look, p)]))) {
    const those = fitting(now.filter((p) => free(p) && roots(look, p).has(root)));
    if (those.length < 2) continue;
    // chegou depois numa peça que já tem cores: a foto leva a cor da que é igual a ela
    const one = merge(those);
    const c = shotsOf(one).find((s) => s.c && look.root(s.key) === root)?.c;
    replace(those, c ? withShots(one, shotsOf(one).map((s) => (look.root(s.key) === root ? { ...s, c } : s))) : one);
  }

  /** a cor de cada grupo de fotos iguais da peça; null = alguma não deu para saber */
  const colorsIn = (p: Piece): Map<string, Choice> | null => {
    const found = new Map<string, Choice>();
    for (const root of roots(look, p)) {
      const shots = shotsOf(p).filter((s) => look.root(s.key) === root);
      const read = [...shots.filter((s) => !s.ai?.extra), ...shots].find((s) => s.ai?.color)?.ai?.color;
      const color = p.colors?.find((x) => shots.some((s) => s.c === x.id)) ?? colorOf(read);
      if (!color) return null;
      found.set(root, color);
    }
    return found;
  };
  for (const root of new Set(list.flatMap((p) => [...roots(model, p)]))) {
    const colors = new Map(now.filter((p) => free(p) && roots(model, p).has(root)).flatMap((p) => ((m) => (m ? [[p, m] as const] : []))(colorsIn(p))));
    const ids = (p: Piece) => [...colors.get(p)!.values()].map((c) => c.id);
    // duas da mesma cor não são "outra cor": ficam separadas
    const alike = (a: Piece, b: Piece) => ids(a).some((id) => ids(b).includes(id)) || [...colors.get(a)!.keys()].some((k) => colors.get(b)!.has(k));
    const those = fitting([...colors.keys()], (taken, p) => !taken.some((t) => alike(t, p)));
    if (those.length < 2) continue;
    const by = new Map(those.flatMap((p) => [...colors.get(p)!]));
    const one = merge(those);
    replace(those, { ...withShots(one, shotsOf(one).map((s) => ({ ...s, c: by.get(look.root(s.key))!.id }))), colors: [...by.values()] });
  }
  return { pieces: now, keys: [...made].map((p) => p.key), photos: count([...made]) };
}

/** "Juntei 5 fotos em 2 peças." */
export const joinedText = ({ keys, photos }: Pick<Joined, "keys" | "photos">): string => `Juntei ${photos} fotos em ${keys.length === 1 ? "1 peça" : `${keys.length} peças`}.`;

/** "Desfazer": as juntas se separam e voltam ao lugar. O que foi publicado, tirado ou escrito nesse meio-tempo fica como está */
export function undoJoin(now: readonly Piece[], keys: readonly string[], order: readonly string[]): Piece[] {
  const parts = now.flatMap((p) => (keys.includes(p.key) ? separate(p) : [p]));
  const at = new Map(order.map((k, i) => [k, i]));
  return parts.map((p, i) => ({ p, at: at.get(p.key) ?? order.length + i })).sort((a, b) => a.at - b.at).map((x) => x.p);
}
