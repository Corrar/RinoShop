import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CALENDAR_SCOPE,
  CalendarAuthError,
  calendarConnectEnabled,
  calendarExists,
  createVitraaCalendar,
  deleteEvent,
  finishCalendarFlow,
  freshAccessToken,
  googleEvent,
  googleEventId,
  readCalendarFlow,
  startCalendarFlow,
  upsertEvent,
} from "@/lib/google-calendar";
import { sealToken } from "@/lib/oauth";
import type { CalendarOrder } from "@/lib/calendar-feed";

const order = (over: Partial<CalendarOrder> = {}): CalendarOrder => ({
  id: "ord1",
  number: 12,
  preferredSlot: "2026-12-19|MORNING",
  customerName: "Ana",
  customerPhone: "18990001122",
  address: "Rua A, 10",
  mode: "DELIVERY",
  items: [{ name: "Lavagem completa", qty: 1, note: "", options: [], answers: [{ q: "Modelo do carro", a: "Gol" }] }],
  updatedAt: new Date("2026-12-16T12:00:00Z"),
  ...over,
});
const PANEL = "https://vitraa.com.br/painel/pedidos";

type Call = { url: string; method: string; body: string; auth: string | null };
let calls: Call[] = [];
/** responde cada chamada na ordem; guarda o que foi pedido */
function mockFetch(...responses: { status: number; json?: unknown }[]) {
  let i = 0;
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({ url: String(url), method: init?.method ?? "GET", body: init?.body ? String(init.body) : "", auth: headers.get("Authorization") });
    const r = responses[Math.min(i++, responses.length - 1)];
    return new Response(r.json === undefined ? null : JSON.stringify(r.json), { status: r.status, headers: { "Content-Type": "application/json" } });
  });
}

beforeEach(() => {
  calls = [];
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste-com-32-caracteres!!");
  vi.stubEnv("GOOGLE_CLIENT_ID", "cid.apps.googleusercontent.com");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "csecret");
  vi.stubEnv("GOOGLE_CALENDAR_ENABLED", "1");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://vitraa.com.br");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("liga e desliga", () => {
  it("só aparece com as chaves do Google e a chave de liberação", () => {
    expect(calendarConnectEnabled()).toBe(true);
    vi.stubEnv("GOOGLE_CALENDAR_ENABLED", "");
    expect(calendarConnectEnabled()).toBe(false);
    vi.stubEnv("GOOGLE_CALENDAR_ENABLED", "1");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    expect(calendarConnectEnabled()).toBe(false);
  });
});

describe("início e volta do Google", () => {
  it("pede só a agenda criada pelo app, acesso offline e a tela de escolha de conta", async () => {
    const { url, cookie } = await startCalendarFlow("store1");
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("scope")).toBe(`openid email ${CALENDAR_SCOPE}`);
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("prompt")).toBe("consent select_account");
    expect(u.searchParams.get("redirect_uri")).toBe("https://vitraa.com.br/api/auth/google/callback");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    const flow = await readCalendarFlow(cookie);
    expect(flow?.storeId).toBe("store1");
    expect(flow?.state).toBe(u.searchParams.get("state"));
  });
  it("cookie adulterado ou de outro fluxo não vale", async () => {
    expect(await readCalendarFlow("lixo")).toBeNull();
    expect(await readCalendarFlow(undefined)).toBeNull();
  });
  it("sem a permissão da agenda marcada, a conexão é recusada", async () => {
    const { cookie } = await startCalendarFlow("store1");
    const flow = (await readCalendarFlow(cookie))!;
    mockFetch({ status: 200, json: { access_token: "at", refresh_token: "rt", scope: "openid https://www.googleapis.com/auth/userinfo.email", id_token: "x" } });
    await expect(finishCalendarFlow(flow, "code")).rejects.toThrow("scope");
  });
  it("sem refresh token, a conexão é recusada", async () => {
    const { cookie } = await startCalendarFlow("store1");
    const flow = (await readCalendarFlow(cookie))!;
    mockFetch({ status: 200, json: { access_token: "at", scope: `openid ${CALENDAR_SCOPE}`, id_token: "x" } });
    await expect(finishCalendarFlow(flow, "code")).rejects.toThrow("refresh");
  });
});

describe("token de acesso", () => {
  it("troca o refresh token guardado (cifrado) por um token de acesso", async () => {
    mockFetch({ status: 200, json: { access_token: "novo" } });
    expect(await freshAccessToken(sealToken("rt-123"))).toBe("novo");
    expect(calls[0].url).toBe("https://oauth2.googleapis.com/token");
    expect(calls[0].body).toContain("grant_type=refresh_token");
    expect(calls[0].body).toContain("refresh_token=rt-123");
  });
  it("acesso revogado no Google vira CalendarAuthError", async () => {
    mockFetch({ status: 400, json: { error: "invalid_grant" } });
    await expect(freshAccessToken(sealToken("rt"))).rejects.toBeInstanceOf(CalendarAuthError);
  });
  it("erro das chaves do servidor (invalid_client) NÃO é tratado como acesso revogado pelo lojista", async () => {
    mockFetch({ status: 401, json: { error: "invalid_client" } });
    const err = await freshAccessToken(sealToken("rt")).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(CalendarAuthError);
  });
  it("token guardado ilegível também", async () => {
    await expect(freshAccessToken("v1.x.y.z")).rejects.toBeInstanceOf(CalendarAuthError);
  });
});

