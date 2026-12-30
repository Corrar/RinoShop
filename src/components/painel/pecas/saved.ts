"use client";

import { createLocalStore, type LocalStore } from "@/components/site/cart/local-store";
import { MAX_PIECES } from "@/app/painel/produtos/pecas/input";
import { MAX_MONEY_CENTS } from "@/lib/format";
import { MAX_EXTRA_PHOTOS } from "@/lib/piece-photos";
import type { Choice, Grid } from "./grid";
import type { Link } from "./join";
import { bestMain, isEdited, shotsOf, withShots, type Seen, type Shot } from "./shots";
import { blankCommon, type Common, type Piece } from "./work";

/** As peças ficam no aparelho, por loja, até publicar ou vencer: o celular fechar o app não perde nada. Fotos só pelo endereço. */
type Saved = { at: number; common: Common; pieces: Piece[]; /** o que o ajudante ligou e ainda não juntou; rascunho antigo não tem */ ties?: Link[] };
export type Opened = { common: Common; pieces: Piece[]; ties?: Link[]; /** fotos que não tinham subido: o arquivo ficou para trás */ lost: number };

/** separando as que o ajudante juntou, a lista passa do limite de um envio */
const MOST = MAX_PIECES * (1 + MAX_EXTRA_PHOTOS);
const DAYS = 7 * 86_400_000;
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
const choices = (v: unknown): Choice[] =>
  (Array.isArray(v) ? v : []).flatMap((c: Partial<Choice> | null) => (c && typeof c.id === "string" && typeof c.name === "string" ? [{ id: c.id, name: c.name }] : []));

function readGrid(v: unknown): Grid | undefined {
  const g = v as Partial<Grid> | null | undefined;
  if (!g || typeof g !== "object" || !g.q || typeof g.q !== "object") return undefined;
  return { sizes: choices(g.sizes), colors: choices(g.colors), q: Object.fromEntries(Object.entries(g.q).filter(([, n]) => Number.isInteger(n) && n >= 0)) };
}
/** O que o ajudante leu na foto. Rascunho antigo guardava só o nome */
function readSeen(v: unknown): { ai?: Seen } {
  const o = (typeof v === "string" ? { name: v } : (v ?? {})) as Record<string, unknown>;
  const words = Object.fromEntries((["name", "section", "color"] as const).flatMap((f) => (text(o[f], 80) ? [[f, text(o[f], 80)]] : [])));
  const price = Number.isInteger(o.price) && (o.price as number) > 0 && (o.price as number) <= MAX_MONEY_CENTS ? { price: o.price as number } : {};
  const ai: Seen = { ...words, ...price, ...(o.oneSize === true ? { oneSize: true as const } : {}), ...(o.extra === true ? { extra: true as const } : {}) };
  return Object.keys(ai).length ? { ai } : {};
}
const idOf = (v: unknown): { c?: string } => (text(v, 60) ? { c: text(v, 60) } : {});
const readShot = (v: unknown): Shot[] => {
  const s = v as Partial<Shot> | null;
  return s && typeof s === "object" && typeof s.key === "string" && s.key ? [{ key: s.key, url: typeof s.url === "string" ? s.url : null, ...readSeen(s.ai), ...idOf(s.c), ...(s.joined === true ? { joined: true as const } : {}) }] : [];
};
function readPiece(v: unknown): Piece[] {
  const p = v as Partial<Piece> | null;
  if (!p || typeof p !== "object" || typeof p.key !== "string" || !p.key) return [];
  const own = readGrid(p.own);
  const words = Object.fromEntries((["name", "price", "promo", "section"] as const).flatMap((f) => (typeof p[f] === "string" ? [[f, text(p[f], 80)]] : [])));
  const more = (Array.isArray(p.more) ? p.more : []).flatMap(readShot).slice(0, MAX_EXTRA_PHOTOS);
  const colors = choices(p.colors);
  const photos = { ...(text(p.shot, 40) ? { shot: text(p.shot, 40) } : {}), ...readSeen(p.ai), ...idOf(p.c), ...(more.length ? { more } : {}), ...(colors.length ? { colors } : {}), ...(p.mine === true ? { mine: true as const } : {}) };
  return [{ key: p.key, url: typeof p.url === "string" ? p.url : null, ...photos, ...words, ...(own ? { own } : {}) }];
}
const readTie = (v: unknown): Link[] => {
  const t = v as Partial<Link> | null;
  return t && typeof t.a === "string" && typeof t.b === "string" && (t.kind === "same" || t.kind === "color") ? [{ a: t.a, b: t.b, kind: t.kind }] : [];
};

const stores = new Map<string, LocalStore<Saved | null>>();
export function storeOf(slug: string): LocalStore<Saved | null> {
  const known = stores.get(slug);
  if (known) return known;
  const made = createLocalStore<Saved | null>(`vitraa:novas-pecas:${slug}`, null, (v) => {
    const s = v as Partial<Saved> | null;
    if (!s || typeof s.at !== "number" || !Array.isArray(s.pieces)) return null;
    const c = (s.common ?? blankCommon()) as Partial<Common>;
    const ties = (Array.isArray(s.ties) ? s.ties : []).slice(0, 2 * MOST).flatMap(readTie);
    return { at: s.at, common: { section: text(c.section, 40), price: text(c.price, 20), sizes: choices(c.sizes) }, pieces: s.pieces.slice(0, MOST).flatMap(readPiece), ...(ties.length ? { ties } : {}) };
  });
  stores.set(slug, made);
  return made;
}

export function keepPieces(slug: string, common: Common, pieces: Piece[], ties: Link[] = []) {
  if (pieces.length) storeOf(slug).set({ at: Date.now(), common, pieces, ...(ties.length ? { ties } : {}) });
  else forgetPieces(slug);
}
export const forgetPieces = (slug: string) => storeOf(slug).remove();

const kept = (p: Piece) => Boolean(p.url) || isEdited(p);
/** Sem as fotos que não subiram; se era a principal, entra outra. Sem nenhuma, a peça espera a foto */
function onlySent(p: Piece): Piece {
  const sent = shotsOf(p).filter((s) => s.url);
  if (!sent.length || sent.length === shotsOf(p).length) return sent.length ? p : withShots(p, shotsOf(p).slice(0, 1));
  const { joined: _joined, ...main } = sent[0].key === shotsOf(p)[0].key ? sent[0] : bestMain(sent);
  void _joined;
  return withShots(p, [main, ...sent.filter((s) => s.key !== main.key)]);
}
/** Quantas peças esperam em "Novas peças": a lista do painel avisa */
export const piecesWaiting = (slug: string): number => openPieces(slug)?.pieces.length ?? 0;
/** O que ficou esperando, ou null */
export function openPieces(slug: string): Opened | null {
  const s = storeOf(slug).get();
  if (!s || s.at < Date.now() - DAYS || !s.pieces.length) return null;
  const pieces = s.pieces.map(onlySent).filter(kept);
  const extra = s.pieces.reduce((n, p) => n + (p.more ?? []).filter((x) => !x.url).length, 0);
  return { common: s.common, pieces, lost: s.pieces.length - pieces.length + extra, ...(s.ties ? { ties: s.ties } : {}) };
}
