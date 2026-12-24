/**
 * Robô do WhatsApp da loja contra o banco, com a Graph API simulada (prefixo "wai-vt").
 */
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void fn() }));

import { db } from "@/lib/db";
import { processEvents } from "@/lib/whatsapp/inbound";
import { sendBlocked } from "@/lib/whatsapp/bot";
import { saveConnection } from "@/lib/whatsapp/store";
import { GET, POST } from "@/app/api/whatsapp/webhook/route";

const TAG = `wai-vt-${randomUUID().slice(0, 8)}`;
const PN = `PN-${TAG}`;
const WABA = `W-${TAG}`;
let storeId = "";
let sent: { to: string; body: string }[] = [];
let sendDelayMs = 0;
let sendFails = false;

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  const owner = await db.user.create({ data: { name: "WA", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Pastelaria Teste" } })).id;
  await saveConnection(storeId, { wabaId: WABA, phoneNumberId: PN, displayPhone: "", verifiedName: "", token: "TOKEN" });
});

beforeEach(() => {
  sent = [];
  sendDelayMs = 0;
  sendFails = false;
  vi.stubEnv("WHATSAPP_APP_ID", "APP1");
  vi.stubEnv("WHATSAPP_APP_SECRET", "SECRET1");
  vi.stubEnv("WHATSAPP_CONFIG_ID", "CFG1");
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "VERIFY1");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (String(url).endsWith(`/${PN}/messages`)) {
      const b = JSON.parse(String(init.body));
      if (sendDelayMs) await new Promise((r) => setTimeout(r, sendDelayMs));
      if (sendFails) return new Response(JSON.stringify({ error: { message: "fora do ar", code: 131000 } }), { status: 500 });
      sent.push({ to: b.to, body: b.text.body });
      return new Response(JSON.stringify({ messages: [{ id: `wamid.out${sent.length}` }] }), { status: 200 });
    }
    if (String(url).includes("fields=health_status"))
      return new Response(
        JSON.stringify({ health_status: { can_send_message: "BLOCKED", entities: [{ entity_type: "BUSINESS", id: "9", can_send_message: "BLOCKED", errors: [{ error_code: 141010, error_description: "Restricted", possible_solution: "Appeal" }] }, { entity_type: "APP", id: "8", can_send_message: "AVAILABLE" }] } }),
        { status: 200 },
      );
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
      data: { storeId, channel: "APP", number: 52, status: "NEW", items: [], itemCount: 1, subtotal: 1000, total: 1000, customerPhone: "(18) 99000-0003", idemKey: randomUUID() },
    });
    await processEvents([inbound("5518990000003", "m4", "*Pedido #0052 — Pastelaria Teste*\n1× Pastel")]);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toContain("#0052");
    expect(sent[0].body).toContain(`/pedido/${order.id}?t=`);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).whatsappTo).toBe("5518990000003");
  });

  it("número do pedido mandado por outra pessoa: não entrega o link nem liga o pedido a ela", async () => {
    const order = await db.order.create({
      data: { storeId, channel: "APP", number: 53, status: "NEW", items: [], itemCount: 1, subtotal: 1000, total: 1000, customerPhone: "(18) 99000-0010", idemKey: randomUUID() },
    });
    await processEvents([inbound("5518990000011", "m20", "pedido #53")]);
    expect(sent.every((m) => !m.body.includes(`/pedido/${order.id}`))).toBe(true);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).whatsappTo).toBeNull();
  });

  it("confirmação do pedido sai uma vez só, mesmo citando o pedido de novo", async () => {
    await db.order.create({
      data: { storeId, channel: "APP", number: 54, status: "NEW", items: [], itemCount: 1, subtotal: 1000, total: 1000, customerPhone: "18990000012", idemKey: randomUUID() },
    });
    const t = Date.now();
    await processEvents([inbound("5518990000012", "m21", "*Pedido #0054*", new Date(t))]);
    await processEvents([inbound("5518990000012", "m22", "*Pedido #0054*", new Date(t + 1000))]);
    await processEvents([inbound("5518990000012", "m23", "*Pedido #0054*", new Date(t + 2000))]);
    expect(sent.filter((m) => m.body.includes("#0054"))).toHaveLength(1);
  });

  it("Meta reenvia uma mensagem antiga depois de uma nova: não responde de novo nem volta o horário", async () => {
    const t = Date.now();
    await processEvents([inbound("5518990000013", "m24", "Oi", new Date(t - 60_000))]);
    await processEvents([inbound("5518990000013", "m25", "tudo bem?", new Date(t))]);
    await db.whatsAppContact.updateMany({ where: { storeId, waId: "5518990000013" }, data: { lastBotReplyAt: null } });
    await processEvents([inbound("5518990000013", "m24", "Oi", new Date(t - 60_000))]);
    expect(sent).toHaveLength(1);
    const c = await db.whatsAppContact.findFirstOrThrow({ where: { storeId, waId: "5518990000013" } });
    expect(c.lastInboundAt.getTime()).toBe(t);
    expect(c.lastInboundId).toBe("m25");
  });

  it("lojista chamou primeiro pelo celular: o robô não entra na conversa", async () => {
    const t = new Date();
    await processEvents([{ kind: "echo", phoneNumberId: PN, waId: "5518990000014", at: t }]);
    await processEvents([inbound("5518990000014", "m26", "Oi, recebi sua mensagem", new Date(t.getTime() + 1000))]);
    expect(sent).toHaveLength(0);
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

describe("saudação: uma vez só e com o que a loja oferece agora", () => {
  const contact = (waId: string) => db.whatsAppContact.findUniqueOrThrow({ where: { storeId_waId: { storeId, waId } } });

  it("duas mensagens quase juntas: uma saudação só", async () => {
    const waId = "5518990000040";
    const t = Date.now();
    sendDelayMs = 150;
    const first = processEvents([inbound(waId, "m40", "oi", new Date(t))]);
    // a segunda chega enquanto a primeira resposta ainda está saindo
    await vi.waitFor(async () => expect(await db.whatsAppContact.count({ where: { storeId, waId } })).toBe(1));
    await Promise.all([first, processEvents([inbound(waId, "m41", "boa tarde", new Date(t + 1000))])]);
    expect(sent).toHaveLength(1);
    expect((await contact(waId)).lastBotReplyAt).not.toBeNull();
  });

  it("a saudação não saiu: devolve a vez e a próxima mensagem é respondida", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const waId = "5518990000042";
    const t = Date.now();
    sendFails = true;
    await processEvents([inbound(waId, "m42", "oi", new Date(t))]);
    expect((await contact(waId)).lastBotReplyAt).toBeNull();
    err.mockRestore();
    sendFails = false;
    await processEvents([inbound(waId, "m43", "oi?", new Date(t + 1000))]);
    expect(sent).toHaveLength(1);
  });

  it("a saudação recente não segura a confirmação do pedido", async () => {
    const waId = "5518990000044";
    const t = Date.now();
    await processEvents([inbound(waId, "m44", "oi", new Date(t))]);
    await db.order.create({
      data: { storeId, channel: "APP", number: 60, status: "NEW", items: [], itemCount: 1, subtotal: 1000, total: 1000, customerPhone: "18990000044", idemKey: randomUUID() },
    });
    await processEvents([inbound(waId, "m45", "*Pedido #0060*", new Date(t + 1000))]);
    expect(sent.map((m) => m.body.includes("#0060"))).toEqual([false, true]);
  });

  it("pedidos pausados: a saudação avisa a pausa e quando volta", async () => {
    // aberta 24 h todos os dias
    const openingHours = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["00:00", "00:00"]]])));
    await db.store.update({ where: { id: storeId }, data: { openingHours, acceptingOrders: false, pausedUntil: new Date(Date.now() + 3_600_000) } });
    await processEvents([inbound("5518990000046", "m46", "oi")]);
    expect(sent[0].body).toMatch(/pausados agora \(volta às \d\d:\d\d\)/);
    expect(sent[0].body).not.toMatch(/abertos agora|faça seu pedido/);
    // a pausa venceu: volta ao normal sozinha
    await db.store.update({ where: { id: storeId }, data: { pausedUntil: new Date(Date.now() - 60_000) } });
    await processEvents([inbound("5518990000047", "m47", "oi")]);
    expect(sent[1].body).toContain("Estamos abertos agora. Veja o cardápio e faça seu pedido por aqui:");
    await db.store.update({ where: { id: storeId }, data: { openingHours: "{}", acceptingOrders: true, pausedUntil: null } });
  });

  it("loja que presta serviços fala em catálogo; garagem, em veículos", async () => {
    await db.store.update({ where: { id: storeId }, data: { offersServices: true } });
    await processEvents([inbound("5518990000048", "m48", "oi")]);
    expect(sent[0].body).toContain("Veja o catálogo");
    await db.store.update({ where: { id: storeId }, data: { offersServices: false, sellsVehicles: true } });
    await processEvents([inbound("5518990000049", "m49", "oi")]);
    expect(sent[1].body).toContain("Veja os veículos por aqui:");
    await db.store.update({ where: { id: storeId }, data: { sellsVehicles: false } });
  });

  it("avisos de status desligados: a confirmação não promete avisar", async () => {
    await db.storeWhatsApp.update({ where: { storeId }, data: { statusUpdates: false } });
    await db.order.create({
      data: { storeId, channel: "APP", number: 61, status: "NEW", items: [], itemCount: 1, subtotal: 1000, total: 1000, customerPhone: "18990000050", idemKey: randomUUID() },
    });
    await processEvents([inbound("5518990000050", "m50", "*Pedido #0061*")]);
    expect(sent[0].body).toContain("/pedido/");
    expect(sent[0].body).not.toContain("Avisamos por aqui");
    await db.storeWhatsApp.update({ where: { storeId }, data: { statusUpdates: true } });
  });
});

