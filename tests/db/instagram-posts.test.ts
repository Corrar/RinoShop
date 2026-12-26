/**
 * Posts do Instagram na página da loja: link colado (opção 1) e conta conectada (opção 2,
 * com a API da Meta e o download das fotos simulados).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/storage", () => ({
  saveImageBytes: vi.fn(async (bytes: Uint8Array) => `/api/uploads/teste-${bytes.length}-${Math.random().toString(36).slice(2, 8)}.webp`),
  deleteUpload: vi.fn(async (url: string) => void deleted.push(url)),
}));
const deleted = vi.hoisted((): string[] => []);

import { db } from "@/lib/db";
import { openToken, sealToken } from "@/lib/oauth";
import { INSTAGRAM_POSTS_MAX } from "@/lib/instagram/links";
import { addLinkPost, getStoreInstagram, moveLinkPost, removeLinkPost } from "@/lib/instagram/posts";
import { disconnectInstagram, maintainInstagram, syncInstagramStore } from "@/lib/instagram/sync";

let storeId = "";
let otherStoreId = "";

const clean = async () => {
  await db.instagramPost.deleteMany({ where: { storeId: { in: [storeId, otherStoreId] } } });
  await db.instagramConnection.deleteMany({ where: { storeId: { in: [storeId, otherStoreId] } } });
};
const links = () => db.instagramPost.findMany({ where: { storeId, source: "LINK" }, orderBy: { sortOrder: "asc" }, select: { id: true, shortcode: true, sortOrder: true } });

beforeAll(async () => {
  storeId = (await db.store.findUniqueOrThrow({ where: { slug: "acai-tropical" }, select: { id: true } })).id;
  otherStoreId = (await db.store.findFirstOrThrow({ where: { slug: { not: "acai-tropical" }, deletedAt: null }, select: { id: true } })).id;
  await clean();
});
afterAll(clean);

describe("posts por link", () => {
  beforeEach(clean);

  it("guarda o código do post na ordem em que foram colados", async () => {
    expect(await addLinkPost(storeId, "https://www.instagram.com/p/CPrimeiro01/?igsh=abc")).toEqual({ ok: true });
    expect(await addLinkPost(storeId, "instagram.com/reel/DSegundo02")).toEqual({ ok: true });
    const rows = await db.instagramPost.findMany({ where: { storeId }, orderBy: { sortOrder: "asc" }, select: { shortcode: true, kind: true, source: true } });
    expect(rows).toEqual([
      { shortcode: "CPrimeiro01", kind: "p", source: "LINK" },
      { shortcode: "DSegundo02", kind: "reel", source: "LINK" },
    ]);
  });

  it("recusa link inválido, repetido e o 7º post", async () => {
    const bad = await addLinkPost(storeId, "https://www.instagram.com/acaitropical/");
    expect(bad.ok).toBe(false);
    await addLinkPost(storeId, "https://www.instagram.com/p/CPrimeiro01/");
    const dup = await addLinkPost(storeId, "https://instagram.com/acaitropical/p/CPrimeiro01/");
    expect(dup).toEqual({ ok: false, message: expect.stringMatching(/já está/) });
    for (let i = 2; i <= INSTAGRAM_POSTS_MAX; i++) expect((await addLinkPost(storeId, `https://www.instagram.com/p/CPost000${i}/`)).ok).toBe(true);
    const full = await addLinkPost(storeId, "https://www.instagram.com/p/CPostExtra9/");
    expect(full).toEqual({ ok: false, message: expect.stringMatching(/limite/) });
    expect(await db.instagramPost.count({ where: { storeId } })).toBe(INSTAGRAM_POSTS_MAX);
  });

  it("troca de lugar e apaga só dentro da própria loja", async () => {
    await addLinkPost(storeId, "https://www.instagram.com/p/CPrimeiro01/");
    await addLinkPost(storeId, "https://www.instagram.com/p/CSegundo002/");
    await addLinkPost(otherStoreId, "https://www.instagram.com/p/COutraLoja1/");
    const [a, b] = await links();
    await moveLinkPost(storeId, b.id, "up");
    expect((await links()).map((r) => r.shortcode)).toEqual(["CSegundo002", "CPrimeiro01"]);
    await moveLinkPost(storeId, b.id, "up"); // já é o primeiro: nada muda
    expect((await links()).map((r) => r.shortcode)).toEqual(["CSegundo002", "CPrimeiro01"]);

    const other = await db.instagramPost.findFirstOrThrow({ where: { storeId: otherStoreId }, select: { id: true } });
    await removeLinkPost(storeId, other.id);
    expect(await db.instagramPost.count({ where: { id: other.id } })).toBe(1);
    await removeLinkPost(storeId, a.id);
    expect((await links()).map((r) => r.shortcode)).toEqual(["CSegundo002"]);
  });
});

/* ---------- conta conectada (API simulada) ---------- */

