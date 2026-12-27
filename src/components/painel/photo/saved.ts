"use client";

import { createLocalStore, type LocalStore } from "@/components/site/cart/local-store";
import { hasWork, toDraft, fromDraft, type Work, type WorkDraft } from "./work";
import type { StoreKind } from "@/lib/verticals";

/**
 * A lista lida da foto fica no aparelho, por loja, até gravar, jogar fora ou vencer: fechar a aba (ou o celular fechar
 * o app) não perde a leitura nem as correções. Só tem nomes e preços do cardápio.
 */
type SavedList = WorkDraft & { at: number };
const DAYS = 7 * 86_400_000;
/** o aparelho tem uns 5 MB para o app todo, e a sacola também mora lá */
const MAX_TEXT = 500_000;
/** onde ela ficava antes: na aba */
const OLD = "vitraa:rascunho:ler-cardapio:";

const alive = (v: SavedList) => v.at > Date.now() - DAYS;
const stores = new Map<string, LocalStore<SavedList | null>>();
export function listStore(slug: string): LocalStore<SavedList | null> {
  const known = stores.get(slug);
  if (known) return known;
  const made = createLocalStore<SavedList | null>(`vitraa:ler-cardapio:${slug}`, null, (v) => {
    const s = v as SavedList | null;
    return s && typeof s.at === "number" && Array.isArray(s.rows) && alive(s) ? s : null;
  });
  stores.set(slug, made);
  return made;
}

/** Guarda a lista como está; vazia, tira a que estava. false = não coube no aparelho */
export function keepList(slug: string, w: Work): boolean {
  const store = listStore(slug);
  if (hasWork(w)) {
    const next: SavedList = { at: Date.now(), ...toDraft(w) };
    const text = JSON.stringify(next);
    if (text.length <= MAX_TEXT) {
      store.set(next);
      try {
        if (window.localStorage.getItem(store.key) === text) return true;
      } catch {
        /* aparelho que não deixa guardar */
      }
    }
  }
  // a lista de antes não pode voltar no lugar desta
  store.remove();
  return !hasWork(w);
}
export const forgetList = (slug: string) => listStore(slug).remove();

/** A lista que ficou esperando, ou null */
export function openList(slug: string, kind: StoreKind): Work | null {
  const saved = listStore(slug).get();
  if (saved && alive(saved)) return fromDraft(saved, kind);
  try {
    const old = window.sessionStorage.getItem(OLD + slug);
    window.sessionStorage.removeItem(OLD + slug);
    return old ? fromDraft((JSON.parse(old) as { values?: unknown } | null)?.values, kind) : null;
  } catch {
    return null;
  }
}

/** "28 itens lidos esperando você" */
export function waitingText(saved: WorkDraft | null): string | null {
  const n = saved?.rows.length ?? 0;
  if (n) return `${n === 1 ? "1 item lido" : `${n} itens lidos`} esperando você`;
  return saved?.more?.groups?.length ? "Adicionais lidos esperando você" : null;
}