describe("loja fora do ar", () => {
  const contacts = (waId: string) => db.whatsAppContact.count({ where: { storeId, waId } });
  afterEach(() => db.store.update({ where: { id: storeId }, data: { status: "ACTIVE", deletedAt: null } }));

  it("suspensa: guarda o contato, mas não manda a saudação (o link não abre)", async () => {
    await db.store.update({ where: { id: storeId }, data: { status: "SUSPENDED" } });
    await processEvents([inbound("5518990000060", "m60", "oi")]);
    expect(sent).toHaveLength(0);
    expect(await contacts("5518990000060")).toBe(1);
  });

  it("excluída: não responde nem guarda o contato, inclusive quando o ex-lojista escreve pelo celular", async () => {
    await db.store.update({ where: { id: storeId }, data: { status: "DELETED", deletedAt: new Date() } });
    await processEvents([inbound("5518990000061", "m61", "oi")]);
    await processEvents([{ kind: "echo", phoneNumberId: PN, waId: "5518990000062", at: new Date() }]);
    expect(sent).toHaveLength(0);
    expect((await contacts("5518990000061")) + (await contacts("5518990000062"))).toBe(0);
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
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ id: WABA, changes: [{ field: "messages", value: { metadata: { phone_number_id: PN }, contacts: [{ wa_id: "5518990000008", profile: { name: "Ana" } }], messages: [{ from: "5518990000008", id: "m10", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "Oi" } }] } }] }],
    });
    const forged = await POST(new Request("http://x/api/whatsapp/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body + "x") } }));
    expect(forged.status).toBe(401);
    // a recusa fica no registro, sem dados do cliente (senão a chave errada passa despercebida)
    const line = warn.mock.calls.map((c) => String(c[0])).join("\n");
    expect(line).toContain("bad_signature");
    expect(line).not.toContain("5518990000008");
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

describe("resposta que a Meta não entregou", () => {
  const conn = () => db.storeWhatsApp.findUniqueOrThrow({ where: { storeId } });
  // os testes de cima deixam a loja desconectada
  beforeEach(() => saveConnection(storeId, { wabaId: WABA, phoneNumberId: PN, displayPhone: "", verifiedName: "", token: "TOKEN" }));

  it("conta bloqueada: avisa no painel com o motivo no registro, e o cliente não conta como respondido", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const t = Date.now();
    await processEvents([inbound("5518990000030", "m30", "Oi", new Date(t))]);
    // o aviso da Meta pode trazer o número sem o nono dígito
    await processEvents([{ kind: "failed", phoneNumberId: PN, waId: "551890000030", code: 131031 }]);
    expect(sendBlocked((await conn()).lastError)).toBe(true);
    const log = err.mock.calls.map((c) => String(c[0])).join("\n");
    expect(log).toContain("141010");
    expect(log).not.toContain("90000030");
    err.mockRestore();
    // próxima mensagem: tenta de novo em vez de ficar 12 h quieto
    await processEvents([inbound("5518990000030", "m31", "Oi?", new Date(t + 1000))]);
    expect(sent).toHaveLength(2);
    // voltou a entregar: o painel volta ao normal
    await processEvents([{ kind: "delivered", phoneNumberId: PN }]);
    expect((await conn()).lastError).toBeNull();
  });

  it("falha só daquele cliente: não marca a loja como bloqueada", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await processEvents([{ kind: "failed", phoneNumberId: PN, waId: "5518990000031", code: 131026 }]);
    err.mockRestore();
    expect((await conn()).lastError).toBeNull();
  });
});
