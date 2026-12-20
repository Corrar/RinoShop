import "server-only";
import { db } from "@/lib/db";
import { INSTAGRAM_POSTS_MAX, isInstagramKind, parseInstagramPost, type InstagramKind } from "./links";

/* ==========================================================================
   Posts do Instagram da loja no banco: os links colados pelo lojista (LINK)
   e o que a página pública mostra (os da conta conectada, quando houver).
   ========================================================================== */

export type PublicInstagramPost = {
  id: string;
  source: "LINK" | "API";
  kind: InstagramKind;
  shortcode: string;
  /** só nos posts da conta conectada: a foto guardada por nós */
  imageUrl: string | null;
  caption: string;
};

export type AddResult = { ok: true } | { ok: false; message: string };

export async function addLinkPost(storeId: string, raw: string): Promise<AddResult> {
  const parsed = parseInstagramPost(raw);
  if (!parsed.ok) return parsed;
  return db.$transaction(async (tx) => {
    const rows = await tx.instagramPost.findMany({ where: { storeId, source: "LINK" }, select: { shortcode: true, sortOrder: true } });
    if (rows.some((r) => r.shortcode === parsed.shortcode)) return { ok: false, message: "Esse post já está na lista." };
    if (rows.length >= INSTAGRAM_POSTS_MAX) return { ok: false, message: `Você chegou ao limite de ${INSTAGRAM_POSTS_MAX} posts. Tire um para colocar outro.` };
    const next = rows.reduce((m, r) => Math.max(m, r.sortOrder), -1) + 1;
    await tx.instagramPost.create({ data: { storeId, source: "LINK", kind: parsed.kind, shortcode: parsed.shortcode, sortOrder: next } });
    return { ok: true } as const;
  });
}

export async function removeLinkPost(storeId: string, id: string): Promise<void> {
  await db.instagramPost.deleteMany({ where: { id, storeId, source: "LINK" } });
}

/** Troca de lugar com o vizinho (o primeiro não sobe, o último não desce) e renumera 0, 1, 2… */
export async function moveLinkPost(storeId: string, id: string, dir: "up" | "down"): Promise<void> {
  await db.$transaction(async (tx) => {
    const rows = await tx.instagramPost.findMany({
      where: { storeId, source: "LINK" },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    const i = rows.findIndex((r) => r.id === id);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i === -1 || j < 0 || j >= rows.length) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    for (const [n, r] of rows.entries()) await tx.instagramPost.update({ where: { id: r.id }, data: { sortOrder: n } });
  });
}

/** Lista do painel: os links colados, na ordem */
export const listLinkPosts = (storeId: string) =>
  db.instagramPost.findMany({
    where: { storeId, source: "LINK" },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, kind: true, shortcode: true },
  });

/**
 * O que a página da loja mostra: os posts da conta conectada (atualizados sozinhos) ou,
 * sem conexão ou antes da primeira sincronização, os links colados pelo lojista.
 */
export async function getStoreInstagram(storeId: string): Promise<{ username: string | null; posts: PublicInstagramPost[] }> {
  const [connection, rows] = await Promise.all([
    db.instagramConnection.findUnique({ where: { storeId }, select: { username: true } }),
    db.instagramPost.findMany({
      where: { storeId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      take: INSTAGRAM_POSTS_MAX * 2,
      select: { id: true, source: true, kind: true, shortcode: true, imageUrl: true, caption: true },
    }),
  ]);
  const api = connection ? rows.filter((r) => r.source === "API" && r.imageUrl) : [];
  const chosen = api.length > 0 ? api : rows.filter((r) => r.source === "LINK");
  const posts = chosen
    .filter((r) => isInstagramKind(r.kind))
    .slice(0, INSTAGRAM_POSTS_MAX)
    .map((r) => ({ id: r.id, source: r.source === "API" ? "API" : "LINK", kind: r.kind as InstagramKind, shortcode: r.shortcode, imageUrl: r.imageUrl, caption: r.caption }) as PublicInstagramPost);
  return { username: connection?.username ?? null, posts };
}
