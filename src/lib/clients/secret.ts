import "server-only";
import type { z } from "zod";
import { makeVault, vaultReady } from "@/lib/vault";

/** Cofre das fichas de pacientes. O lugar leva a loja: um bloco copiado para outra loja não abre */
const vault = makeVault("vitraa-health");
export const clientsReady = vaultReady;

/** light: a ficha curta de Clientes (light.ts). Uma não abre como a outra */
export type Place = "light" | "client" | "record" | "report" | "intake";
const field = (place: Place, storeId: string, id: string) => `${place}:${storeId}:${id}`;

export const sealJson = (place: Place, storeId: string, id: string, value: unknown): string => vault.seal(JSON.stringify(value), field(place, storeId, id));

/** null = não abriu, ou não é o que devia estar ali */
export function openJson<T extends z.ZodTypeAny>(place: Place, storeId: string, id: string, sealed: string, schema: T): z.infer<T> | null {
  const text = vault.open(sealed, field(place, storeId, id));
  if (text === null) return null;
  try {
    return schema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}

/** Código do link do relatório ou do que o paciente preenche: o banco guarda só isto */
export const linkHash = (token: string): string => vault.code("link", token);