type Call = { url: string; redirect?: RequestRedirect };
let calls: Call[] = [];
let media: unknown[] = [];
let failMedia: { status: number; json: unknown } | null = null;
/** roda enquanto a lista de posts está sendo buscada na Meta */
let duringMedia: ((url: string) => Promise<unknown>) | null = null;

function stubFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, redirect: init?.redirect });
      if (url.includes("cdninstagram.com")) return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]), { status: 200, headers: { "content-type": "image/png" } });
      if (url.includes("/me/media")) {
        await duringMedia?.(url);
        if (failMedia) return Response.json(failMedia.json, { status: failMedia.status });
        return Response.json({ data: media });
      }
      if (url.includes("refresh_access_token")) return Response.json({ access_token: "token-renovado", token_type: "bearer", expires_in: 5_184_000 });
      return Response.json({ error: { message: "inesperado" } }, { status: 500 });
    }),
  );
}

const item = (id: string, code: string) => ({
  id,
  media_type: "IMAGE",
  media_url: `https://scontent.cdninstagram.com/${code}.jpg`,
  permalink: `https://www.instagram.com/p/${code}/`,
  caption: `Post ${code}`,
  timestamp: "2026-12-18T12:00:00+0000",
});

const connect = (over: Partial<{ tokenExpiresAt: Date; createdAt: Date; lastSyncAt: Date | null }> = {}) =>
  db.instagramConnection.create({
    data: {
      storeId,
      igUserId: "17841400000001",
      username: "acaitropical",
      accessToken: sealToken("token-original"),
      tokenExpiresAt: new Date(Date.now() + 50 * 86400_000),
      ...over,
    },
  });

