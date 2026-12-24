import "server-only";
import { findCityByName } from "./cities";
import { db } from "./db";
import { getCityNeighborhoods, getSettings, parseNeighborhoods } from "./settings";
import { HOME_CITY, type City } from "./city-search";

/**
 * Bairros de uma cidade, de três fontes, sem repetir (ignora acento e maiúscula):
 *  1. a cidade do app usa a lista do admin; com ela preenchida, vale só ela (é a oficial);
 *  2. os bairros das lojas no ar naquela cidade (o texto é livre: loja em análise, recusada,
 *     suspensa ou de teste não escreve na lista pública);
 *  3. a base de CEPs dos Correios (ViaCEP): buscas por palavras comuns em nome de rua
 *     devolvem endereços com o bairro de cada um. Cidades com CEP único (as pequenas)
 *     não têm bairro nessa base; aí ficam só as fontes 1 e 2 e o texto livre.
 * As respostas do ViaCEP ficam guardadas por 30 dias.
 */

const VIACEP_TERMS = ["Rua", "Avenida", "Travessa", "Alameda", "Jose", "Joao", "Maria", "Antonio", "Francisco", "Pedro", "Santos", "Silva", "Brasil", "Sao", "Doutor", "Vila", "Jardim"];
const MONTH = 60 * 60 * 24 * 30;

const key = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** "JARDIM AMÉRICA" e "jardim américa" viram "Jardim América" (preposições em minúsculo) */
function tidy(name: string) {
  // "Centro(Parnaso)" vira "Centro (Parnaso)"
  const t = name.replace(/\s*\(\s*/g, " (").replace(/\s*\)/g, ")").replace(/\s+/g, " ").trim();
  if (t !== t.toUpperCase() && t !== t.toLowerCase()) return t;
  return t
    .toLowerCase()
    .split(" ")
    .map((w, i) => (i > 0 && /^(da|de|do|das|dos|e)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/** null = o ViaCEP não respondeu (fora do ar, lento); [] = respondeu sem nada */
async function viaCepOnce(city: City, term: string): Promise<string[] | null> {
  try {
    const url = `https://viacep.com.br/ws/${city.uf}/${encodeURIComponent(city.name)}/${encodeURIComponent(term)}/json/`;
    const res = await fetch(url, { next: { revalidate: MONTH }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return res.status === 400 ? [] : null;
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map((r) => (r && typeof r === "object" && "bairro" in r ? String(r.bairro ?? "") : "")).filter(Boolean);
  } catch {
    return null;
  }
}

/** Uma segunda tentativa quando a primeira falha (servidor frio, ViaCEP lento) */
async function viaCep(city: City, term: string): Promise<string[] | null> {
  return (await viaCepOnce(city, term)) ?? viaCepOnce(city, term);
}

/**
 * `complete` é falso quando o ViaCEP falhou em todas as buscas: aí a lista pode estar
 * incompleta e quem chamou não deve guardá-la em cache.
 */
export async function neighborhoodsFor(
  city: City,
): Promise<{ neighborhoods: string[]; fromPostal: number; complete: boolean }> {
  const home = city.id === HOME_CITY.id;
  if (home) {
    const official = parseNeighborhoods((await getSettings()).neighborhoods);
    if (official.length) return { neighborhoods: official, fromPostal: 0, complete: true };
  }
  const [base, stores, postalRuns] = await Promise.all([
    home ? getCityNeighborhoods() : Promise.resolve([] as string[]),
    db.store.findMany({
      where: { deletedAt: null, status: "ACTIVE", isTest: false, city: { equals: city.name, mode: "insensitive" }, state: city.uf },
      distinct: ["neighborhood"],
      select: { neighborhood: true },
      take: 200,
    }),
    Promise.all(VIACEP_TERMS.map((t) => viaCep(city, t))),
  ]);
  const failed = postalRuns.filter((r) => r === null).length;
  if (failed) console.warn(`[bairros] ViaCEP falhou em ${failed}/${VIACEP_TERMS.length} buscas para ${city.name}-${city.uf}`);
  const postal = postalRuns.flatMap((r) => r ?? []);
  const seen = new Map<string, string>();
  for (const n of [...base, ...stores.map((s) => s.neighborhood), ...postal]) {
    const name = tidy(n).slice(0, 60).trim();
    const k = key(name);
    if (k.length >= 2 && !seen.has(k)) seen.set(k, name);
  }
  const neighborhoods = [...seen.values()].sort((a, b) => a.localeCompare(b, "pt-BR")).slice(0, 300);
  return { neighborhoods, fromPostal: postal.length, complete: failed < VIACEP_TERMS.length };
}

/** Lista para o formulário da própria loja: o bairro dela é opção mesmo sem estar na lista pública */
export function withOwnNeighborhood(list: string[], own: string): string[] {
  const k = key(own);
  if (!k || list.some((n) => key(n) === k)) return list;
  return [...list, own.trim()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

const cityCache = new Map<number, { at: number; ttl: number; list: Promise<string[]> }>();

/**
 * Bairros da cidade de uma loja (lista de entrega da sacola). A cidade do app usa a lista do
 * admin; as outras vêm do CEP e das lojas, guardadas em memória (6 h, ou 10 min se o CEP falhou).
 */
export async function storeCityNeighborhoods(name: string, uf: string): Promise<string[]> {
  const city = findCityByName(name, uf);
  if (!city || city.id === HOME_CITY.id) return getCityNeighborhoods();
  const hit = cityCache.get(city.id);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.list;
  const entry = { at: Date.now(), ttl: 6 * 3600_000, list: Promise.resolve([] as string[]) };
  entry.list = neighborhoodsFor(city).then(
    (r) => {
      if (!r.complete) entry.ttl = 10 * 60_000;
      return r.neighborhoods;
    },
    () => {
      entry.ttl = 60_000;
      return [];
    },
  );
  cityCache.set(city.id, entry);
  return entry.list;
}
