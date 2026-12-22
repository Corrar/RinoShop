import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { createHmac } from "node:crypto";
import { WhatsAppApiError, WhatsAppAuthError, checkAppSecret, checkAssets, exchangeCode, requestSync, sendText, subscribeApp } from "@/lib/whatsapp/api";

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };
let calls: Call[] = [];
let replies: Array<{ status: number; body: unknown }> = [];

beforeEach(() => {
  calls = [];
  replies = [];
  vi.stubEnv("WHATSAPP_APP_ID", "APP1");
  vi.stubEnv("WHATSAPP_APP_SECRET", "SECRET1");
  vi.stubEnv("WHATSAPP_GRAPH_VERSION", "v27.0");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : null });
    const r = replies.shift() ?? { status: 200, body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Graph API do WhatsApp", () => {
  it("troca o código pelo token no servidor, com a chave secreta", async () => {
    replies.push({ status: 200, body: { access_token: "BIZ-TOKEN", token_type: "bearer" } });
    expect(await exchangeCode("CODE-1")).toBe("BIZ-TOKEN");
    const u = new URL(calls[0].url);
    expect(u.origin + u.pathname).toBe("https://graph.facebook.com/v27.0/oauth/access_token");
    expect(u.searchParams.get("client_id")).toBe("APP1");
    expect(u.searchParams.get("client_secret")).toBe("SECRET1");
    expect(u.searchParams.get("code")).toBe("CODE-1");
  });

  it("código recusado vira erro", async () => {
    replies.push({ status: 400, body: { error: { message: "Invalid code", code: 100 } } });
    await expect(exchangeCode("x")).rejects.toBeInstanceOf(WhatsAppApiError);
  });

  it("confere que o número é mesmo daquele WABA e daquele token", async () => {
    replies.push({ status: 200, body: { data: [{ id: "PN1", display_phone_number: "+55 18 99999-0000", verified_name: "Pastelaria" }] } });
    expect(await checkAssets("T", "WABA1", "PN1")).toEqual({ displayPhone: "+55 18 99999-0000", verifiedName: "Pastelaria" });
    expect(calls[0].url).toContain("/WABA1/phone_numbers");
    expect(calls[0].headers.Authorization).toBe("Bearer T");
    replies.push({ status: 200, body: { data: [{ id: "OUTRO" }] } });
    await expect(checkAssets("T", "WABA1", "PN1")).rejects.toBeInstanceOf(WhatsAppApiError);
  });

  it("inscreve o app nos avisos e pede a sincronização da coexistência (falha na sincronização não derruba)", async () => {
    replies.push({ status: 200, body: { success: true } });
    await subscribeApp("T", "WABA1");
    expect(calls[0]).toMatchObject({ method: "POST" });
    expect(calls[0].url).toBe("https://graph.facebook.com/v27.0/WABA1/subscribed_apps");
    replies.push({ status: 200, body: { request_id: "r1" } }, { status: 400, body: { error: { message: "already", code: 100 } } });
    await expect(requestSync("T", "PN1")).resolves.toBeUndefined();
    expect(calls.slice(1).map((c) => (c.body as { sync_type: string }).sync_type)).toEqual(["smb_app_state_sync", "history"]);
  });

  it("manda texto pelo número da loja", async () => {
    replies.push({ status: 200, body: { messages: [{ id: "wamid.OUT" }] } });
    const r = await sendText({ phoneNumberId: "PN1", token: "T" }, "5518997123456", "Olá");
    expect(r).toEqual({ ok: true, id: "wamid.OUT" });
    expect(calls[0].url).toBe("https://graph.facebook.com/v27.0/PN1/messages");
    expect(calls[0].body).toEqual({ messaging_product: "whatsapp", recipient_type: "individual", to: "5518997123456", type: "text", text: { preview_url: true, body: "Olá" } });
  });

  it("fora da janela de 24 h: não lança, devolve o código; token recusado lança erro de acesso", async () => {
    replies.push({ status: 400, body: { error: { message: "Re-engagement", code: 131047 } } });
    expect(await sendText({ phoneNumberId: "PN1", token: "T" }, "55", "x")).toEqual({ ok: false, code: 131047 });
    replies.push({ status: 401, body: { error: { message: "expired", code: 190 } } });
    await expect(sendText({ phoneNumberId: "PN1", token: "T" }, "55", "x")).rejects.toBeInstanceOf(WhatsAppAuthError);
  });
});

describe("chave secreta do app", () => {
  it("confere com a Meta usando a prova assinada, sem mandar a chave", async () => {
    replies.push({ status: 200, body: { id: "222" } });
    expect(await checkAppSecret("TOK", "222")).toBe(true);
    const u = new URL(calls[0].url);
    expect(u.pathname).toBe("/v27.0/222");
    expect(u.searchParams.get("appsecret_proof")).toBe(createHmac("sha256", "SECRET1").update("TOK").digest("hex"));
    expect(calls[0].url).not.toContain("SECRET1");
  });
  it("chave de outro app: a Meta recusa a prova", async () => {
    replies.push({ status: 400, body: { error: { message: "Invalid appsecret_proof provided in the API argument", code: 100 } } });
    expect(await checkAppSecret("TOK", "222")).toBe(false);
  });
  it("outro erro da Meta não vira chave errada", async () => {
    replies.push({ status: 500, body: { error: { message: "Service unavailable", code: 2 } } });
    await expect(checkAppSecret("TOK", "222")).rejects.toBeInstanceOf(WhatsAppApiError);
  });
});

describe("cliente com nome de usuário (sem telefone)", () => {
  it("responde pelo identificador, no campo recipient", async () => {
    replies.push({ status: 200, body: { messages: [{ id: "wamid.1" }] } });
    await sendText({ phoneNumberId: "222", token: "TOK" }, "BR.13491208655302741918", "Oi");
    expect(calls[0].body).toMatchObject({ recipient: "BR.13491208655302741918" });
    expect(calls[0].body).not.toHaveProperty("to");
  });
});
