/**
 * Endereços de entrega guardados na conta do cliente (até 5).
 * Regras em docs/superpowers/specs/2026-12-18-enderecos-na-conta-design.md.
 */
import { z } from "zod";
import { db } from "@/lib/db";
import { addressKey } from "@/lib/address-sync";
import { SERVED_CITIES, servedCityByName } from "@/lib/served-cities";

export const MAX_SAVED_ADDRESSES = 5;

export class SavedAddressError extends Error {}

export type SavedAddressView = {
  id: string;
  label: string;
  street: string;
  number: string;
  neighborhood: string;
  reference: string;
  city: string;
  lastUsedAt: string;
};

const citySlugs = SERVED_CITIES.map((c) => c.slug) as [string, ...string[]];
const oneLine = (max: number) =>
  z
    .string()
    .max(max * 2)
    .default("")
    .transform((v) => v.replace(/\s+/g, " ").trim().slice(0, max));

export const savedAddressSchema = z.object({
  label: oneLine(20),
  street: z
    .string()
    .transform((v) => v.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(3).max(120).regex(/^[\p{L}\p{N}]/u)),
  number: oneLine(12),
  neighborhood: oneLine(60),
  reference: oneLine(140),
  city: z.enum(citySlugs),
});

const select = { id: true, label: true, street: true, number: true, neighborhood: true, reference: true, city: true, lastUsedAt: true } as const;
type Row = { id: string; label: string; street: string; number: string; neighborhood: string; reference: string; city: string; lastUsedAt: Date };
const view = (r: Row): SavedAddressView => ({ ...r, lastUsedAt: r.lastUsedAt.toISOString() });
const notFound = () => new SavedAddressError("Endereço não encontrado.");

/** Endereços da conta, do usado por último para o mais antigo */
export async function listSavedAddresses(userId: string): Promise<SavedAddressView[]> {
  const rows = await db.savedAddress.findMany({ where: { userId }, orderBy: { lastUsedAt: "desc" }, select });
  return rows.map(view);
}

/**
 * Salva um endereço na conta. Com `id`, atualiza aquele (e só se for desta conta).
 * Sem `id`, o mesmo endereço (rua + número + cidade) é atualizado em vez de duplicar.
 * Limite de 5: o manual recusa; o que vem de um pedido troca o usado há mais tempo.
 */
export async function saveSavedAddress(userId: string, raw: unknown, opts: { id?: string; fromOrder?: boolean } = {}): Promise<SavedAddressView> {
  const parsed = savedAddressSchema.safeParse(raw);
  if (!parsed.success) throw new SavedAddressError("Confira o endereço.");
  const { label, ...parts } = parsed.data;
  const key = addressKey(parts);
  const now = new Date();

  return db.$transaction(async (tx) => {
    const mine = await tx.savedAddress.findMany({ where: { userId }, orderBy: { lastUsedAt: "asc" }, select });

    if (opts.id) {
      const target = mine.find((a) => a.id === opts.id);
      if (!target) throw notFound();
      const twins = mine.filter((a) => a.id !== target.id && addressKey(a) === key).map((a) => a.id);
      if (twins.length) await tx.savedAddress.deleteMany({ where: { userId, id: { in: twins } } });
      const row = await tx.savedAddress.update({
        where: { id: target.id },
        data: { ...parts, ...(label ? { label } : {}), lastUsedAt: now },
        select,
      });
      return view(row);
    }

    const same = mine.find((a) => addressKey(a) === key);
    if (same) {
      const row = await tx.savedAddress.update({
        where: { id: same.id },
        data: { ...parts, ...(label && !opts.fromOrder ? { label } : {}), lastUsedAt: now },
        select,
      });
      return view(row);
    }

    if (mine.length >= MAX_SAVED_ADDRESSES) {
      if (!opts.fromOrder) throw new SavedAddressError(`Você já tem ${MAX_SAVED_ADDRESSES} endereços. Apague um para salvar outro.`);
      const drop = mine.slice(0, mine.length - MAX_SAVED_ADDRESSES + 1).map((a) => a.id);
      await tx.savedAddress.deleteMany({ where: { userId, id: { in: drop } } });
    }
    const row = await tx.savedAddress.create({
      data: { userId, ...parts, label: label || (mine.length === 0 ? "Casa" : "Endereço"), lastUsedAt: now },
      select,
    });
    return view(row);
  });
}

/** Passou a usar este endereço: sobe para o topo da lista */
export async function touchSavedAddress(userId: string, id: string) {
  const r = await db.savedAddress.updateMany({ where: { id, userId }, data: { lastUsedAt: new Date() } });
  if (!r.count) throw notFound();
}

export async function renameSavedAddress(userId: string, id: string, label: string) {
  const clean = label.replace(/\s+/g, " ").trim().slice(0, 20);
  if (!clean) throw new SavedAddressError("Dê um nome ao endereço.");
  const r = await db.savedAddress.updateMany({ where: { id, userId }, data: { label: clean } });
  if (!r.count) throw notFound();
}

export async function deleteSavedAddress(userId: string, id: string) {
  const r = await db.savedAddress.deleteMany({ where: { id, userId } });
  if (!r.count) throw notFound();
}

/**
 * Pedido com entrega de quem tem conta: guarda o endereço na conta, na cidade da loja.
 * Nunca lança erro (roda depois de responder ao cliente): qualquer falha só não guarda.
 */
export async function rememberOrderAddress(
  userId: string,
  storeId: string,
  address: string,
  parts: { street: string; number: string; neighborhood: string; reference: string },
): Promise<SavedAddressView | null> {
  try {
    const street = parts.street.trim();
    if (!street || !address.trim().startsWith(street)) return null;
    const store = await db.store.findUnique({ where: { id: storeId }, select: { city: true, state: true } });
    const city = store && servedCityByName(store.city, store.state);
    if (!city) return null;
    return await saveSavedAddress(userId, { ...parts, label: "", city: city.slug }, { fromOrder: true });
  } catch (e) {
    console.error("rememberOrderAddress", e);
    return null;
  }
}
