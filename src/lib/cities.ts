import "server-only";
import rows from "@/data/municipios.json";
import { cityOf, type City, type CityRow } from "./city-search";

const LIST = rows as CityRow[];
const BY_ID = new Map(LIST.map((r) => [r[0], r]));

export function allCities(): CityRow[] {
  return LIST;
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** cidade pelo nome e UF gravados na loja ("Rinópolis", "SP") */
export function findCityByName(name: string, uf: string): City | null {
  const n = fold(name);
  const row = LIST.find((r) => r[2] === uf && fold(r[1]) === n);
  return row ? cityOf(row) : null;
}

/** cidade pelo código do IBGE (o formulário manda o código; nome e UF vêm daqui) */
export function findCity(id: unknown): City | null {
  const row = BY_ID.get(Number(id));
  return row ? cityOf(row) : null;
}
