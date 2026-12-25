/**
 * POST /api/wallet/google: link "Adicionar à Carteira do Google" (Google simulado).
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exportPKCS8, generateKeyPair } from "jose";
import { db } from "@/lib/db";

let me: { id: string; role: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => me }));

import { GET, POST } from "@/app/api/wallet/google/route";
import { resetWalletToken } from "@/lib/google-wallet";

let pem = "";
let store: { id: string; loyaltyEnabled: boolean };
let off: { id: string; loyaltyEnabled: boolean };
let user: { id: string };

const call = (body: unknown) =>
  POST(new Request("http://localhost/api/wallet/google", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }));

beforeAll(async () => {
  store = await db.store.findUniqueOrThrow({ where: { slug: "cantina-da-nonna" }, select: { id: true, loyaltyEnabled: true } });
  off = await db.store.findFirstOrThrow({ where: { id: { not: store.id }, deletedAt: null }, select: { id: true, loyaltyEnabled: true } });
  await db.store.update({ where: { id: store.id }, data: { loyaltyEnabled: true } });
  await db.store.update({ where: { id: off.id }, data: { loyaltyEnabled: false } });
  user = await db.user.create({ data: { name: "Marina Souza", email: `vitest-${randomUUID().slice(0, 8)}@exemplo.test`, passwordHash: "x" }, select: { id: true } });
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  pem = (await exportPKCS8(privateKey)).replace(/\n/g, "\\n");
});
beforeEach(() => {
  me = { id: user.id, role: "CUSTOMER" };
  resetWalletToken();
  vi.stubEnv("GOOGLE_WALLET_ISSUER_ID", "3388000000012345678");
  vi.stubEnv("GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL", "wallet@vitraa-teste.iam.gserviceaccount.com");
  vi.stubEnv("GOOGLE_WALLET_PRIVATE_KEY", pem);
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste-com-32-caracteres!!");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://vitraa.com.br");
  vi.stubEnv("GOOGLE_WALLET_PUBLIC", "1");
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const json = u.includes("oauth2.googleapis.com/token") ? { access_token: "at", expires_in: 3600 } : {};
    const status = !u.includes("oauth2") && (init?.method ?? "GET") === "GET" ? 404 : 200;
    return new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
afterAll(async () => {
  await db.store.update({ where: { id: store.id }, data: { loyaltyEnabled: store.loyaltyEnabled } });
  await db.store.update({ where: { id: off.id }, data: { loyaltyEnabled: off.loyaltyEnabled } });
  await db.loyaltyCard.deleteMany({ where: { userId: user.id } });
  await db.user.delete({ where: { id: user.id } });
  await db.$disconnect();
});

describe("POST /api/wallet/google", () => {
  it("sem login → 401", async () => {
    me = null;
    expect((await call({ storeId: store.id })).status).toBe(401);
  });

  it("corpo inválido → 400", async () => {
    expect((await call("{nada")).status).toBe(400);
    expect((await call({ loja: 1 })).status).toBe(400);
  });

  it("recurso desligado (faltou variável) → 503", async () => {
    vi.stubEnv("GOOGLE_WALLET_ISSUER_ID", "");
    expect((await call({ storeId: store.id })).status).toBe(503);
  });

  it("modo de demonstração: cliente → 503, admin → 200", async () => {
    vi.stubEnv("GOOGLE_WALLET_PUBLIC", "");
    expect((await call({ storeId: store.id })).status).toBe(503);
    me = { id: user.id, role: "ADMIN" };
    expect((await call({ storeId: store.id })).status).toBe(200);
  });

  it("loja sem programa → 409 com a mensagem", async () => {
    const res = await call({ storeId: off.id });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Esta loja não tem cartão fidelidade ligado.");
  });

  it("ok → 200 com o link; a 11ª chamada seguida → 429", async () => {
    const res = await call({ storeId: store.id });
    expect(res.status).toBe(200);
    expect((await res.json()).url).toMatch(/^https:\/\/pay\.google\.com\/gp\/v\/save\//);
    let last = 0;
    for (let i = 0; i < 10; i++) last = (await call({ storeId: store.id })).status;
    expect(last).toBe(429);
  });
});

describe("GET /api/wallet/google (o cartão está na Carteira?)", () => {
  const ask = (q: string) => GET(new Request(`http://localhost/api/wallet/google${q}`));
  it("sem login → 401; sem loja → 400; recurso fechado → 503", async () => {
    me = null;
    expect((await ask(`?loja=${store.id}`)).status).toBe(401);
    me = { id: user.id, role: "CUSTOMER" };
    expect((await ask("")).status).toBe(400);
    vi.stubEnv("GOOGLE_WALLET_PUBLIC", "");
    expect((await ask(`?loja=${store.id}`)).status).toBe(503);
  });
  it("ainda não salvou → saved: false, sem cache", async () => {
    const res = await ask(`?loja=${off.id}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ saved: false });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});
