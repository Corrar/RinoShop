/**
 * Cidades do Brasil (lista do IBGE em src/data/municipios.json) e a busca usada no
 * campo "Cidade" do cadastro. Sem dependência de servidor: roda no navegador também.
 */

/** [códigoIBGE, nome, UF, códigoDaRegiãoImediata] */
export type CityRow = [number, string, string, number];
export type City = { id: number; name: string; uf: string };

/** cidade do app (Rinópolis - SP): vem marcada no cadastro e usa a lista de bairros do admin */
export const HOME_CITY: City = { id: 3543808, name: "Rinópolis", uf: "SP" };
/** região imediata de Tupã (Rinópolis e vizinhas): sugestões antes de digitar */
export const HOME_REGION = 350016;

export const cityOf = (r: CityRow): City => ({ id: r[0], name: r[1], uf: r[2] });
export const cityLabel = (c: City) => `${c.name} - ${c.uf}`;

const UFS = new Set("AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(" "));

function fold(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Cidades para o texto digitado: "tupa", "sao jose rio preto", "presidente prudente sp",
 * "Tupã - SP". Começo do nome primeiro, depois as da região e do estado do app.
 * Sem texto: as cidades da região do app (a do app primeiro).
 */
export function searchCities(rows: CityRow[], query: string, limit = 40): CityRow[] {
  let words = fold(query).split(" ").filter(Boolean);
  // "... sp" no fim: filtra pelo estado
  let uf: string | null = null;
  const last = words.at(-1)?.toUpperCase();
  if (words.length > 1 && last && UFS.has(last)) {
    uf = last;
    words = words.slice(0, -1);
  }
  if (!words.length) {
    return rows
      .filter((r) => r[3] === HOME_REGION)
      .sort((a, b) => Number(b[0] === HOME_CITY.id) - Number(a[0] === HOME_CITY.id) || a[1].localeCompare(b[1], "pt-BR"))
      .slice(0, limit);
  }
  const q = words.join(" ");
  const scored: { r: CityRow; s: number }[] = [];
  for (const r of rows) {
    if (uf && r[2] !== uf) continue;
    const name = fold(r[1]);
    let s: number;
    if (name === q) s = 0;
    else if (name.startsWith(q)) s = 1;
    else {
      const nw = name.split(" ");
      // cada palavra digitada começa uma palavra do nome, na ordem ("s j rio preto")
      let i = 0;
      const ok = words.every((w) => {
        while (i < nw.length && !nw[i].startsWith(w)) i++;
        return i++ < nw.length;
      });
      if (ok) s = 2;
      else if (name.includes(q)) s = 3;
      else continue;
    }
    // perto do app primeiro: mesma região, depois mesmo estado
    const near = r[3] === HOME_REGION ? 0 : r[2] === HOME_CITY.uf ? 1 : 2;
    scored.push({ r, s: s * 3 + near });
  }
  return scored
    .sort((a, b) => a.s - b.s || a.r[1].localeCompare(b.r[1], "pt-BR"))
    .slice(0, limit)
    .map((x) => x.r);
}
