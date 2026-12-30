import type { Deed } from "@/lib/store-guide/deeds/types";

/* O Desfazer das últimas ordens, por loja, guardado na aba: recarregar a página não o perde. Só as ordens contrárias,
   nunca o que foi escrito na conversa. Quem confere se ainda vale é o servidor: valor que mudou depois não volta. */

const KEY = "vitraa:desfazer:";
const MOST = 10;
/** toda ordem que um Desfazer pode levar: ordem nova sem lugar aqui não compila (o contrário de criar é esconder) */
const KINDS: Record<Exclude<Deed["kind"], "add">, true> = { price: true, months: true, packs: true, time: true, return: true, name: true, show: true, hours: true, about: true, open: true, close: true };
type Tab = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const isDeed = (d: unknown): d is Deed => typeof d === "object" && d !== null && Object.hasOwn(KINDS, String((d as Deed).kind));

/** A mais nova no fim. Estragado ou sem permissão = nada */
export function readUndos(storeId: string, tab?: Tab): Deed[][] {
  try {
    const list: unknown = JSON.parse((tab ?? sessionStorage).getItem(KEY + storeId) ?? "[]");
    return Array.isArray(list) && list.every((u) => Array.isArray(u) && u.length > 0 && u.every(isDeed)) ? (list as Deed[][]) : [];
  } catch {
    return [];
  }
}
export function writeUndos(storeId: string, undos: readonly Deed[][], tab?: Tab) {
  try {
    const at = tab ?? sessionStorage;
    if (undos.length) at.setItem(KEY + storeId, JSON.stringify(undos.slice(-MOST)));
    else at.removeItem(KEY + storeId);
  } catch {
    /* sem espaço ou sem permissão: vale só até recarregar */
  }
}
