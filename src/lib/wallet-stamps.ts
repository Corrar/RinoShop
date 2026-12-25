import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { CardLook } from "./loyalty-look";
import { siteUrl } from "./site";

/* ==========================================================================
   Faixa de selos do Google Wallet: cada cartão tem uma imagem própria, num link
   assinado que leva o id do cartão e a "versão" (selos, prêmios, meta, visual).
   Mudou algo → versão nova → link novo, e o Google busca a imagem de novo.
   Link velho ou adulterado não abre (404). A imagem não tem dado pessoal.
   ========================================================================== */

export type StampsVersionInput = { stamps: number; rewards: number; goal: number; look: CardLook; logoUrl: string | null; coverUrl: string | null };

/** mudou o desenho da faixa no código? troque: os cartões já salvos buscam a imagem nova */
const DESIGN = "2";

/** 12 caracteres de sha256 de tudo o que muda o desenho da faixa */
export function stampsVersion(v: StampsVersionInput): string {
  const l = v.look;
  const parts = [DESIGN, v.stamps, v.rewards, v.goal, l.style, l.color, l.background, l.icon, l.stampFill, l.stampGlyph, l.stampEmpty, v.logoUrl ?? "", l.style === "photo" ? (v.coverUrl ?? "") : ""];
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 12);
}

/** chave derivada do AUTH_SECRET (lida a cada uso: trocar o segredo invalida os links) */
const key = () => createHash("sha256").update(`wallet-stamps:${process.env.AUTH_SECRET ?? ""}`).digest();
const mac = (cardId: string, version: string) => createHmac("sha256", key()).update(`${cardId}.${version}`).digest("base64url");

export function stampsToken(cardId: string, version: string): string {
  return `${cardId}.${version}.${mac(cardId, version)}`;
}

export function readStampsToken(token: string): { cardId: string; version: string } | null {
  const parts = token.replace(/\.png$/, "").split(".");
  if (parts.length !== 3) return null;
  const [cardId, version, sig] = parts;
  if (!/^[a-z0-9]{1,40}$/i.test(cardId) || !/^[0-9a-f]{12}$/.test(version) || !sig) return null;
  const want = Buffer.from(mac(cardId, version));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return { cardId, version };
}

export function stampsUrl(cardId: string, version: string): string {
  return `${siteUrl()}/api/wallet/stamps/${stampsToken(cardId, version)}.png`;
}
