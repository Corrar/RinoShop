/** Contatos no painel da loja e no admin: mandar o pedido ou o orçamento pelo WhatsApp não conta como contato. */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ORDER_WHATSAPP_REFS } from "@/lib/constants";
import { db } from "@/lib/db";
import { getStoreDetail } from "@/lib/queries/admin";
import { getChannelSummary, getDailySeries } from "@/lib/queries/merchant";

const TAG = `contatos-${randomUUID().slice(0, 8)}`;
const HOUR = 3_600_000;
let ownerId = "";
let storeId = "";

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: category.id, name: "Mercado São José", status: "ACTIVE" }, select: { id: true } })).id;

  const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * HOUR);
  const ev = (type: string, refId: string | null, createdAt: Date, source = "DIRECT") => ({ storeId, type, source, refId, createdAt });
  // um pedido pela sacola (o WhatsApp abre sozinho e a pessoa ainda toca no botão) e um pedido de orçamento
  const sending = (createdAt: Date) => ORDER_WHATSAPP_REFS.map((ref) => ev("WHATSAPP_CLICK", ref, createdAt, "HOME"));
  await db.storeEvent.createMany({
    data: [
      ev("VIEW", null, at(1), "HOME"),
      ev("VIEW", null, at(1)),
      ev("COUPON_COPY", "cupom", at(1)),
      ...sending(at(1)),
      ev("WHATSAPP_CLICK", null, at(1), "HOME"), // botão da loja
      ev("WHATSAPP_CLICK", "cart", at(1)), // formato antigo
      ev("WHATSAPP_CLICK", "ask", at(1)), // produtos sob consulta
      ev("WHATSAPP_CLICK", "id-do-carro", at(1)), // garagem
      ev("PHONE_CLICK", null, at(1)),
      ev("MAP_CLICK", null, at(1)),
      // os 7 dias anteriores
      ...sending(at(10 * 24)),
      ev("WHATSAPP_CLICK", null, at(10 * 24)),
      ev("PHONE_CLICK", null, at(10 * 24)),
    ],
  });
});

afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("contatos da loja", () => {
  it("painel: por canal, no total e na comparação com o período anterior", async () => {
    const { totals, channels, previous } = await getChannelSummary(storeId, 7);
    expect(totals).toMatchObject({ views: 2, whatsapp: 4, phone: 1, coupons: 1, map: 1 });
    expect(channels.HOME).toMatchObject({ views: 1, whatsapp: 1 });
    expect(previous).toMatchObject({ whatsapp: 1, phone: 1 });
    expect((await getChannelSummary(storeId, null)).totals).toMatchObject({ whatsapp: 5, phone: 2 });
  });

  it("painel: gráfico por dia", async () => {
    const sum = async (days: number) =>
      (await getDailySeries(storeId, days)).reduce((t, p) => ({ views: t.views + p.views, contacts: t.contacts + p.contacts }), { views: 0, contacts: 0 });
    expect(await sum(7)).toEqual({ views: 2, contacts: 5 });
    expect(await sum(30)).toEqual({ views: 2, contacts: 7 });
  });

  it("admin: página da loja", async () => {
    // WhatsApp 5 + telefone 2 + mapa 1
    expect((await getStoreDetail(storeId))!.metrics).toMatchObject({ views: 2, whatsapp: 5, contacts: 8, coupons: 1 });
  });

  it("todo botão que manda o pedido ou o orçamento pelo WhatsApp está na lista", () => {
    // nas telas, só esses botões têm o refId escrito no próprio evento; os de contato não têm, ou ele vem de uma variável
    const refs = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx"))
      .flatMap((f) => [...readFileSync(`src/${f}`, "utf8").matchAll(/type: "WHATSAPP_CLICK"[^}]*?refId: "([^"]+)"/g)].map((m) => m[1]));
    expect([...new Set(refs)].sort()).toEqual([...ORDER_WHATSAPP_REFS].sort());
  });
});
