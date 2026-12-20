import "server-only";
import { db } from "@/lib/db";
import { openToken, sealToken } from "@/lib/oauth";
import { saveImageBytes } from "@/lib/storage";
import { MAX_UPLOAD_BYTES } from "@/lib/upload-limits";
import { INSTAGRAM_POSTS_MAX } from "./links";
import { pickApiMedia, isInstagramCdn } from "./meta";
import { InstagramAuthError, fetchRecentMedia, instagramApiEnabled, refreshInstagramToken } from "./api";

/* ==========================================================================
   Opção 2: posts da conta conectada. A sincronização traz os posts mais
   recentes, baixa as fotos para o nosso armazenamento (o endereço do Instagram
   expira) e troca os posts "API" da loja. O cron renova o token antes dos 60 dias.
   ========================================================================== */

const RECONNECT = "O Instagram não aceitou mais o acesso. Conecte de novo para os posts voltarem a atualizar.";
const FAILED = "Não deu para buscar os posts no Instagram agora. Tentamos de novo mais tarde.";

/** quando o token tem menos que isto de validade, o cron renova */
const REFRESH_BEFORE_MS = 10 * 86400_000;
/** a Meta só renova token com mais de 24 horas */
const MIN_TOKEN_AGE_MS = 25 * 3600_000;
/** intervalo entre sincronizações automáticas */
const SYNC_EVERY_MS = 20 * 3600_000;

async function download(url: string): Promise<string> {
  if (!isInstagramCdn(url)) throw new Error("foto fora do CDN do Instagram");
  // sem seguir redirecionamento: a foto tem de vir do endereço conferido
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!res.ok) throw new Error(`foto: ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_UPLOAD_BYTES) throw new Error("foto grande demais");
  return saveImageBytes(bytes);
}

export type SyncResult = { ok: true; count: number } | { ok: false; reason: "none" | "auth" | "error" };

export async function syncInstagramStore(storeId: string): Promise<SyncResult> {
  const conn = await db.instagramConnection.findUnique({ where: { storeId }, select: { accessToken: true } });
  if (!conn) return { ok: false, reason: "none" };
  const token = openToken(conn.accessToken);
  if (!token) {
    await db.instagramConnection.update({ where: { storeId }, data: { lastError: RECONNECT } });
    return { ok: false, reason: "auth" };
  }
  try {
    const picked = pickApiMedia(await fetchRecentMedia(token, INSTAGRAM_POSTS_MAX * 2), INSTAGRAM_POSTS_MAX);
    const existing = await db.instagramPost.findMany({ where: { storeId, source: "API" }, select: { shortcode: true, imageUrl: true } });
    const kept = new Map(existing.filter((e) => e.imageUrl).map((e) => [e.shortcode, e.imageUrl!]));

    const rows: { mediaId: string; kind: string; shortcode: string; imageUrl: string; caption: string; postedAt: Date | null }[] = [];
    for (const m of picked) {
      const imageUrl = kept.get(m.shortcode) ?? (await download(m.imageSource).catch(() => null));
      if (imageUrl) rows.push({ mediaId: m.mediaId, kind: m.kind, shortcode: m.shortcode, imageUrl, caption: m.caption, postedAt: m.postedAt });
    }

    await db.$transaction([
      db.instagramPost.deleteMany({ where: { storeId, source: "API" } }),
      db.instagramPost.createMany({ data: rows.map((r, i) => ({ ...r, storeId, source: "API", sortOrder: i })) }),
      db.instagramConnection.update({ where: { storeId }, data: { lastSyncAt: new Date(), lastError: null } }),
    ]);
    return { ok: true, count: rows.length };
  } catch (e) {
    const auth = e instanceof InstagramAuthError;
    await db.instagramConnection.update({ where: { storeId }, data: { lastError: auth ? RECONNECT : FAILED } });
    return { ok: false, reason: auth ? "auth" : "error" };
  }
}

/** Grava a conta recém-conectada (token cifrado) e já traz os posts */
export async function connectInstagram(storeId: string, c: { accessToken: string; expiresAt: Date; igUserId: string; username: string }) {
  const data = { igUserId: c.igUserId, username: c.username, accessToken: sealToken(c.accessToken), tokenExpiresAt: c.expiresAt, lastError: null };
  await db.instagramConnection.upsert({ where: { storeId }, create: { storeId, ...data }, update: data });
  return syncInstagramStore(storeId);
}

/** Desconecta: apaga o token e os posts que vieram da conta (os links colados ficam) */
export async function disconnectInstagram(storeId: string) {
  await db.$transaction([
    db.instagramPost.deleteMany({ where: { storeId, source: "API" } }),
    db.instagramConnection.deleteMany({ where: { storeId } }),
  ]);
}

/** Aviso da Meta (desautorizar ou apagar dados): desconecta todas as lojas dessa conta */
export async function forgetInstagramUser(igUserId: string): Promise<number> {
  const conns = await db.instagramConnection.findMany({ where: { igUserId }, select: { storeId: true } });
  for (const c of conns) await disconnectInstagram(c.storeId);
  return conns.length;
}

/** Cron: renova tokens perto de vencer e sincroniza as contas atrasadas, dentro do tempo dado */
export async function maintainInstagram({ budgetMs }: { budgetMs: number }) {
  const out = { refreshed: 0, synced: 0, failed: 0 };
  if (!instagramApiEnabled()) return out;
  const start = Date.now();
  const now = new Date();
  const conns = await db.instagramConnection.findMany({
    where: {
      OR: [
        { tokenExpiresAt: { lt: new Date(now.getTime() + REFRESH_BEFORE_MS) } },
        { lastSyncAt: null },
        { lastSyncAt: { lt: new Date(now.getTime() - SYNC_EVERY_MS) } },
      ],
    },
    orderBy: { tokenExpiresAt: "asc" },
    take: 200,
    select: { storeId: true, accessToken: true, tokenExpiresAt: true, createdAt: true, updatedAt: true },
  });
  for (const c of conns) {
    if (Date.now() - start > budgetMs) break;
    const token = openToken(c.accessToken);
    const near = c.tokenExpiresAt.getTime() - now.getTime() < REFRESH_BEFORE_MS;
    const oldEnough = now.getTime() - c.createdAt.getTime() > MIN_TOKEN_AGE_MS;
    if (token && near && oldEnough && c.tokenExpiresAt > now) {
      try {
        const fresh = await refreshInstagramToken(token);
        await db.instagramConnection.update({ where: { storeId: c.storeId }, data: { accessToken: sealToken(fresh.accessToken), tokenExpiresAt: fresh.expiresAt } });
        out.refreshed++;
      } catch (e) {
        if (e instanceof InstagramAuthError) await db.instagramConnection.update({ where: { storeId: c.storeId }, data: { lastError: RECONNECT } });
        out.failed++;
        continue;
      }
    }
    const r = await syncInstagramStore(c.storeId);
    if (r.ok) out.synced++;
    else out.failed++;
  }
  return out;
}
