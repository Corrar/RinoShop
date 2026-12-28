/** Aba Trabalhos do app do motoboy: os dias em aberto dele, um por um, com a loja e o relógio dela. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { riderDays } from "@/components/motoboy-app/jobs/load";
import { splitDays } from "@/components/motoboy-app/jobs/days";
import { closedDeal, DAY, HOUR, later } from "./courier-day-kit";
import { courierWorld } from "./courier-fixtures";

const w = courierWorld(`moto-trab-${randomUUID().slice(0, 8)}`);
const now = new Date();
const at = (h: number) => later(now, h * HOUR);
afterAll(() => w.clean());

describe("riderDays", () => {
  it("traz cada dia do mesmo combinado, com endereço, rota e só o que está em aberto", async () => {
    const [shop, rider] = [await w.store({ address: "Rua A, 1", neighborhood: "Centro" }), await w.rider()];
    const { days, deal } = await closedDeal(shop, rider, [
      { start: at(-72), doorOkAt: at(-72), endedAt: at(-67), agreedAt: at(-66), closeVersion: 1, closedBy: "STORE", totalCents: 9_000, receivedAt: at(-60) },
      { start: at(-48), doorOkAt: at(-48), endedAt: at(-43), closeVersion: 1, closedBy: "STORE", deliveries: 2, farDeliveries: 0, extraCents: 0, totalCents: 9_200, appCount: 2 },
      { start: at(20) },
      { start: at(72) },
      { start: at(96), cancelledAt: at(-1), cancelledBy: "STORE" },
    ]);
    const got = await riderDays(rider.profile.id, now);
    expect(got.map((d) => d.id)).toEqual([days[1].id, days[2].id, days[3].id]);
    expect(got[1]).toMatchObject({ dealId: deal.id, storeName: shop.store.name, address: "Rua A, 1, Centro", tz: "America/Sao_Paulo" });
    expect(got[1].route).toBe(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent("Rua A, 1, Centro, Rinópolis - SP")}&travelmode=two-wheeler`);
    const s = splitDays(got, now.toISOString());
    expect([s.asks, s.agenda, s.settling].map((l) => l.map((d) => d.id))).toEqual([[days[1].id, days[2].id], [days[3].id], []]);
  });

  it("não traz dia de outra pessoa; a loja de MS vem no relógio dela; loja excluída não dá rota nem telefone", async () => {
    const [ms, gone, a, b] = [await w.store({ city: "Três Lagoas", state: "MS" }), await w.store({ deletedAt: now }), await w.rider(), await w.rider()];
    await closedDeal(ms, a, [{ start: at(30) }], { terms: { tz: "America/Campo_Grande" } });
    await closedDeal(gone, b, [{ start: at(-10), doorOkAt: at(-10), endedAt: at(-5) }]);
    const [mine, theirs] = [await riderDays(a.profile.id, now), await riderDays(b.profile.id, now)];
    expect(mine.map((d) => d.tz)).toEqual(["America/Campo_Grande"]);
    expect(theirs).toHaveLength(1);
    expect(theirs[0]).toMatchObject({ route: null, phone: null, slug: null, address: "" });
  });

  it("com mais de 31 dias sem ninguém mexer, some como nas outras telas", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    await closedDeal(shop, rider, [{ start: later(now, -40 * DAY), doorOkAt: later(now, -40 * DAY), endedAt: later(now, -39 * DAY) }]);
    expect(await riderDays(rider.profile.id, now)).toEqual([]);
  });
});
