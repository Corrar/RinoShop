/**
 * Sincronização dos pedidos com o Google Agenda da loja (a API do Google é simulada).
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { sealToken } from "@/lib/oauth";
import { slotDay } from "@/lib/preferred-slot";
import { googleEventId } from "@/lib/google-calendar";
import { backfillStore, connectStore, disconnectStore, googleCalendarStatus, removeDeletedOrderFromGoogle, removeOrdersFromGoogle, syncOrderToGoogle } from "@/lib/google-calendar-sync";

const NAME = "Teste Vitest gcal";
let store: { id: string; name: string; state: string };
const day = slotDay(new Date(), 3);

type Call = { url: string; method: string; body: string };
let calls: Call[] = [];
let respond: (c: Call) => { status: number; json?: unknown };
const events = () => calls.filter((c) => c.url.includes("/events"));

// número de pedido sempre diferente: a loja não aceita dois pedidos com o mesmo número,
// e um sorteio repetido derrubava o teste de vez em quando
let seq = 1_000_000 + Math.floor(Math.random() * 1_000_000) * 100;
const nextNumber = () => ++seq;

async function order(status: "NEW" | "ACCEPTED" | "CANCELLED", preferredSlot: string | null) {
  return db.order.create({
    data: {
      storeId: store.id,
      channel: "APP",
      status,
      number: nextNumber(),
      idemKey: randomUUID(),
      items: [{ productId: "p1", name: "Lavagem", qty: 1, unitPrice: 4000, note: "", options: [] }],
      itemCount: 1,
      subtotal: 4000,
      total: 4000,
      customerName: NAME,
      customerPhone: "18990001122",
      preferredSlot,
      mode: "PICKUP",
    },
    select: { id: true },
  });
}
const connect = () =>
  db.storeGoogleCalendar.upsert({
    where: { storeId: store.id },
    create: { storeId: store.id, email: "loja@example.com", calendarId: "cal-1", refreshToken: sealToken("rt-1") },
    update: { calendarId: "cal-1", refreshToken: sealToken("rt-1"), lastError: null },
  });

beforeAll(async () => {
  store = await db.store.findFirstOrThrow({ where: { slug: "acai-tropical" }, select: { id: true, name: true, state: true } });
});
beforeEach(() => {
  calls = [];
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste-com-32-caracteres!!");
  vi.stubEnv("GOOGLE_CLIENT_ID", "cid");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "cs");
  vi.stubEnv("GOOGLE_CALENDAR_ENABLED", "1");
  respond = (c) => (c.url.includes("oauth2.googleapis.com/token") ? { status: 200, json: { access_token: "at" } } : { status: 200, json: { id: "ok" } });
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    const c = { url: String(url), method: init?.method ?? "GET", body: init?.body ? String(init.body) : "" };
    calls.push(c);
    const r = respond(c);
    return new Response(r.json === undefined ? null : JSON.stringify(r.json), { status: r.status, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await db.storeGoogleCalendar.deleteMany({ where: { storeId: store.id } });
});
afterAll(async () => {
  await db.order.deleteMany({ where: { customerName: NAME } });
  await db.$disconnect();
});

describe("syncOrderToGoogle", () => {
  it("loja sem Google conectado: não chama o Google", async () => {
    const o = await order("ACCEPTED", `${day}|MORNING`);
    expect(await syncOrderToGoogle(o.id)).toBe("not-connected");
    expect(calls).toHaveLength(0);
  });

  it("loja de saúde: o WhatsApp do cliente não vai para o Google", async () => {
    await connect();
    const o = await order("ACCEPTED", `${day}|MORNING`);
    await syncOrderToGoogle(o.id);
    expect(events().some((c) => c.body.includes("WhatsApp"))).toBe(true);
    calls = [];
    await db.store.update({ where: { id: store.id }, data: { trade: "nutri" } });
    try {
      expect(await syncOrderToGoogle(o.id)).toBe("saved");
      expect(events().length).toBeGreaterThan(0);
      expect(events().some((c) => c.body.includes("WhatsApp"))).toBe(false);
    } finally {
      await db.store.update({ where: { id: store.id }, data: { trade: null } });
    }
  });

  it("pedido aceito com dia vira evento; cancelado é apagado; novo ou sem dia não vai", async () => {
    await connect();
    const accepted = await order("ACCEPTED", `${day}|MORNING`);
    expect(await syncOrderToGoogle(accepted.id)).toBe("saved");
    expect(events()[0].method).toBe("PUT");
    expect(events()[0].url).toContain(`/calendars/cal-1/events/${googleEventId(accepted.id)}`);

    calls = [];
    await db.order.update({ where: { id: accepted.id }, data: { status: "CANCELLED" } });
    expect(await syncOrderToGoogle(accepted.id)).toBe("removed");
    expect(events()[0].method).toBe("DELETE");

    calls = [];
    expect(await syncOrderToGoogle((await order("NEW", `${day}|MORNING`)).id)).toBe("skipped");
    expect(await syncOrderToGoogle((await order("ACCEPTED", null)).id)).toBe("skipped");
    expect(events()).toHaveLength(0);
    expect((await db.storeGoogleCalendar.findUnique({ where: { storeId: store.id } }))?.lastSyncAt).toBeTruthy();
  });

  it("recurso desligado no servidor: nada vai para o Google, mesmo com a loja conectada", async () => {
    await connect();
    vi.stubEnv("GOOGLE_CALENDAR_ENABLED", "");
    const o = await order("ACCEPTED", `${day}|MORNING`);
    expect(await syncOrderToGoogle(o.id)).toBe("disabled");
    expect(calls).toHaveLength(0);
  });

  it("depois de uma falha, a próxima sincronização que dá certo reenvia os atendimentos que ficaram para trás", async () => {
    await connect();
    await db.order.deleteMany({ where: { customerName: NAME } });
    const missed = await order("ACCEPTED", `${day}|MORNING`);
    await db.storeGoogleCalendar.update({ where: { storeId: store.id }, data: { lastError: "event put: 500" } });
    const next = await order("ACCEPTED", `${day}|AFTERNOON`);
    expect(await syncOrderToGoogle(next.id)).toBe("saved");
    expect(events().some((c) => c.url.includes(googleEventId(missed.id)))).toBe(true);
    const st = await googleCalendarStatus(store.id);
    expect(st).toMatchObject({ needsReconnect: false, failing: false });
  });

  it("atendimento cancelado durante uma falha ou revogação sai da agenda quando a conexão volta", async () => {
    await connect();
    await db.order.deleteMany({ where: { customerName: NAME } });
    // cancelado enquanto o Google falhava: o DELETE não aconteceu
    const lost = await order("CANCELLED", `${day}|MORNING`);
    await db.storeGoogleCalendar.update({ where: { storeId: store.id }, data: { lastError: "event delete: 503" } });
    const next = await order("ACCEPTED", `${day}|AFTERNOON`);
    expect(await syncOrderToGoogle(next.id)).toBe("saved");
    expect(events().some((c) => c.method === "DELETE" && c.url.includes(googleEventId(lost.id)))).toBe(true);

    // revogado: a sincronização do cancelamento é pulada; reconectar e mandar de novo tira da agenda
    calls = [];
    await db.storeGoogleCalendar.update({ where: { storeId: store.id }, data: { lastError: "revogado" } });
    const skipped = await order("CANCELLED", `${day}|EVENING`);
    expect(await syncOrderToGoogle(skipped.id)).toBe("revoked");
    await backfillStore(store.id);
    expect(events().some((c) => c.method === "DELETE" && c.url.includes(googleEventId(skipped.id)))).toBe(true);
  });

  it("falha que não é revogação aparece como aviso, sem pedir para conectar de novo", async () => {
    await connect();
    await db.storeGoogleCalendar.update({ where: { storeId: store.id }, data: { lastError: "event put: 500" } });
    expect(await googleCalendarStatus(store.id)).toMatchObject({ needsReconnect: false, failing: true });
  });

  it("marca de revogado tenta de novo depois de um dia (uma marca errada se conserta sozinha)", async () => {
    await connect();
    await db.storeGoogleCalendar.update({ where: { storeId: store.id }, data: { lastError: "revogado" } });
    await db.$executeRaw`UPDATE "StoreGoogleCalendar" SET "updatedAt" = now() - interval '25 hours' WHERE "storeId" = ${store.id}`;
    const o = await order("ACCEPTED", `${day}|EVENING`);
    expect(await syncOrderToGoogle(o.id)).toBe("saved");
    expect((await googleCalendarStatus(store.id))?.needsReconnect).toBe(false);
  });

  it("acesso revogado no Google: marca a conexão e para de tentar", async () => {
    await connect();
    respond = () => ({ status: 400, json: { error: "invalid_grant" } });
    const o = await order("ACCEPTED", `${day}|AFTERNOON`);
    expect(await syncOrderToGoogle(o.id)).toBe("revoked");
    expect((await googleCalendarStatus(store.id))?.needsReconnect).toBe(true);
    calls = [];
    expect(await syncOrderToGoogle(o.id)).toBe("revoked");
    expect(calls).toHaveLength(0);
  });

  it("agenda apagada pelo lojista: recria e grava o evento, com os atendimentos que já estavam aceitos", async () => {
    await connect();
    await db.order.deleteMany({ where: { customerName: NAME } });
    const earlier = await order("ACCEPTED", `${day}|MORNING`);
    let created = false;
    respond = (c) => {
      if (c.url.includes("oauth2.googleapis.com/token")) return { status: 200, json: { access_token: "at" } };
      if (c.url.endsWith("/calendars") && c.method === "POST") {
        created = true;
        return { status: 200, json: { id: "cal-2" } };
      }
      if (c.url.includes("/calendars/cal-1/")) return { status: 404, json: {} };
      return { status: 200, json: { id: "ok" } };
    };
    const o = await order("ACCEPTED", `${day}|EVENING`);
    expect(await syncOrderToGoogle(o.id)).toBe("saved");
    expect(created).toBe(true);
    expect((await db.storeGoogleCalendar.findUnique({ where: { storeId: store.id } }))?.calendarId).toBe("cal-2");
    const inNew = (id: string) => events().some((c) => c.url.includes("/calendars/cal-2/") && c.body.includes(googleEventId(id)));
    expect([inNew(o.id), inNew(earlier.id)]).toEqual([true, true]);
    // a agenda nova já tem tudo: o próximo pedido vai sozinho
    calls = [];
    expect(await syncOrderToGoogle(o.id)).toBe("saved");
    expect(events()).toHaveLength(1);
  });

  it("falha do Google não derruba nada: devolve 'failed' e guarda o motivo", async () => {
    await connect();
    respond = (c) => (c.url.includes("oauth2.googleapis.com/token") ? { status: 200, json: { access_token: "at" } } : { status: 500, json: {} });
    const o = await order("ACCEPTED", `${day}|MORNING`);
    expect(await syncOrderToGoogle(o.id)).toBe("failed");
    const row = await db.storeGoogleCalendar.findUnique({ where: { storeId: store.id } });
    expect(row?.lastError).toContain("500");
    expect((await googleCalendarStatus(store.id))?.needsReconnect).toBe(false);
  });
});

describe("conectar e desconectar", () => {
  it("conectar cria a agenda e guarda o token cifrado; os atendimentos já aceitos vão num passo à parte", async () => {
    const future = await order("ACCEPTED", `${day}|MORNING`);
    await connectStore(store, { email: "Dono@Example.com", accessToken: "at", refreshToken: "rt-novo" });
    const row = await db.storeGoogleCalendar.findUniqueOrThrow({ where: { storeId: store.id } });
    expect(row.calendarId).toBe("ok");
    expect(row.refreshToken).not.toContain("rt-novo");
    expect(row.refreshToken.startsWith("v1.")).toBe(true);
    // conectar não espera o envio dos atendimentos (a volta do Google precisa ser rápida)
    expect(events()).toHaveLength(0);
    expect(await googleCalendarStatus(store.id)).toEqual({ email: "dono@example.com", needsReconnect: false, failing: false });
    await backfillStore(store.id);
    const sent = events().filter((c) => c.body.includes(googleEventId(future.id)));
    expect(sent[0]?.method).toBe("POST");
  });

  it("um atendimento com problema não impede o envio dos outros", async () => {
    await connect();
    await db.order.deleteMany({ where: { customerName: NAME } });
    const a = await order("ACCEPTED", `${day}|MORNING`);
    const b = await order("ACCEPTED", `${day}|AFTERNOON`);
    respond = (c) => {
      if (c.url.includes("oauth2.googleapis.com/token")) return { status: 200, json: { access_token: "at" } };
      return c.body.includes(googleEventId(a.id)) ? { status: 400, json: {} } : { status: 200, json: { id: "ok" } };
    };
    await backfillStore(store.id);
    expect(events().some((c) => c.body.includes(googleEventId(b.id)))).toBe(true);
  });

  it("conectar de novo com a MESMA conta reaproveita a agenda e não revoga o acesso (o Google revoga por conta)", async () => {
    await connect();
    await connectStore(store, { email: "loja@example.com", accessToken: "at", refreshToken: "rt-2" });
    const row = await db.storeGoogleCalendar.findUniqueOrThrow({ where: { storeId: store.id } });
    expect(row.calendarId).toBe("cal-1");
    expect(calls.some((c) => c.url.endsWith("/calendars") && c.method === "POST")).toBe(false);
    expect(calls.some((c) => c.url.includes("oauth2.googleapis.com/revoke"))).toBe(false);
  });

  it("conectar com OUTRA conta cria agenda nova e revoga o acesso da conta antiga", async () => {
    await connect();
    await connectStore(store, { email: "outra@example.com", accessToken: "at", refreshToken: "rt-2" });
    expect((await db.storeGoogleCalendar.findUniqueOrThrow({ where: { storeId: store.id } })).calendarId).toBe("ok");
    expect(calls.some((c) => c.url.includes("oauth2.googleapis.com/revoke") && c.body.includes("rt-1"))).toBe(true);
  });

  it("desconectar não revoga quando outra loja usa a mesma conta Google", async () => {
    await connect();
    const other = await db.store.findFirstOrThrow({ where: { id: { not: store.id } }, select: { id: true } });
    await db.storeGoogleCalendar.create({ data: { storeId: other.id, email: "loja@example.com", calendarId: "cal-o", refreshToken: sealToken("rt-o") } });
    try {
      await disconnectStore(store.id);
      expect(calls.some((c) => c.url.includes("oauth2.googleapis.com/revoke"))).toBe(false);
      expect(await googleCalendarStatus(store.id)).toBeNull();
    } finally {
      await db.storeGoogleCalendar.deleteMany({ where: { storeId: other.id } });
    }
  });

  it("desconectar revoga o acesso no Google e apaga a conexão", async () => {
    await connect();
    await disconnectStore(store.id);
    expect(calls.some((c) => c.url.includes("oauth2.googleapis.com/revoke") && c.body.includes("rt-1"))).toBe(true);
    expect(await googleCalendarStatus(store.id)).toBeNull();
  });
});

describe("removeOrdersFromGoogle (cliente apagou a conta)", () => {
  it("apaga da agenda os eventos dos pedidos com dia, inclusive concluídos; sem dia não chama o Google", async () => {
    await connect();
    const done = await order("ACCEPTED", `${day}|MORNING`);
    await db.order.update({ where: { id: done.id }, data: { status: "COMPLETED" } });
    const noSlot = await order("ACCEPTED", null);
    await removeOrdersFromGoogle([done.id, noSlot.id]);
    const del = events().filter((c) => c.method === "DELETE");
    expect(del).toHaveLength(1);
    expect(del[0].url).toContain(`/events/${googleEventId(done.id)}`);
  });

  it("recurso desligado ou loja sem Google: não chama nada e não lança", async () => {
    const o = await order("ACCEPTED", `${day}|MORNING`);
    await removeOrdersFromGoogle([o.id]);
    expect(calls).toHaveLength(0);
    await connect();
    vi.stubEnv("GOOGLE_CALENDAR_ENABLED", "0");
    await removeOrdersFromGoogle([o.id]);
    expect(calls).toHaveLength(0);
  });
});

describe("removeDeletedOrderFromGoogle (loja apagou o pedido)", () => {
  it("o pedido já saiu do banco: apaga o evento pela loja e pelo id", async () => {
    await connect();
    const o = await order("ACCEPTED", `${day}|MORNING`);
    await db.order.delete({ where: { id: o.id } });
    await removeDeletedOrderFromGoogle({ id: o.id, storeId: store.id, preferredSlot: `${day}|MORNING` });
    const del = events().filter((c) => c.method === "DELETE");
    expect(del).toHaveLength(1);
    expect(del[0].url).toContain(`/events/${googleEventId(o.id)}`);
  });

  it("pedido sem dia não chama o Google", async () => {
    await connect();
    await removeDeletedOrderFromGoogle({ id: "pedido-sem-dia", storeId: store.id, preferredSlot: null });
    expect(events().filter((c) => c.method === "DELETE")).toHaveLength(0);
  });
});