describe("evento", () => {
  it("id estável e aceito pelo Google (só 0-9 e a-v)", () => {
    expect(googleEventId("cmxpgqosh00057de7jti7vgi2")).toMatch(/^[0-9a-v]{5,1024}$/);
    expect(googleEventId("a")).toBe(googleEventId("a"));
    expect(googleEventId("a")).not.toBe(googleEventId("b"));
  });
  it("período vira horário de São Paulo; qualquer horário vira dia inteiro", () => {
    const e = googleEvent(order(), PANEL)!;
    expect(e.summary).toBe("#0012 Lavagem completa — Ana");
    expect(e.start).toEqual({ dateTime: "2026-12-19T11:00:00Z", timeZone: "America/Sao_Paulo" });
    expect(e.end).toEqual({ dateTime: "2026-12-19T15:00:00Z", timeZone: "America/Sao_Paulo" });
    expect(e.location).toBe("Rua A, 10");
    expect(e.description).toContain("Modelo do carro: Gol");
    const all = googleEvent(order({ preferredSlot: "2026-12-31|ANY" }), PANEL)!;
    expect(all.start).toEqual({ date: "2026-12-31" });
    expect(all.end).toEqual({ date: "2027-01-01" });
    expect(googleEvent(order({ preferredSlot: null }), PANEL)).toBeNull();
  });
});

describe("API da agenda", () => {
  it("cria a agenda Vitraa com o fuso de São Paulo", async () => {
    mockFetch({ status: 200, json: { id: "cal123@group.calendar.google.com" } });
    expect(await createVitraaCalendar("at", "Lava Rápido")).toBe("cal123@group.calendar.google.com");
    expect(calls[0].url).toBe("https://www.googleapis.com/calendar/v3/calendars");
    expect(calls[0].auth).toBe("Bearer at");
    expect(JSON.parse(calls[0].body)).toMatchObject({ summary: "Vitraa · Lava Rápido", timeZone: "America/Sao_Paulo" });
  });
  it("atualiza o evento; se ainda não existe, cria com o mesmo id", async () => {
    mockFetch({ status: 404, json: {} }, { status: 200, json: { id: "x" } });
    expect(await upsertEvent("at", "cal 1@g", order(), PANEL)).toBe("ok");
    expect(calls[0].method).toBe("PUT");
    expect(calls[0].url).toBe(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent("cal 1@g")}/events/${googleEventId("ord1")}`);
    expect(calls[1].method).toBe("POST");
    expect(JSON.parse(calls[1].body).id).toBe(googleEventId("ord1"));
  });
  it("o evento vai sempre como confirmado (reaparece se o lojista tinha apagado na mão)", async () => {
    mockFetch({ status: 200, json: { id: "x" } });
    await upsertEvent("at", "cal", order(), PANEL);
    expect(JSON.parse(calls[0].body).status).toBe("confirmed");
  });
  it("falha passageira do Google (500 ou limite de uso) é tentada mais uma vez", async () => {
    mockFetch({ status: 500, json: {} }, { status: 200, json: { id: "x" } });
    expect(await upsertEvent("at", "cal", order(), PANEL)).toBe("ok");
    expect(calls).toHaveLength(2);
    calls = [];
    mockFetch({ status: 429, json: {} }, { status: 200, json: { id: "x" } });
    expect(await upsertEvent("at", "cal", order(), PANEL)).toBe("ok");
  });
  it("agenda nova: cria direto (POST); se o evento já existe (409), atualiza", async () => {
    mockFetch({ status: 200, json: { id: "x" } });
    expect(await upsertEvent("at", "cal", order(), PANEL, { fresh: true })).toBe("ok");
    expect(calls.map((c) => c.method)).toEqual(["POST"]);
    calls = [];
    mockFetch({ status: 409, json: {} }, { status: 200, json: { id: "x" } });
    expect(await upsertEvent("at", "cal", order(), PANEL, { fresh: true })).toBe("ok");
    expect(calls.map((c) => c.method)).toEqual(["POST", "PUT"]);
  });
  it("confere se a agenda guardada ainda existe", async () => {
    mockFetch({ status: 200, json: { id: "cal" } });
    expect(await calendarExists("at", "cal")).toBe(true);
    mockFetch({ status: 404, json: {} });
    expect(await calendarExists("at", "cal")).toBe(false);
  });
  it("agenda apagada pelo lojista: avisa para recriar", async () => {
    mockFetch({ status: 404, json: {} }, { status: 404, json: {} });
    expect(await upsertEvent("at", "cal", order(), PANEL)).toBe("calendar-gone");
  });
  it("acesso recusado vira CalendarAuthError", async () => {
    mockFetch({ status: 401, json: {} });
    await expect(upsertEvent("at", "cal", order(), PANEL)).rejects.toBeInstanceOf(CalendarAuthError);
  });
  it("apagar evento que já não existe não é erro", async () => {
    mockFetch({ status: 410, json: {} });
    await expect(deleteEvent("at", "cal", "ord1")).resolves.toBeUndefined();
    expect(calls[0].method).toBe("DELETE");
  });
});
