/**
 * Robô do WhatsApp da loja contra o banco, com a Graph API simulada (prefixo "wai-vt").
 */
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void fn() }));

import { db } from "@/lib/db";
import { processEvents } from "@/lib/whatsapp/inbound";
import { saveConnection } from "@/lib/whatsapp/store";
import { GET, POST } from "@/app/api/whatsapp/webhook/route";

const TAG = `wai-vt-${randomUUID().slice(0, 8)}`;
const PN = `PN-${TAG}`;
const WABA = `W-${TAG}`;
let storeId = "";
let sent: { to: string; body: string }[] = [];

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  const owner = await db.user.create({ data: { name: "WA", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Pastelaria Teste" } })).id;
  await saveConnection(storeId, { wabaId: WABA, phoneNumberId: PN, displayPhone: "", verifiedName: "", token: "TOKEN" });
});

beforeEach(() => {
  sent = [];
  vi.stubEnv("WHATSAPP_APP_ID", "APP1");
  vi.stubEnv("WHATSAPP_APP_SECRET", "SECRET1");
  vi.stubEnv("WHATSAPP_CONFIG_ID", "CFG1");
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "VERIFY1");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (String(url).endsWith(`/${PN}/messages`)) {
      const b = JSON.parse(String(init.body));
      sent.push({ to: b.to, body: b.text.body });
      return new Response(JSON.stringify({ messages: [{ id: `wamid.out${sent.length}` }] }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

const inbound = (waId: string, id: string, text: string, at = new Date()) => ({ kind: "inbound" as const, phoneNumberId: PN, waId, name: "Maria Souza", messageId: id, text, at });

describe("robô", () => {
  it("primeira mensagem: saudação com o link da loja; segunda logo depois: quieto", async () => {
    await processEvents([inbound("5518990000001", "m1", "Oi")]);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("5518990000001");
    expect(sent[0].body).toContain("Maria");
    expect(sent[0].body).toContain(`/loja/${TAG}`);
    await processEvents([inbound("5518990000001", "m2", "tem pastel de queijo?")]);
    expect(sent).toHaveLength(1);
  });

  it("mesmo aviso entregue duas vezes: responde uma vez só", async () => {
    const ev = inbound("5518990000002", "m3", "Oi");
    await processEvents([ev]);
    await processEvents([ev]);
    expect(sent).toHaveLength(1);
  });

  it("mensagem do pedido: confirma com o link de acompanhamento e liga o pedido a este WhatsApp", async () => {
    const order = await db.order.create({
      data: { storeId, channel: "APP", number: 52, status: "NEW", items: [], itemCount: 1, subtotal: 1000, total: 1000, customerPhone: "18999990000", idemKey: randomUUID() },
    });
    await processEvents([inbound("5518990000003", "m4", "*Pedido #0052 — Pastelaria Teste*\n1× Pastel")]);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toContain("#0052");
    expect(sent[0].body).toContain(`/pedido/${order.id}?t=`);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).whatsappTo).toBe("5518990000003");
  });

  it("pedido de outra loja ou inexistente: vira saudação comum", async () => {
    await processEvents([inbound("5518990000004", "m5", "*Pedido #9999 — Outra*")]);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).not.toContain("#9999");
  });

  it("lojista respondeu pelo celular: o robô fica quieto naquela conversa", async () => {
    const t = new Date();
    await processEvents([inbound("5518990000005", "m6", "Oi", new Date(t.getTime() - 13 * 3_600_000))]);
    expect(sent).toHaveLength(1);
    await processEvents([{ kind: "echo", phoneNumberId: PN, waId: "5518990000005", at: t }]);
    await processEvents([inbound("5518990000005", "m7", "Oi de novo", new Date(t.getTime() + 1000))]);
    expect(sent).toHaveLength(1);
  });

  it("aviso para um número que não é de loja nenhuma: ignora", async () => {
    await processEvents([{ ...inbound("5518990000006", "m8", "Oi"), phoneNumberId: "DESCONHECIDO" }]);
    expect(sent).toHaveLength(0);
  });

  it("resposta automática desligada: só confirma pedidos", async () => {
    await db.storeWhatsApp.update({ where: { storeId }, data: { autoReply: false } });
    await processEvents([inbound("5518990000007", "m9", "Oi")]);
    expect(sent).toHaveLength(0);
    await db.storeWhatsApp.update({ where: { storeId }, data: { autoReply: true } });
  });
});

describe("rota do webhook", () => {
  const sign = (body: string) => "sha256=" + createHmac("sha256", "SECRET1").update(body).digest("hex");

  it("verificação: devolve o desafio só com o token certo", async () => {
    const ok = await GET(new Request(`http://x/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=VERIFY1&hub.challenge=123`));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("123");
    const bad = await GET(new Request(`http://x/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=ERRADO&hub.challenge=123`));
    expect(bad.status).toBe(403);
  });

  it("sem assinatura válida: 401 e nada acontece; com assinatura: responde", async () => {
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ id: WABA, changes: [{ field: "messages", value: { metadata: { phone_number_id: PN }, contacts: [{ wa_id: "5518990000008", profile: { name: "Ana" } }], messages: [{ from: "5518990000008", id: "m10", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "Oi" } }] } }] }],
    });
    const forged = await POST(new Request("http://x/api/whatsapp/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body + "x") } }));
    expect(forged.status).toBe(401);
    expect(sent).toHaveLength(0);
    const real = await POST(new Request("http://x/api/whatsapp/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }));
    expect(real.status).toBe(200);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toContain("Ana");
  });

  it("desconexão avisada pela Meta: a loja fica desconectada e o robô para", async () => {
    await processEvents([{ kind: "disconnected", wabaId: WABA, reason: "PRIMARY_INACTIVITY" }]);
    expect((await db.storeWhatsApp.findUniqueOrThrow({ where: { storeId } })).status).toBe("DISCONNECTED");
    await processEvents([inbound("5518990000009", "m11", "Oi")]);
    expect(sent).toHaveLength(0);
  });
});
