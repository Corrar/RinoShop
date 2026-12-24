/**
 * Conexão do WhatsApp da loja (Cadastro Incorporado), com a Graph API simulada (prefixo "wac-vt").
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { db } from "@/lib/db";
import { connectStoreWhatsApp, connectTestNumber, disconnectStoreWhatsApp } from "@/lib/whatsapp/connect";
import { connByStore, saveConnection } from "@/lib/whatsapp/store";

const TAG = `wac-vt-${randomUUID().slice(0, 8)}`;
const PN = `PN-${TAG}`;
const WABA = `W-${TAG}`;
let storeId = "";
let otherStoreId = "";
let calls: { url: string; method: string; body?: string }[] = [];
let tokenOk = true;
let secretOk = true;

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  const owner = await db.user.create({ data: { name: "WA", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Loja A" } })).id;
  const owner2 = await db.user.create({ data: { name: "WA2", email: `${TAG}-2@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  otherStoreId = (await db.store.create({ data: { slug: `${TAG}-2`, ownerId: owner2.id, categoryId: category.id, name: "Loja B" } })).id;
});

beforeEach(() => {
  calls = [];
  tokenOk = true;
  secretOk = true;
  vi.stubEnv("WHATSAPP_APP_ID", "APP1");
  vi.stubEnv("WHATSAPP_APP_SECRET", "SECRET1");
  vi.stubEnv("WHATSAPP_CONFIG_ID", "CFG1");
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "VERIFY1");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const u = String(url);
    calls.push({ url: u, method: init.method ?? "GET", body: init.body ? String(init.body) : undefined });
    if (u.includes("appsecret_proof="))
      return secretOk ? new Response(JSON.stringify({ id: PN }), { status: 200 }) : new Response(JSON.stringify({ error: { message: "Invalid appsecret_proof provided in the API argument", code: 100 } }), { status: 400 });
    if (u.includes("/oauth/access_token"))
      return tokenOk
        ? new Response(JSON.stringify({ access_token: "BIZTOKEN" }), { status: 200 })
        : new Response(JSON.stringify({ error: { message: "code expired", code: 100 } }), { status: 400 });
    if (u.includes(`/${WABA}/phone_numbers`))
      return new Response(JSON.stringify({ data: [{ id: PN, display_phone_number: "+55 18 99712-3456", verified_name: "Loja A" }] }), { status: 200 });
    if (u.includes(`/${WABA}/subscribed_apps`)) return new Response(JSON.stringify({ success: true }), { status: 200 });
    if (u.includes(`/${PN}/smb_app_data`)) return new Response(JSON.stringify({ success: true }), { status: 200 });
    return new Response("{}", { status: 404 });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

const input = { code: "CODE123", wabaId: WABA, phoneNumberId: PN };

describe("connectStoreWhatsApp", () => {
  it("troca o código, confere o número, assina o app e guarda a conexão", async () => {
    const r = await connectStoreWhatsApp(storeId, input);
    expect(r.ok).toBe(true);
    const conn = await connByStore(storeId);
    expect(conn?.phoneNumberId).toBe(PN);
    expect(conn?.token).toBe("BIZTOKEN");
    const view = await db.storeWhatsApp.findUniqueOrThrow({ where: { storeId } });
    expect(view.displayPhone).toBe("+55 18 99712-3456");
    expect(view.accessToken).not.toContain("BIZTOKEN");
    expect(calls.some((c) => c.url.includes(`/${WABA}/subscribed_apps`) && c.method === "POST")).toBe(true);
    // pede a sincronização da coexistência (contatos e histórico)
    expect(calls.filter((c) => c.url.includes("/smb_app_data")).length).toBe(2);
  });

  it("código vencido: não guarda nada e explica", async () => {
    await db.storeWhatsApp.deleteMany({ where: { storeId } });
    tokenOk = false;
    const r = await connectStoreWhatsApp(storeId, input);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/de novo/i);
    expect(await db.storeWhatsApp.findUnique({ where: { storeId } })).toBeNull();
  });

  it("número que não é da conta informada: recusa", async () => {
    const r = await connectStoreWhatsApp(storeId, { ...input, phoneNumberId: "OUTRO" });
    expect(r.ok).toBe(false);
    expect(await db.storeWhatsApp.findUnique({ where: { storeId } })).toBeNull();
  });

  it("ids com formato estranho: recusa sem chamar a Meta", async () => {
    const r = await connectStoreWhatsApp(storeId, { code: "", wabaId: "../x", phoneNumberId: PN });
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("número já ligado a outra loja: recusa com a mensagem certa", async () => {
    expect((await connectStoreWhatsApp(storeId, input)).ok).toBe(true);
    const r = await connectStoreWhatsApp(otherStoreId, input);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/outra loja/);
  });

  it("número que a Meta desconectou de outra loja: pode ser ligado a esta", async () => {
    await db.storeWhatsApp.updateMany({ where: { phoneNumberId: PN }, data: { status: "DISCONNECTED" } });
    const r = await connectStoreWhatsApp(otherStoreId, input);
    expect(r.ok).toBe(true);
    expect((await db.storeWhatsApp.findUniqueOrThrow({ where: { phoneNumberId: PN } })).storeId).toBe(otherStoreId);
    expect(await db.storeWhatsApp.findUnique({ where: { storeId } })).toBeNull();
  });

  it("número de uma loja excluída: pode ser ligado a esta, mesmo ainda marcado como conectado", async () => {
    await db.storeWhatsApp.deleteMany({ where: { phoneNumberId: PN } });
    expect((await connectStoreWhatsApp(storeId, input)).ok).toBe(true);
    await db.store.update({ where: { id: storeId }, data: { status: "DELETED", deletedAt: new Date() } });
    const r = await connectStoreWhatsApp(otherStoreId, input);
    await db.store.update({ where: { id: storeId }, data: { status: "ACTIVE", deletedAt: null } });
    expect(r.ok).toBe(true);
    expect((await db.storeWhatsApp.findUniqueOrThrow({ where: { phoneNumberId: PN } })).storeId).toBe(otherStoreId);
  });

  it("número de teste: conecta com a chave do servidor, sem código e sem sincronizar o app do celular", async () => {
    await db.storeWhatsApp.deleteMany({ where: { phoneNumberId: PN } });
    vi.stubEnv("WHATSAPP_TEST_TOKEN", "TESTTOKEN");
    vi.stubEnv("WHATSAPP_TEST_WABA_ID", WABA);
    vi.stubEnv("WHATSAPP_TEST_PHONE_ID", PN);
    vi.stubEnv("WHATSAPP_STORES", TAG);
    expect((await connectTestNumber(otherStoreId)).ok).toBe(false);
    expect(calls).toHaveLength(0);
    const r = await connectTestNumber(storeId);
    expect(r.ok).toBe(true);
    expect((await connByStore(storeId))?.token).toBe("TESTTOKEN");
    expect(calls.some((c) => c.url.includes("/oauth/access_token") || c.url.includes("/smb_app_data"))).toBe(false);
    expect(calls.some((c) => c.url.includes(`/${WABA}/subscribed_apps`) && c.method === "POST")).toBe(true);
    await db.storeWhatsApp.deleteMany({ where: { phoneNumberId: PN } });
  });

  it("número de teste com a chave secreta errada: explica e não conecta", async () => {
    await db.storeWhatsApp.deleteMany({ where: { phoneNumberId: PN } });
    vi.stubEnv("WHATSAPP_TEST_TOKEN", "TESTTOKEN");
    vi.stubEnv("WHATSAPP_TEST_WABA_ID", WABA);
    vi.stubEnv("WHATSAPP_TEST_PHONE_ID", PN);
    vi.stubEnv("WHATSAPP_STORES", TAG);
    secretOk = false;
    const r = await connectTestNumber(storeId);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/WHATSAPP_APP_SECRET/);
    expect(await db.storeWhatsApp.findUnique({ where: { storeId } })).toBeNull();
  });

  it("loja fora da lista da fase de teste: não conecta e não chama a Meta", async () => {
    vi.stubEnv("WHATSAPP_STORES", "outra-loja");
    const r = await connectStoreWhatsApp(storeId, { ...input, phoneNumberId: "9876543210" });
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("sem as variáveis da Meta: indisponível", async () => {
    vi.stubEnv("WHATSAPP_CONFIG_ID", "");
    const r = await connectStoreWhatsApp(storeId, input);
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
});

describe("disconnectStoreWhatsApp", () => {
  const save = (id: string, phoneNumberId: string) => saveConnection(id, { wabaId: WABA, phoneNumberId, displayPhone: "", verifiedName: "", token: "T" });
  const unsubscribes = () => calls.filter((c) => c.url.includes(`/${WABA}/subscribed_apps`) && c.method === "DELETE").length;
  const left = () => db.storeWhatsApp.count({ where: { wabaId: WABA } });

  it("conta usada também por outra loja: só a última a sair tira a assinatura dos avisos", async () => {
    await db.storeWhatsApp.deleteMany({ where: { wabaId: WABA } });
    await save(storeId, PN);
    await save(otherStoreId, `${PN}-2`);
    await disconnectStoreWhatsApp(storeId);
    expect([unsubscribes(), await left()]).toEqual([0, 1]);
    await disconnectStoreWhatsApp(otherStoreId);
    expect([unsubscribes(), await left()]).toEqual([1, 0]);
  });

  it("Meta fora do ar ou chave ilegível: a loja é desconectada do mesmo jeito", async () => {
    await save(storeId, PN);
    vi.stubGlobal("fetch", async () => {
      throw new Error("sem rede");
    });
    await disconnectStoreWhatsApp(storeId);
    expect(await left()).toBe(0);
    await save(storeId, PN);
    await db.storeWhatsApp.updateMany({ where: { storeId }, data: { accessToken: "estragado" } });
    await disconnectStoreWhatsApp(storeId);
    expect(await left()).toBe(0);
  });
});
