import { storedKeys } from "./local-store";

/* Chave de cada envio de pedido, por loja. Se a resposta se perder (rede, app fechado no meio), o próximo
   envio leva a mesma chave e o servidor devolve o pedido já criado, em vez de criar outro. Fica no aparelho,
   e não na aba: no celular, fechar o app apaga o que é da aba, mas a sacola continua cheia. */

const PREFIX = "vitraa:order-key:";
const nameOf = (storeId: string) => PREFIX + storeId;

/** contado do último envio; depois disso é outro pedido (o mesmo almoço, pedido de novo no jantar) */
const KEEP_MS = 2 * 60 * 60_000;

type Pending = { key: string; at: number };

/** aparelho que não deixa gravar: a chave vale enquanto a página estiver aberta */
const memory = new Map<string, Pending>();

function read(storeId: string): Pending | null {
  try {
    const v = JSON.parse(localStorage.getItem(nameOf(storeId)) ?? "null") as Partial<Pending> | null;
    // gravada errado, o servidor recusaria todos os envios
    return v && typeof v.key === "string" && /^[\w-]{16,64}$/.test(v.key) && typeof v.at === "number" ? { key: v.key, at: v.at } : null;
  } catch {
    return null;
  }
}

/** Chave do envio que ficou sem resposta ("" = não há: o próximo envio é um pedido novo) */
export function pendingKey(storeId: string): string {
  const p = memory.get(storeId) ?? read(storeId);
  // o relógio do celular pode ser acertado para trás entre um envio e outro
  return p && Math.abs(Date.now() - p.at) < KEEP_MS ? p.key : "";
}

/** Guarda antes de enviar; null = o servidor confirmou o pedido */
export function setPendingKey(storeId: string, key: string | null) {
  memory.delete(storeId);
  try {
    if (key) localStorage.setItem(nameOf(storeId), JSON.stringify({ key, at: Date.now() } satisfies Pending));
    else localStorage.removeItem(nameOf(storeId));
  } catch {
    if (key) memory.set(storeId, { key, at: Date.now() });
  }
}

/** A conta saiu do aparelho: as chaves dela não servem para mais ninguém */
export function clearPendingKeys() {
  const ids = [...memory.keys(), ...storedKeys(PREFIX, () => localStorage).map((k) => k.slice(PREFIX.length))];
  ids.forEach((id) => setPendingKey(id, null));
}

export function newKey() {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }
}
