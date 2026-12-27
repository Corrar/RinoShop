import "server-only";
import { createHmac, hkdfSync } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { mobileForms, onlyDigits, phoneDigits } from "./utils";

/* ==========================================================================
   Marca de quem apagou a conta, por 12 meses. Serve só para três perguntas:
   - CUSTOMER: este WhatsApp ou e-mail já foi cliente desta loja? (alvo = loja)
   - COUPON: já usou este cupom de uma vez por cliente? (alvo = cupom)
   - BANNED: é de uma loja que estava suspensa ou recusada? (sem alvo)
   Fica gravado só um código embaralhado (HMAC). O motivo, o alvo e o tipo do dado
   entram no cálculo: duas marcas da mesma pessoa não se ligam uma à outra.
   A chave sai do AUTH_SECRET: se ele for trocado, as marcas guardadas param de valer.
   ========================================================================== */

export type MarkKind = "CUSTOMER" | "COUPON" | "BANNED";
export type Who = {
  phones?: (string | null | undefined)[];
  emails?: (string | null | undefined)[];
  documents?: (string | null | undefined)[];
};

export const MARK_MONTHS = 12;

function key(): Buffer {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) throw new Error("AUTH_SECRET vazio: não dá para calcular a marca.");
  return Buffer.from(hkdfSync("sha256", secret, "", "vitraa-erased-mark", 32));
}

/** O mesmo WhatsApp com 55, zero na frente ou sem o nono dígito dá o mesmo código. Fixo não se confunde com celular */
const phoneKey = (raw: string | null | undefined) => {
  const d = phoneDigits(raw);
  return d.length < 10 ? null : mobileForms(d)[0];
};
const emailKey = (raw: string | null | undefined) => raw?.trim().toLowerCase() || null;
const documentKey = (raw: string | null | undefined) => {
  const d = onlyDigits(raw);
  return d.length === 11 || d.length === 14 ? d : null;
};

/** Códigos destes dados para um motivo e um alvo, sem repetir e em ordem (duas exclusões juntas não se travam) */
export function markHashes(kind: MarkKind, target: string, who: Who): string[] {
  const values = [
    ...(who.phones ?? []).map((v) => ["phone", phoneKey(v)] as const),
    ...(who.emails ?? []).map((v) => ["email", emailKey(v)] as const),
    ...(who.documents ?? []).map((v) => ["document", documentKey(v)] as const),
  ].filter(([, v]) => v);
  if (!values.length) return [];
  const k = key();
  return [...new Set(values.map(([type, v]) => createHmac("sha256", k).update(JSON.stringify([kind, target, type, v])).digest("base64url")))].sort();
}

/** Só o dia: a hora juntaria as marcas de uma mesma exclusão */
export const markExpiry = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + MARK_MONTHS, now.getUTCDate() + 1));

/** Grava as marcas (dentro da transação de quem apaga). A que já existia ganha o prazo novo */
export async function saveMarks(tx: Prisma.TransactionClient, hashes: readonly string[], now = new Date()): Promise<void> {
  const list = [...new Set(hashes)].sort();
  if (!list.length) return;
  const expiresAt = markExpiry(now);
  const added = await tx.erasedMark.createMany({ data: list.map((hash) => ({ hash, expiresAt })), skipDuplicates: true });
  if (added.count < list.length) await tx.erasedMark.updateMany({ where: { hash: { in: list }, expiresAt: { lt: expiresAt } }, data: { expiresAt } });
}

/** Algum destes dados tem marca ainda no prazo? */
export async function hasMark(client: Prisma.TransactionClient, kind: MarkKind, target: string, who: Who, now = new Date()): Promise<boolean> {
  const hashes = markHashes(kind, target, who);
  return hashes.length > 0 && (await client.erasedMark.count({ where: { hash: { in: hashes }, expiresAt: { gt: now } } })) > 0;
}

/** Dados da loja e do dono que viram marca quando ela sai barrada, e que são conferidos num cadastro novo */
export const storeMarkSelect = { document: true, whatsapp: true, phone: true, email: true, owner: { select: { email: true, phone: true } } } as const;
type MarkedStore = Record<"document" | "whatsapp" | "phone" | "email", string | null> & { owner: { email: string; phone: string | null } };
export const storeWho = (s: MarkedStore): Who => ({ documents: [s.document], phones: [s.whatsapp, s.phone, s.owner.phone], emails: [s.email, s.owner.email] });

/** Uma pessoa olhou e aprovou a loja: a marca destes dados já cumpriu o papel dela */
export const clearBannedMarks = (tx: Prisma.TransactionClient, s: MarkedStore) => tx.erasedMark.deleteMany({ where: { hash: { in: markHashes("BANNED", "", storeWho(s)) } } });

/** Faxina diária: some o que passou do prazo */
export const purgeMarks = async (now = new Date()): Promise<number> => (await db.erasedMark.deleteMany({ where: { expiresAt: { lte: now } } })).count;
