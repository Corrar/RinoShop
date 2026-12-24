import "server-only";
import { cache } from "react";
import { db } from "./db";
import { HOME_CITY } from "./city-search";

/** Configurações globais: só lê (a linha é criada uma única vez, na primeira chamada). */
export const getSettings = cache(async () => {
  const found = await db.settings.findUnique({ where: { id: "global" } });
  if (found) return found;
  return db.settings.upsert({ where: { id: "global" }, update: {}, create: { id: "global" } });
});

/** "Centro\nVila Nova, Jardim Alvorada" → ["Centro", "Vila Nova", "Jardim Alvorada"] (sem repetidos) */
export function parseNeighborhoods(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[\n;,]+/)) {
    const name = raw.replace(/\s+/g, " ").trim().slice(0, 60);
    const key = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= 80) break;
  }
  return out;
}

/** Bairros sugeridos enquanto o admin não cadastra a lista oficial */
const DEFAULT_BAIRROS = ["Centro", "Jardim Bela Vista", "Vila Nova", "Jardim São Paulo", "Jardim América", "Zona Rural"];

/**
 * Bairros da cidade (endereço de entrega, taxa por bairro, cadastro da loja): a lista
 * do admin ou, enquanto ela estiver vazia, a lista padrão mais os bairros das lojas.
 */
export const getCityNeighborhoods = cache(async (): Promise<string[]> => {
  const settings = await getSettings();
  const list = parseNeighborhoods(settings.neighborhoods);
  if (list.length) return list;
  const rows = await db.store.findMany({
    // só lojas da própria cidade (Piacatu e vizinhas têm a lista delas)
    where: { deletedAt: null, status: "ACTIVE", isTest: false, city: { equals: HOME_CITY.name, mode: "insensitive" }, state: HOME_CITY.uf },
    distinct: ["neighborhood"],
    select: { neighborhood: true },
  });
  return parseNeighborhoods([...DEFAULT_BAIRROS, ...rows.map((r) => r.neighborhood)].join("\n")).sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );
});
