import { NO_SECTION, sectionOf } from "@/lib/menu-order";
import { priceText } from "@/lib/price-type";
import { normalize } from "@/lib/utils";

/**
 * Onde a linha lida da foto vai parar. Mesmo nome em outra seção (Calabresa da pizza e da esfiha) é outro
 * produto e leva a seção no nome. Vale dentro de uma leitura, entre leituras e ao salvar; a tela usa a mesma
 * regra para avisar. A planilha compara só o nome.
 */

export const DEFAULT_SECTION = "Cardápio";
const NAME_MAX = 80;
/** seções que o app põe quando ninguém escolhe: não separam um produto do outro */
const NOBODY_CHOSE = new Set(["", DEFAULT_SECTION, "Catálogo", "Destaques", NO_SECTION].map(normalize));

/** "Pastel de carne" em "Pastéis" -> "carne": sem o tipo que a seção já diz. O nome de sempre quando não é o caso */
function coreName(name: string, section: string): string {
  const [type, ...rest] = normalize(name).split(" ");
  const word = normalize(section).split(" ")[0].replace(/oes$/, "ao");
  // singular e plural: "pastel" e "pasteis", "pizza" e "pizzas"
  const said = type.length > 3 && Math.abs(word.length - type.length) <= 2 && word.startsWith(type.slice(0, -1));
  if (said && /^d[eoa]s?$/.test(rest[0] ?? "")) rest.shift();
  return said && rest.length ? rest.join(" ") : normalize(name);
}

type Named = { name: string; section: string };
export type Spot<P> = {
  /** nome com que a linha fica */
  name: string;
  /** produto que ela atualiza; null = entra como novo */
  match: P | null;
  /** achado só pelo nome, porque um dos lados não tem seção escolhida */
  byNameOnly: boolean;
  /** produto de mesmo nome em outra seção, que não muda */
  other: P | null;
};

/** "Calabresa" + "Esfihas" -> "Calabresa (Esfihas)"; nome comprido encurta para a seção caber */
export function withSection(name: string, section: string): string {
  const end = ` (${section})`;
  return name.slice(0, NAME_MAX - end.length).trimEnd() + end;
}

export function nameIndex<P extends Named>(products: readonly P[]) {
  const byName = new Map<string, P[]>();
  for (const p of products) {
    const k = normalize(p.name);
    byName.set(k, [...(byName.get(k) ?? []), p]);
  }
  return {
    place(row: Named): Spot<P> {
      const { name } = row;
      const section = row.section.trim() || DEFAULT_SECTION;
      const key = normalize(name);
      const sec = normalize(section);
      const inSection = (list: P[]) => list.find((p) => normalize(p.section) === sec);
      const same = byName.get(key) ?? [];
      let match = inSection(same);
      // o nome já traz a seção, "Calabresa (Esfihas)": é ele mesmo, ou a Calabresa que a loja cadastrou em Esfihas
      if (!match && sec && name.trim().endsWith(")") && key.endsWith(` ${sec}`)) match = same[0] ?? inSection(byName.get(key.slice(0, -sec.length - 1)) ?? []);
      if (match) return { name, match, byNameOnly: false, other: null };
      const loose = same.find((p) => NOBODY_CHOSE.has(sec) || NOBODY_CHOSE.has(normalize(p.section)));
      // a loja cadastrou só o sabor, e a foto traz o nome inteiro (ou o contrário): é o mesmo, se só um serve
      if (!same.length && !NOBODY_CHOSE.has(sec)) {
        const alike = products.filter((p) => normalize(p.section) === sec && coreName(p.name, p.section) === coreName(name, section));
        if (alike.length === 1) return { name, match: alike[0], byNameOnly: false, other: null };
      }
      if (loose || !same.length) return { name, match: loose ?? null, byNameOnly: Boolean(loose), other: null };
      const full = withSection(name, section);
      return { name: full, match: byName.get(normalize(full))?.[0] ?? null, byNameOnly: false, other: same[0] };
    },
  };
}

/** linhas com a mesma chave dão no mesmo produto */
export const placeKey = (spot: Spot<{ id: string }>) => (spot.match ? `id:${spot.match.id}` : normalize(spot.name));

/** o que salvar vai fazer com a linha, para escrever nela; null = produto novo, nada a avisar. `keeps`: keepsOwnPrice; `shown`: preço de hoje escrito */
export function spotText(row: Named, { name, match, byNameOnly, other }: Spot<Named & { price: number; priceType: string; shown?: string; keeps?: boolean }>): string | null {
  if (!match) return other ? `Novo: entra como “${name}”. O de ${sectionOf(other)} não muda.` : null;
  const which = byNameOnly
    ? ` em ${sectionOf(match)} (${match.shown ?? priceText(match)})`
    : normalize(match.name) !== normalize(row.name)
      ? ` como “${match.name}”`
      : "";
  if (match.keeps) return `Já existe${which}: atualiza só a descrição. O preço por quantidade, medida ou sabor fica como está`;
  return `Já existe${which}: atualiza preço e descrição`;
}

/** "a partir de" fica quando a foto só mostra o número; preço escrito num item sob orçamento vira preço fixo */
export const keepsFrom = (read: string | undefined, current: string | undefined) => read === "FROM" || current === "FROM";
