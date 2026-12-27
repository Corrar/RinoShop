import "server-only";
import { Prisma, type CourierFileKind, type CourierProfile } from "@prisma/client";
import { db } from "@/lib/db";
import { retryLockConflict } from "@/lib/lock-retry";
import { prepareImage, sniffImageType, UploadError } from "@/lib/storage";
import { activeStaff } from "@/lib/store-team";
import { network } from "./gate";
import { announce } from "./notify";
import { inNetwork, PHOTO_STORE, photoSeenBy } from "./photo";
import { courierView } from "./rules";
import { openBytes, sealBytes } from "./secret";
import type { Fail, Result, Tx } from "./types";

/** Documentos e fotos do motoboy: sempre cifrados, nunca em Upload (que é público). */

const HOUR = 3_600_000;
/** depois disto nem o dono do Vitraa abre, mesmo que a faxina não tenha rodado */
export const FILE_READ_MS = 5 * 24 * HOUR;
/** a faxina diária apaga o que tem mais que isto */
export const FILE_KEEP_MS = 4 * 24 * HOUR;
/** no envio do cadastro, os documentos precisam ser recentes: sobra tempo para conferir */
export const FILE_FRESH_MS = 24 * HOUR;
export const PDF_MAX_BYTES = 3 * 1024 * 1024;

/** tudo menos a foto do perfil: sai na decisão */
export const DOC_KINDS = ["CNH", "CNH_BACK", "SELFIE", "COURSE", "BIKE_DOC"] as const satisfies CourierFileKind[];
/** o que o motoboy manda. A foto de quem já está na rede vira PHOTO_NEW aqui dentro */
export const SEND_KINDS = [...DOC_KINDS, "PHOTO"] as const satisfies CourierFileKind[];
const PDF_KINDS: readonly CourierFileKind[] = ["CNH", "COURSE", "BIKE_DOC"];

/* ---------- usados também em profile.ts e check.ts ---------- */

/**
 * Erro do banco pode trazer a linha inteira na mensagem, e o registro de erros guarda a mensagem: aqui ele
 * vira só o nome do passo e o código. Nenhum valor do cadastro sai daqui.
 */
export async function noLeak<T>(step: string, run: () => Promise<T>): Promise<T> {
  try {
    return await retryLockConflict(run);
  } catch (e) {
    throw new Error(`Rede de motoboys: ${step} falhou (${(e as { code?: string })?.code ?? (e instanceof Error ? e.name : "erro")}).`);
  }
}

/** Trava a linha do cadastro e lê de novo. Toda mudança passa por aqui, na ordem das travas da rede */
export async function lockProfile(tx: Tx, by: { id: string } | { userId: string }): Promise<CourierProfile | null> {
  await tx.$queryRaw`SELECT 1 FROM "CourierProfile" WHERE ${"id" in by ? Prisma.sql`"id" = ${by.id}` : Prisma.sql`"userId" = ${by.userId}`} FOR UPDATE`;
  return tx.courierProfile.findUnique({ where: by });
}

/* ---------- guardar ---------- */

/** O nome do lugar entra na cifra: um arquivo copiado para outro cadastro ou outro tipo não abre */
const place = (profileId: string, kind: CourierFileKind) => `file:${profileId}:${kind === "PHOTO_NEW" ? "PHOTO" : kind}`;
export const sealFile = (profileId: string, kind: CourierFileKind, bytes: Uint8Array) => sealBytes(bytes, place(profileId, kind));

const startsWith = (b: Uint8Array, text: string) => Buffer.from(b.subarray(0, text.length)).toString("latin1") === text;

/** PDF com senha não abre na conferência: a referência à senha fica legível no fim do arquivo */
const lockedPdf = (raw: Uint8Array) => /\/Encrypt\s*(\d+\s+\d+\s+R|<<)/.test(Buffer.from(raw).toString("latin1"));

async function prepare(kind: CourierFileKind, raw: Uint8Array): Promise<{ bytes: Uint8Array; type: string } | Fail> {
  const no = (message: string): Fail => ({ ok: false, message });
  if (startsWith(raw, "%PDF-")) {
    if (!PDF_KINDS.includes(kind)) return no("Aqui precisa ser uma foto, não um PDF.");
    if (raw.length > PDF_MAX_BYTES) return no("PDF muito grande (máx. 3 MB).");
    if (lockedPdf(raw)) return no("Este PDF tem senha. Mande o arquivo sem senha ou uma foto.");
    return { bytes: raw, type: "application/pdf" };
  }
  const image = sniffImageType(raw);
  if (!image || image === "image/gif") return no(raw.length === 0 ? "O arquivo está vazio." : PDF_KINDS.includes(kind) ? "Formato não aceito. Mande PDF, JPG ou PNG." : "Formato não aceito. Mande JPG ou PNG.");
  try {
    // refeita: sai a localização e o que mais vier escondido
    return await prepareImage(raw);
  } catch (e) {
    if (e instanceof UploadError) return no(e.message);
    throw new Error("Rede de motoboys: a imagem não foi preparada.");
  }
}

