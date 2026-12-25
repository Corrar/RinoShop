/**
 * Faixa de selos do Google Wallet: link assinado por cartão e versão.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { GET } from "@/app/api/wallet/stamps/[token]/route";
import { resolveLook, walletLook } from "@/lib/loyalty-look";
import { stampsToken, stampsVersion } from "@/lib/wallet-stamps";

const SLUG = "cantina-da-nonna";
let store: { id: string; deletedAt: Date | null };
let user: { id: string };
let card: { id: string };

const call = (token: string) => GET(new Request(`http://localhost/api/wallet/stamps/${token}`), { params: Promise.resolve({ token }) });

async function currentToken() {
  const s = await db.store.findUniqueOrThrow({
    where: { id: store.id },
    select: { loyaltyGoal: true, loyaltyCardStyle: true, loyaltyCardColor: true, loyaltyStampIcon: true, loyaltyCardName: true, brandColor: true, coverUrl: true, logoUrl: true },
  });
  const c = await db.loyaltyCard.findUniqueOrThrow({ where: { id: card.id }, select: { stamps: true, rewards: true } });
  const look = walletLook(resolveLook(s));
  return stampsToken(card.id, stampsVersion({ stamps: c.stamps, rewards: c.rewards, goal: s.loyaltyGoal, look, logoUrl: s.logoUrl, coverUrl: s.coverUrl }));
}

beforeAll(async () => {
  store = await db.store.findUniqueOrThrow({ where: { slug: SLUG }, select: { id: true, deletedAt: true } });
  user = await db.user.create({ data: { name: "Teste Vitest faixa", email: `vitest-${randomUUID().slice(0, 8)}@exemplo.test`, passwordHash: "x" }, select: { id: true } });
  card = await db.loyaltyCard.create({ data: { storeId: store.id, userId: user.id, stamps: 2 }, select: { id: true } });
});
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
});
afterAll(async () => {
  await db.store.update({ where: { id: store.id }, data: { deletedAt: store.deletedAt } });
  await db.loyaltyCard.deleteMany({ where: { userId: user.id } });
  await db.user.delete({ where: { id: user.id } });
  await db.$disconnect();
});

describe("GET /api/wallet/stamps/[token]", () => {
  it("token da versão atual → PNG com cache imutável", async () => {
    const res = await call(`${await currentToken()}.png`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Cache-Control")).toContain("immutable");
  }, 30_000);

  it("token de versão antiga (depois de ganhar selo) → 404", async () => {
    const old = await currentToken();
    await db.loyaltyCard.update({ where: { id: card.id }, data: { stamps: { increment: 1 } } });
    expect((await call(`${old}.png`)).status).toBe(404);
    expect((await call(`${await currentToken()}.png`)).status).toBe(200);
  }, 30_000);

  it("token inválido → 404", async () => {
    expect((await call("nada.disso.vale.png")).status).toBe(404);
    const t = await currentToken();
    expect((await call(`${t.slice(0, -2)}xx.png`)).status).toBe(404);
  });

  it("cartão de loja removida → 404", async () => {
    const t = await currentToken();
    await db.store.update({ where: { id: store.id }, data: { deletedAt: new Date() } });
    expect((await call(`${t}.png`)).status).toBe(404);
    await db.store.update({ where: { id: store.id }, data: { deletedAt: store.deletedAt } });
  });
});
