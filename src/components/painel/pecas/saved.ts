"use client";

import { createLocalStore, type LocalStore } from "@/components/site/cart/local-store";
import { MAX_PIECES } from "@/app/painel/produtos/pecas/input";
import type { Choice, Grid } from "./grid";
import { blankCommon, type Common, type Piece } from "./work";

/** As peças ficam no aparelho, por loja, até publicar ou vencer: o celular fechar o app não perde nada. Fotos só pelo endereço. */
type Saved = { at: number; common: Common; pieces: Piece[] };
export type Opened = { common: Common; pieces: Piece[]; /** fotos que não tinham subido: o arquivo ficou para trás */ lost: number };

const DAYS = 7 * 86_400_000;
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
const choices = (v: unknown): Choice[] =>
  (Array.isArray(v) ? v : []).flatMap((c: Partial<Choice> | null) => (c && typeof c.id === "string" && typeof c.name === "string" ? [{ id: c.id, name: c.name }] : []));

function readGrid(v: unknown): Grid | undefined {
  const g = v as Partial<Grid> | null | undefined;
  if (!g || typeof g !== "object" || !g.q || typeof g.q !== "object") return undefined;
  return { sizes: choices(g.sizes), colors: choices(g.colors), q: Object.fromEntries(Object.entries(g.q).filter(([, n]) => Number.isInteger(n) && n >= 0)) };
}
function readPiece(v: unknown): Piece[] {
  const p = v as Partial<Piece> | null;
  if (!p || typeof p !== "object" || typeof p.key !== "string" || !p.key) return [];
  const own = readGrid(p.own);
  const words = Object.fromEntries((["ai", "name", "price", "promo", "section"] as const).flatMap((f) => (typeof p[f] === "string" ? [[f, text(p[f], 80)]] : [])));
  return [{ key: p.key, url: typeof p.url === "string" ? p.url : null, ...words, ...(own ? { own } : {}) }];
}

const stores = new Map<string, LocalStore<Saved | null>>();
export function storeOf(slug: string): LocalStore<Saved | null> {
  const known = stores.get(slug);
  if (known) return known;
  const made = createLocalStore<Saved | null>(`vitraa:novas-pecas:${slug}`, null, (v) => {
    const s = v as Partial<Saved> | null;
    if (!s || typeof s.at !== "number" || !Array.isArray(s.pieces)) return null;
    const c = (s.common ?? blankCommon()) as Partial<Common>;
    return { at: s.at, common: { section: text(c.section, 40), price: text(c.price, 20), sizes: choices(c.sizes) }, pieces: s.pieces.slice(0, MAX_PIECES).flatMap(readPiece) };
  });
  stores.set(slug, made);
  return made;
}

export function keepPieces(slug: string, common: Common, pieces: Piece[]) {
  if (pieces.length) storeOf(slug).set({ at: Date.now(), common, pieces });
  else forgetPieces(slug);
}
export const forgetPieces = (slug: string) => storeOf(slug).remove();

const kept = (p: Piece) => Boolean(p.url || p.name || p.price || p.promo || p.section || p.own);
/** Quantas peças esperam em "Novas peças": a lista do painel avisa */
export const piecesWaiting = (slug: string): number => openPieces(slug)?.pieces.length ?? 0;
/** O que ficou esperando, ou null */
export function openPieces(slug: string): Opened | null {
  const s = storeOf(slug).get();
  if (!s || s.at < Date.now() - DAYS || !s.pieces.length) return null;
  const pieces = s.pieces.filter(kept);
  return { common: s.common, pieces, lost: s.pieces.length - pieces.length };
}