/** Por que este cadastro não recebe arquivo agora; null = recebe */
function closedFor(p: CourierProfile, now: Date): Fail | null {
  if (p.status === "DRAFT" || p.status === "FIX" || inNetwork(p, now)) return null;
  return { ok: false, code: "NOT_ALLOWED", message: p.status === "PENDING" ? "Seu cadastro está em conferência. Espere a resposta para trocar arquivos." : courierView(p, now).text };
}

/** O instante é o nome do envio: dois no mesmo milissegundo não podem ter o mesmo */
export const nextSent = (last: Date | null, now: Date) => (last && last >= now ? new Date(last.getTime() + 1) : now);

/** Quem está na rede não sai do ar: o arquivo novo espera a conferência e o cadastro volta para a fila */
export async function saveCourierFile(profileId: string, kind: CourierFileKind, raw: Uint8Array): Promise<Result<{ kind: CourierFileKind; size: number }>> {
  const now = new Date();
  const missing: Fail = { ok: false, message: "Comece seu cadastro primeiro.", code: "NOT_FOUND" };
  if ((await network()).mode === "OFF") return { ok: false, message: "A rede de motoboys está desligada agora.", code: "NOT_ALLOWED" };
  const before = await db.courierProfile.findUnique({ where: { id: profileId } });
  if (!before) return missing;
  const closed = closedFor(before, now);
  if (closed) return closed;
  const file = await prepare(kind, raw);
  if ("ok" in file) return file;
  const size = file.bytes.length;
  const r = await noLeak("guardar arquivo", () =>
    db.$transaction(async (tx) => {
      const p = await lockProfile(tx, { id: profileId });
      if (!p) return missing;
      // pode ter mudado enquanto a imagem era preparada
      const late = closedFor(p, now);
      if (late) return late;
      const member = inNetwork(p, now);
      const as: CourierFileKind = member && kind === "PHOTO" ? "PHOTO_NEW" : kind;
      const row = { type: file.type, size, data: sealFile(profileId, as, file.bytes), createdAt: now };
      await tx.courierFile.upsert({ where: { profileId_kind: { profileId, kind: as } }, update: row, create: { profileId, kind: as, ...row } });
      if (member) await tx.courierProfile.update({ where: { id: profileId }, data: { submittedAt: nextSent(p.submittedAt, now), ...(p.status === "APPROVED" ? { statusReason: "" } : {}) } });
      return { ok: true as const, kind: as, size, member };
    }),
  );
  if (!r.ok) return r;
  // a cada arquivo: a conferência que estava lendo o anterior não vale mais
  if (r.member) announce({ kind: "PROFILE_SENT", profileId });
  return { ok: true, kind: r.kind, size };
}

/* ---------- abrir ---------- */

/**
 * O que o agente lê (auto-check/run.ts): os documentos deste envio e, na primeira entrada, a foto do perfil. null =
 * algum não abre ou já passou do prazo. Nunca sai para uma tela.
 */
export async function filesToRead(profileId: string, first: boolean, now: Date): Promise<{ kind: CourierFileKind; type: string; bytes: Uint8Array }[] | null> {
  const rows = await db.courierFile.findMany({ where: { profileId, ...(first ? {} : { kind: { not: "PHOTO" } }) }, orderBy: { kind: "asc" } });
  const out = rows.map((f) => ({ kind: f.kind, type: f.type, bytes: now.getTime() - f.createdAt.getTime() > FILE_READ_MS ? null : openBytes(f.data, place(profileId, f.kind)) }));
  return out.every((f): f is typeof f & { bytes: NonNullable<typeof f.bytes> } => f.bytes !== null) ? out : null;
}

/** A regra é a de photo.ts, com todas as lojas da pessoa */
async function shopSeesPhoto(p: CourierProfile, viewerId: string, now: Date): Promise<boolean> {
  const stores = await db.store.findMany({
    where: { deletedAt: null, OR: [{ ownerId: viewerId }, { staff: { some: { userId: viewerId, role: "ATTENDANT", ...activeStaff(now) } } }] },
    select: PHOTO_STORE,
  });
  return (await photoSeenBy(stores.map((store) => ({ store, as: store.ownerId === viewerId ? "OWNER" : "ATTENDANT" })), [p], now)).has(p.id);
}

/** null = não existe, venceu ou quem pede não pode ver: a rota responde 404 nos três casos */
export async function readCourierFile(profileId: string, kind: CourierFileKind, viewer: { id: string; role: string }, now: Date): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (!profileId || profileId.length > 40) return null;
  const p = await db.courierProfile.findUnique({ where: { id: profileId } });
  if (!p) return null;
  const admin = viewer.role === "ADMIN";
  const own = p.userId === viewer.id;
  const doc = kind !== "PHOTO";
  if (doc ? !(admin || (own && kind === "PHOTO_NEW")) : !(admin || own || (await shopSeesPhoto(p, viewer.id, now)))) return null;
  if (doc && !p.submittedAt) return null;
  const f = await db.courierFile.findUnique({ where: { profileId_kind: { profileId, kind } } });
  if (!f || (doc && now.getTime() - f.createdAt.getTime() > FILE_READ_MS)) return null;
  const bytes = openBytes(f.data, place(profileId, kind));
  if (!bytes) return null;
  // sem o registro, não abre
  if (doc && admin) await db.courierEvent.create({ data: { profileId, actorId: viewer.id, kind: "FILE_OPEN", data: { file: kind } } });
  return { bytes, type: f.type };
}
