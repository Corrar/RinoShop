/**
 * Avisos de status do pedido pelo WhatsApp da loja (prefixo "was-vt"), Graph API simulada.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { sendOrderStatusWhatsApp } from "@/lib/whatsapp/status";
import { notifyOrderStatus } from "@/lib/push";
import { recordInbound, saveConnection } from "@/lib/whatsapp/store";

const TAG = `was-vt-${randomUUID().slice(0, 8)}`;
const PN = `PN-${TAG}`;
let storeId = "";
let sent: { to: string; body: string }[] = [];
const msg = { title: "Pastelaria aceitou seu pedido", body: "Já está sendo preparado." };

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  const owner = await db.user.create({ data: { name: "WA", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Pastelaria" } })).id;
  await saveConnection(storeId, { wabaId: `W-${TAG}`, phoneNumberId: PN, displayPhone: "", verifiedName: "", token: "TOKEN" });
});
beforeEach(() => {
  sent = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const b = JSON.parse(String(init.body));
    sent.push({ to: b.to, body: b.text.body });
    return new Response(JSON.stringify({ messages: [{ id: "wamid.s" }] }), { status: 200 });
  });
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

let n = 100;
const order = (over: Partial<{ customerPhone: string; whatsappTo: string | null; status: "ACCEPTED" | "CANCELLED"; cancelledBy: string | null }> = {}) =>
  db.order.create({
    data: { storeId, channel: "APP", number: n++, status: over.status ?? "ACCEPTED", items: [], itemCount: 1, subtotal: 1000, total: 1000, idemKey: randomUUID(), customerPhone: over.customerPhone ?? "18990001111", whatsappTo: over.whatsappTo ?? null, cancelledBy: over.cancelledBy ?? null },
    select: { id: true },
  });

describe("status do pedido no WhatsApp", () => {
  it("cliente escreveu há pouco (pelo telefone do pedido): manda o status com o link", async () => {
    await recordInbound(storeId, { waId: "5518990001111", name: "", messageId: "s1", at: new Date() });
    const o = await order();
    expect(await sendOrderStatusWhatsApp(o.id, msg)).toBe(true);
    expect(sent).toEqual([{ to: "5518990001111", body: expect.stringContaining("*Pastelaria aceitou seu pedido*") }]);
    expect(sent[0].body).toContain(`/pedido/${o.id}?t=`);
  });

  it("vai para o WhatsApp que mandou a mensagem do pedido, mesmo com outro telefone digitado", async () => {
    await recordInbound(storeId, { waId: "5518990002222", name: "", messageId: "s2", at: new Date() });
    const o = await order({ customerPhone: "11911112222", whatsappTo: "5518990002222" });
    expect(await sendOrderStatusWhatsApp(o.id, msg)).toBe(true);
    expect(sent[0].to).toBe("5518990002222");
  });

  it("fora da janela de 24 h: não manda (seria pago)", async () => {
    await recordInbound(storeId, { waId: "5518990003333", name: "", messageId: "s3", at: new Date(Date.now() - 25 * 3_600_000) });
    const o = await order({ customerPhone: "18990003333" });
    expect(await sendOrderStatusWhatsApp(o.id, msg)).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("cancelado pelo próprio cliente: não avisa", async () => {
    const o = await order({ status: "CANCELLED", cancelledBy: "CUSTOMER" });
    expect(await sendOrderStatusWhatsApp(o.id, msg)).toBe(false);
  });

  it("loja com avisos de status desligados: não manda", async () => {
    await db.storeWhatsApp.update({ where: { storeId }, data: { statusUpdates: false } });
    const o = await order();
    expect(await sendOrderStatusWhatsApp(o.id, msg)).toBe(false);
    expect(sent).toHaveLength(0);
    await db.storeWhatsApp.update({ where: { storeId }, data: { statusUpdates: true } });
  });

  it("loja que acabou de ser excluída: o cliente ainda recebe o aviso de cancelamento", async () => {
    await recordInbound(storeId, { waId: "5518990005555", name: "", messageId: "s5", at: new Date() });
    const o = await order({ customerPhone: "18990005555", status: "CANCELLED", cancelledBy: "STORE" });
    await db.store.update({ where: { id: storeId }, data: { status: "DELETED", deletedAt: new Date() } });
    const ok = await sendOrderStatusWhatsApp(o.id, { title: "Pedido cancelado", body: "A loja saiu do Vitraa." });
    await db.store.update({ where: { id: storeId }, data: { status: "ACTIVE", deletedAt: null } });
    expect(ok).toBe(true);
    expect(sent).toHaveLength(1);
  });

  it("o aviso de status que já existe também manda pelo WhatsApp (mesmo sem push ativado no navegador)", async () => {
    await recordInbound(storeId, { waId: "5518990004444", name: "", messageId: "s4", at: new Date() });
    const o = await order({ customerPhone: "18990004444" });
    await notifyOrderStatus(o.id);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toContain("aceitou seu pedido");
  });
});
