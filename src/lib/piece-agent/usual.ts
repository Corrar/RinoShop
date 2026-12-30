import { normalize } from "@/lib/utils";
import { presetSizes, variantAxes, withAxes } from "@/lib/variants";

/** Os tamanhos que a loja costuma pôr em cada seção, tirados das últimas peças dela. Regras puras. */

export type UsualPiece = { section: string; options: unknown; createdAt: Date | string };
/** `sizes` = tamanhos prontos (lib/variants.ts), os que a tela sabe marcar */
export type Usual = { section: string; sizes: { id: string; name: string }[] };

/** quantas peças de cada seção contam: o costume de agora, não o do ano passado */
const LAST = 12;
/** vira costume com 2 peças iguais, e 4 em cada 10 */
const MIN_TIMES = 2;
const MIN_SHARE = 40;

const READY = presetSizes.flatMap((p) => p.sizes);
const ids = new Set(READY.map((s) => s.id));

/** Os tamanhos prontos da peça, na ordem da lista. Tamanho escrito à mão vale pelo nome, se só uma lista tem todos ("38" é de calça e de calçado) */
function readySizes(options: unknown): Usual["sizes"] {
  const choices = variantAxes(withAxes(options)).size?.choices ?? [];
  let want = new Set(choices.map((c) => c.id).filter((id) => ids.has(id)));
  if (choices.length && !want.size) {
    const names = new Set(choices.map((c) => normalize(c.name)));
    const fits = presetSizes.map((p) => p.sizes.filter((s) => names.has(normalize(s.name)))).filter((list) => list.length === names.size);
    if (fits.length === 1) want = new Set(fits[0].map((s) => s.id));
  }
  return READY.filter((s) => want.has(s.id)).map(({ id, name }) => ({ id, name }));
}

/** Uma linha por seção que tem costume. Empate: o que a loja usou por último */
export function usualSizes(pieces: readonly UsualPiece[]): Usual[] {
  const bySection = new Map<string, UsualPiece[]>();
  for (const p of [...pieces].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))) {
    const key = normalize(p.section);
    const list = bySection.get(key) ?? [];
    if (key && list.length < LAST) bySection.set(key, [...list, p]);
  }
  return [...bySection.values()].flatMap((list) => {
    const sets = new Map<string, { sizes: Usual["sizes"]; times: number }>();
    for (const p of list) {
      const sizes = readySizes(p.options);
      const key = sizes.map((s) => s.id).join();
      if (key) sets.set(key, { sizes, times: (sets.get(key)?.times ?? 0) + 1 });
    }
    // a ordenação mantém a ordem dos empates, e a primeira é a mais nova
    const [top] = [...sets.values()].sort((a, b) => b.times - a.times);
    return top && top.times >= MIN_TIMES && top.times * 100 >= list.length * MIN_SHARE ? [{ section: list[0].section, sizes: top.sizes }] : [];
  });
}

export const usualFor = (list: readonly Usual[], section: string): Usual | null => list.find((u) => normalize(u.section) === normalize(section)) ?? null;
