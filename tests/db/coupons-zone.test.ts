/** Datas do cupom são dias inteiros no relógio da cidade da loja (MS fica 1 hora atrás de Brasília). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { id: string } | null = null;
class Redirect extends Error {}
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
vi.mock("@/lib/auth", () => ({
  requireMerchant: async () => ({ user: me, store: await db.store.findFirstOrThrow({ where: { ownerId: me!.id }, include: { category: true } }) }),
}));

const { saveCoupon } = await import("@/app/painel/cupons/actions");

const TAG = `cupom-${randomUUID().slice(0, 8)}`;
const owners: Record<string, string> = {};

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  for (const [state, city] of [["MS", "Três Lagoas"], ["SP", "Rinópolis"]]) {
    const u = await db.user.create({ data: { email: `${TAG}-${state}@teste.local`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
    owners[state] = u.id;
    await db.store.create({ data: { slug: `${TAG}-${state.toLowerCase()}`, ownerId: u.id, categoryId: category.id, name: `Loja ${state}`, city, state, status: "ACTIVE" } });
  }
});
afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

const save = async (state: string) => {
  me = { id: owners[state] };
  const fd = new FormData();
  for (const [k, v] of Object.entries({ code: "FIMDEANO", title: "Dez por cento", description: "", discountType: "PERCENT", discountValue: "10", minOrder: "", startsAt: "2027-01-10", endsAt: "2027-12-31", maxUses: "", active: "on" })) fd.set(k, v);
  await expect(saveCoupon({ ok: false } as never, fd)).rejects.toThrow(Redirect);
  const c = await db.coupon.findFirstOrThrow({ where: { store: { ownerId: owners[state] } } });
  return [c.startsAt.toISOString(), c.endsAt!.toISOString()];
};

describe("validade do cupom", () => {
  it("SP e MS: do primeiro minuto do início ao último do fim, no relógio da loja", async () => {
    expect(await save("SP")).toEqual(["2027-01-10T03:00:00.000Z", "2028-01-01T02:59:59.999Z"]);
    expect(await save("MS")).toEqual(["2027-01-10T04:00:00.000Z", "2028-01-01T03:59:59.999Z"]);
  });
});