describe("conta conectada", () => {
  beforeEach(async () => {
    await clean();
    calls = [];
    deleted.length = 0;
    failMedia = null;
    duringMedia = null;
    media = [item("1", "CApiPost001"), item("2", "CApiPost002")];
    vi.stubEnv("AUTH_SECRET", "segredo-de-teste-com-32-caracteres!!");
    vi.stubEnv("INSTAGRAM_APP_ID", "app");
    vi.stubEnv("INSTAGRAM_APP_SECRET", "segredo");
    stubFetch();
  });

  it("traz os posts recentes, guarda as fotos e não segue redirecionamento ao baixar", async () => {
    await connect();
    const r = await syncInstagramStore(storeId);
    expect(r).toEqual({ ok: true, count: 2 });
    const rows = await db.instagramPost.findMany({ where: { storeId, source: "API" }, orderBy: { sortOrder: "asc" } });
    expect(rows.map((p) => [p.shortcode, p.mediaId, p.caption])).toEqual([
      ["CApiPost001", "1", "Post CApiPost001"],
      ["CApiPost002", "2", "Post CApiPost002"],
    ]);
    expect(rows.every((p) => p.imageUrl?.startsWith("/api/uploads/"))).toBe(true);
    expect(calls.filter((c) => c.url.includes("cdninstagram")).every((c) => c.redirect === "error")).toBe(true);
    // o token vai cifrado no banco e em claro só para a Meta
    expect(calls.some((c) => c.url.includes("access_token=token-original"))).toBe(true);
    const conn = await db.instagramConnection.findUniqueOrThrow({ where: { storeId } });
    expect(conn.lastError).toBeNull();
    expect(conn.lastSyncAt).not.toBeNull();
  });

  it("na próxima vez reaproveita a foto já guardada e tira o post que saiu", async () => {
    await connect();
    await syncInstagramStore(storeId);
    const first = await db.instagramPost.findFirstOrThrow({ where: { storeId, shortcode: "CApiPost002" }, select: { imageUrl: true } });
    calls = [];
    media = [item("3", "CApiPost003"), item("2", "CApiPost002")];
    await syncInstagramStore(storeId);
    const rows = await db.instagramPost.findMany({ where: { storeId, source: "API" }, orderBy: { sortOrder: "asc" }, select: { shortcode: true, imageUrl: true } });
    expect(rows.map((p) => p.shortcode)).toEqual(["CApiPost003", "CApiPost002"]);
    expect(rows[1].imageUrl).toBe(first.imageUrl);
    expect(calls.filter((c) => c.url.includes("cdninstagram")).length).toBe(1);
  });

  it("acesso retirado: guarda o aviso e mantém os posts que já estavam", async () => {
    await connect();
    await syncInstagramStore(storeId);
    failMedia = { status: 400, json: { error: { message: "Error validating access token", type: "OAuthException", code: 190 } } };
    const r = await syncInstagramStore(storeId);
    expect(r).toEqual({ ok: false, reason: "auth" });
    expect(await db.instagramPost.count({ where: { storeId, source: "API" } })).toBe(2);
    const conn = await db.instagramConnection.findUniqueOrThrow({ where: { storeId } });
    expect(conn.lastError).toMatch(/[Cc]onecte de novo/);
  });

  it("a página mostra os posts da conta conectada e, sem ela, os links colados", async () => {
    await addLinkPost(storeId, "https://www.instagram.com/p/CLinkColado1/");
    expect((await getStoreInstagram(storeId)).posts.map((p) => [p.source, p.shortcode])).toEqual([["LINK", "CLinkColado1"]]);
    await connect();
    await syncInstagramStore(storeId);
    const page = await getStoreInstagram(storeId);
    expect(page.posts.map((p) => [p.source, p.shortcode])).toEqual([
      ["API", "CApiPost001"],
      ["API", "CApiPost002"],
    ]);
    expect(page.username).toBe("acaitropical");
    await disconnectInstagram(storeId);
    expect(await db.instagramConnection.count({ where: { storeId } })).toBe(0);
    expect(await db.instagramPost.count({ where: { storeId, source: "API" } })).toBe(0);
    expect((await getStoreInstagram(storeId)).posts.map((p) => p.shortcode)).toEqual(["CLinkColado1"]);
  });

  const photos = async () => (await db.instagramPost.findMany({ where: { storeId, source: "API" }, orderBy: { sortOrder: "asc" }, select: { imageUrl: true } })).map((p) => p.imageUrl!);

  it("desconectar apaga também as fotos copiadas", async () => {
    await connect();
    await syncInstagramStore(storeId);
    const urls = await photos();
    expect(urls).toHaveLength(2);
    await disconnectInstagram(storeId);
    expect([...deleted].sort()).toEqual([...urls].sort());
  });

  it("post que saiu da lista: a foto dele é apagada, e a do que ficou continua", async () => {
    await connect();
    await syncInstagramStore(storeId);
    const [gone, kept] = await photos();
    media = [item("3", "CApiPost003"), item("2", "CApiPost002")];
    await syncInstagramStore(storeId);
    expect(deleted).toEqual([gone]);
    expect(await photos()).toContain(kept);
  });

  it("lojista desconecta no meio da sincronização: não quebra, não deixa posts nem fotos", async () => {
    await connect();
    duringMedia = () => disconnectInstagram(storeId);
    expect(await syncInstagramStore(storeId)).toEqual({ ok: false, reason: "error" });
    expect(await db.instagramPost.count({ where: { storeId, source: "API" } })).toBe(0);
    expect(deleted).toHaveLength(2);
  });

  it("cron: uma loja que falha não para as seguintes", async () => {
    await connect({ tokenExpiresAt: new Date(Date.now() + 40 * 86400_000) });
    await db.instagramConnection.create({
      data: { storeId: otherStoreId, igUserId: "17841400000002", username: "outra", accessToken: sealToken("token-outra"), tokenExpiresAt: new Date(Date.now() + 50 * 86400_000) },
    });
    duringMedia = async (url) => {
      if (url.includes("token-original")) await disconnectInstagram(storeId);
    };
    expect(await maintainInstagram({ budgetMs: 30_000 })).toEqual({ refreshed: 0, synced: 1, failed: 1 });
    expect(await db.instagramPost.count({ where: { storeId: otherStoreId, source: "API" } })).toBe(2);
  });

  it("cron: loja excluída não é sincronizada nem tem o token renovado", async () => {
    const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { status: true } });
    await connect({ tokenExpiresAt: new Date(Date.now() + 3 * 86400_000), createdAt: new Date(Date.now() - 40 * 86400_000), lastSyncAt: null });
    await db.store.update({ where: { id: storeId }, data: { deletedAt: new Date() } });
    const r = await maintainInstagram({ budgetMs: 30_000 }).finally(() => db.store.update({ where: { id: storeId }, data: { status: store.status, deletedAt: null } }));
    expect(r).toEqual({ refreshed: 0, synced: 0, failed: 0 });
    expect(calls).toEqual([]);
  });

  it("o cron renova o token perto de vencer e sincroniza quem está atrasado", async () => {
    await connect({ tokenExpiresAt: new Date(Date.now() + 3 * 86400_000), createdAt: new Date(Date.now() - 40 * 86400_000), lastSyncAt: null });
    const r = await maintainInstagram({ budgetMs: 30_000 });
    expect(r).toMatchObject({ refreshed: 1, synced: 1, failed: 0 });
    const conn = await db.instagramConnection.findUniqueOrThrow({ where: { storeId } });
    expect(openToken(conn.accessToken)).toBe("token-renovado");
    expect(conn.tokenExpiresAt.getTime()).toBeGreaterThan(Date.now() + 50 * 86400_000);
  });

  it("sem as chaves da Meta no servidor, o cron não faz nada", async () => {
    vi.stubEnv("INSTAGRAM_APP_ID", "");
    await connect();
    expect(await maintainInstagram({ budgetMs: 30_000 })).toEqual({ refreshed: 0, synced: 0, failed: 0 });
    expect(calls).toEqual([]);
  });
});
