/** Relatório do paciente: cópia congelada e cifrada, link que vence, cancela e não diz por que falhou. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clientsExport } from "@/lib/clients/export";
import { cancelReport, createReport, latestReport, openReport, peekReport, reportData } from "@/lib/clients/report";
import { openJson, sealJson } from "@/lib/clients/secret";
import { getClient, lockClient, saveClient, saveRecord, voidRecord } from "@/lib/clients/server";
import { assessmentSchema, clientDataSchema, type ClientData } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { rateLimitStoreKey } from "@/lib/rate-limit";
import { makeReport, stopReport } from "@/app/painel/pacientes/[id]/relatorio/actions";
import ClientReportPage from "@/app/painel/pacientes/[id]/relatorio/page";
import PatientReportPage from "@/app/relatorio/[id]/page";

const TAG = `relatorio-${randomUUID().slice(0, 8)}`;
const NOW = new Date("2026-12-30T15:00:00Z");
const DAY = 86_400_000;
const SECRET = { conditions: "doenca-secreta", medicines: "remedio-secreto", note: "observacao-secreta", allergies: "alergia-secreta", avoids: "", routine: "rotina-secreta" };
let ownerId = "";
let storeId = "";
let otherId = "";
/** um endereço por teste: o limite de um não alcança o outro */
let ip = "";
const ips: string[] = [];
beforeEach(() => void ips.push((ip = `teste-${randomUUID()}`)));

const gate = vi.hoisted(() => ({ storeId: "" }));
vi.mock("@/lib/clients/gate", () => ({ requireClients: async () => ({ store: { id: gate.storeId } }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), usePathname: () => "/painel", useRouter: () => ({}) }));

const newStore = async (slug: string, categoryId: string) =>
  (await db.store.create({ data: { slug, name: "Espaço de Teste", description: "", address: "", ownerId, categoryId, proName: "Lia Exemplo", councilId: "CRN-3 12345", clientsTermsAt: NOW } })).id;
const person = async (data: Partial<ClientData> = {}) => {
  const r = await saveClient(storeId, { name: "Bia Modelo", phone: "18990000000", data: clientDataSchema.parse({ sex: "F", birth: "1990-05-10", about: SECRET, ...data }) });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const measure = async (clientId: string, day: string, weightG: number, conduct = "") => {
  const r = await saveRecord(storeId, clientId, { kind: "NUTRI", day, data: { weightG, heightMm: 1650, waistMm: 780, conduct } });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const plan = (clientId: string) =>
  saveRecord(storeId, clientId, { kind: "PLAN", day: "2026-12-30", data: { meals: [{ time: "08:00", name: "Café da manhã", text: "Pão e ovo", swap: "Tapioca" }], notes: "Beber água" } });
const make = async (clientId: string, input = { note: "Beba água", withPlan: false }, now = NOW) => {
  const r = await createReport(storeId, clientId, input, now);
  if (!r.ok) throw new Error(r.error);
  return r;
};
const BIRTH = { day: 10, month: 5 };

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  ownerId = (await db.user.create({ data: { name: TAG, email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  const categoryId = (await db.category.create({ data: { slug: TAG, name: TAG, icon: "x" } })).id;
  storeId = await newStore(TAG, categoryId);
  otherId = await newStore(`${TAG}-2`, categoryId);
});
afterAll(async () => {
  const reports = await db.clientReport.findMany({ where: { storeId }, select: { id: true } });
  const keys = [...reports.map((r) => `report:${r.id}`), ...ips.flatMap((i) => [i, ...Array.from({ length: 10 }, (_, n) => `${i}-${n + 1}`)]).map((i) => `report-ip:${i}`), `report-make:${storeId}`, `report-make:${otherId}`];
  await db.rateLimit.deleteMany({ where: { key: { in: keys.map(rateLimitStoreKey) } } });
  await db.store.deleteMany({ where: { id: { in: [storeId, otherId] } } });
  await db.category.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { id: ownerId } });
  vi.unstubAllEnvs();
});

describe("dados da folha", () => {
  it("traz as três últimas, conta só as que valem e nada da parte interna da ficha", async () => {
    const id = await person();
    for (const [day, g] of [["2026-08-01", 74000], ["2026-09-01", 73000], ["2026-10-01", 72000], ["2026-12-15", 70000]] as const) await measure(id, day, g, `conduta de ${day}`);
    await voidRecord(storeId, id, await measure(id, "2026-12-20", 99000), true);
    const r = await reportData(storeId, id, NOW);
    if (!r.ok) throw new Error(r.error);
    expect(r.sheet.number).toBe(4);
    expect(r.sheet.history.map((h) => [h.day, h.weightKg])).toEqual([["2026-09-01", 73], ["2026-10-01", 72], ["2026-12-15", 70]]);
    expect(r.sheet.weights.map((w) => w.kg)).toEqual([74, 73, 72, 70]);
    expect(r.sheet.history.at(-1)?.readings[0]?.source).toContain("Ministério da Saúde");
    expect(r.sheet.pro).toEqual({ name: "Lia Exemplo", council: "CRN-3 12345" });
    // a conduta vem à parte, para ela revisar: a folha nasce sem recado
    expect(r.conduct).toBe("conduta de 2026-12-15");
    expect(r.sheet.note).toBe("");
    expect(JSON.stringify(r)).not.toMatch(/secret|1990-05-10/);
  });

  it("perto do corte, o arquivo baixado traz o IMC igual ao do relatório", async () => {
    const id = await person();
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-15", data: { weightG: 63_900, heightMm: 1600 } });
    let file = "";
    for await (const part of clientsExport({ id: storeId, state: "SP", proName: null, councilId: null }, NOW)) file += part;
    expect(file).toContain("<b>IMC:</b> 24,96");
  });

  it("sem CRN, sem avaliação ou de outra loja não sai", async () => {
    const id = await person();
    expect(await reportData(storeId, id, NOW)).toMatchObject({ ok: false, reason: "empty" });
    await measure(id, "2026-12-15", 70000);
    expect(await reportData(otherId, id, NOW)).toMatchObject({ ok: false, reason: "gone" });
    await db.store.update({ where: { id: storeId }, data: { councilId: null } });
    try {
      expect(await reportData(storeId, id, NOW)).toMatchObject({ ok: false, reason: "council" });
      expect(await createReport(storeId, id, { note: "", withPlan: false }, NOW)).toMatchObject({ ok: false });
    } finally {
      await db.store.update({ where: { id: storeId }, data: { councilId: "CRN-3 12345" } });
    }
    expect(await db.clientReport.count({ where: { clientId: id } })).toBe(0);
  });

  it("o próximo retorno é a consulta marcada; sem ela, o dia anotado, se ainda não passou", async () => {
    const id = await person();
    await measure(id, "2026-12-15", 70000);
    const next = async () => {
      const r = await reportData(storeId, id, NOW);
      return r.ok && r.sheet.next;
    };
    expect(await next()).toBeNull();
    await db.storeClient.update({ where: { id }, data: { returnOn: "2026-12-01" } });
    expect(await next()).toBeNull();
    await db.storeClient.update({ where: { id }, data: { returnOn: "2027-01-20" } });
    expect(await next()).toEqual({ day: "2027-01-20", time: null });
    await db.storeVisit.create({ data: { storeId, clientId: id, slot: "2027-01-22|14:00", minutes: 40 } });
    expect(await next()).toEqual({ day: "2027-01-22", time: "14:00" });
  });
});

describe("link", () => {
  it("congela e cifra: corrigir a ficha depois não muda o que foi enviado", async () => {
    const id = await person();
    await measure(id, "2026-12-15", 70000, "conduta que ela não revisou");
    await plan(id);
    const r = await make(id, { note: "Beba água", withPlan: true });
    expect(r.token).toMatch(/^[\w-]{43}$/);
    expect(r.expiresAt).toEqual(new Date(NOW.getTime() + 7 * DAY));
    const row = await db.clientReport.findUniqueOrThrow({ where: { id: r.id } });
    expect(row.tokenHash).not.toContain(r.token);
    expect(JSON.stringify(row)).not.toMatch(/Bia Modelo|Lia Exemplo|água/);
    const c = (await getClient(storeId, id))!;
    await saveClient(storeId, { name: "Outro Nome", phone: "", data: c.data }, id);
    const open = await openReport(r.id, r.token, BIRTH, ip, NOW);
    if (open.state !== "ok") throw new Error(open.state);
    expect(open.sheet).toMatchObject({ patient: { name: "Bia Modelo" }, note: "Beba água", plan: { notes: "Beber água", meals: [{ name: "Café da manhã" }] } });
    expect(JSON.stringify(open)).not.toMatch(/secret|não revisou|1990|05-10|history":\[\{"at/);
  });

  it("o plano só vai se ela marcar", async () => {
    const id = await person();
    await measure(id, "2026-12-15", 70000);
    await plan(id);
    const r = await make(id);
    const open = await openReport(r.id, r.token, BIRTH, ip, NOW);
    expect(open.state === "ok" && open.sheet.plan).toBeNull();
  });

  it("id errado, código errado, vencido e cancelado respondem igual", async () => {
    const id = await person();
    await measure(id, "2026-12-15", 70000);
    const r = await make(id);
    const wrong = `${r.token.slice(0, -2)}${r.token.endsWith("AA") ? "BB" : "AA"}`;
    const late = new Date(NOW.getTime() + 7 * DAY + 1);
    const tries: [string, string, Date][] = [["nao-existe", r.token, NOW], [r.id, wrong, NOW], [r.id, "", NOW], [r.id, "x".repeat(5000), NOW], [r.id, r.token, late]];
    for (const [i, t, at] of tries) {
      expect(await peekReport(i, t, at)).toBeNull();
      expect(await openReport(i, t, BIRTH, ip, at)).toEqual({ state: "gone" });
    }
    expect(await peekReport(r.id, r.token, NOW)).toEqual({ asksBirth: true });
    expect(await cancelReport(otherId, id, r.id)).toBe(false);
    expect(await peekReport(r.id, r.token, NOW)).not.toBeNull();
    expect(await cancelReport(storeId, id, r.id)).toBe(true);
    expect(await peekReport(r.id, r.token, NOW)).toBeNull();
    expect(await openReport(r.id, r.token, BIRTH, ip, NOW)).toEqual({ state: "gone" });
  });

  it("gerar de novo derruba o anterior, mesmo com dois toques juntos", async () => {
    const id = await person();
    await measure(id, "2026-12-15", 70000);
    const first = await make(id);
    await Promise.all([make(id), make(id)]);
    expect(await peekReport(first.id, first.token, NOW)).toBeNull();
    expect(await db.clientReport.count({ where: { clientId: id, tokenHash: { not: null } } })).toBe(1);
  });

  it("avaliação anulada enquanto o relatório é gerado não entra na folha", async () => {
    const id = await person();
    await measure(id, "2026-12-15", 70000);
    const wrong = await measure(id, "2026-12-20", 99000);
    let locked = () => {};
    let go = () => {};
    const isLocked = new Promise<void>((r) => (locked = r));
    const mayGo = new Promise<void>((r) => (go = r));
    const voiding = db.$transaction(async (tx) => {
      await lockClient(tx, storeId, id);
      const r = await tx.clientRecord.findUniqueOrThrow({ where: { id: wrong } });
      const data = openJson("record", storeId, wrong, r.data, assessmentSchema)!;
      await tx.clientRecord.update({ where: { id: wrong }, data: { data: sealJson("record", storeId, wrong, { ...data, voidedAt: NOW.toISOString() }) } });
      locked();
      await mayGo;
    });
    await isLocked;
    const making = make(id);
    await new Promise((r) => setTimeout(r, 300));
    go();
    await voiding;
    const r = await making;
    const open = await openReport(r.id, r.token, BIRTH, ip, NOW);
    if (open.state !== "ok") throw new Error(open.state);
    expect(open.sheet.weights.map((w) => w.kg)).toEqual([70]);
  });

  it("loja suspensa ou recusada não gera link, e ela continua vendo; loja removida: o link enviado para na hora", async () => {
    const id = await person();
    await measure(id, "2026-12-15", 70000);
    const r = await make(id);
    const set = (d: object) => db.store.update({ where: { id: storeId }, data: d });
    try {
      for (const status of ["SUSPENDED", "REJECTED"]) {
        await set({ status });
        expect(await createReport(storeId, id, { note: "", withPlan: false }, NOW), status).toEqual({ ok: false, error: "Com a loja suspensa ou recusada, não dá para enviar links." });
        expect(await reportData(storeId, id, NOW)).toMatchObject({ ok: true });
        expect(await peekReport(r.id, r.token, NOW)).not.toBeNull();
      }
      await set({ status: "DELETED", deletedAt: NOW });
      expect(await peekReport(r.id, r.token, NOW)).toBeNull();
      expect(await openReport(r.id, r.token, BIRTH, ip, NOW)).toEqual({ state: "gone" });
    } finally {
      await set({ status: "PENDING", deletedAt: null });
    }
  });

  it("marca a primeira vez que abriu, e só depois de conferir", async () => {
    const id = await person();
    await measure(id, "2026-12-15", 70000);
    const r = await make(id);
    await peekReport(r.id, r.token, NOW);
    expect(await openReport(r.id, r.token, null, ip, NOW)).toEqual({ state: "wrong" });
    expect(await openReport(r.id, r.token, { day: 5, month: 10 }, ip, NOW)).toEqual({ state: "wrong" });
    expect(await latestReport(storeId, id, NOW)).toMatchObject({ id: r.id, live: true, openedAt: null });
    await openReport(r.id, r.token, BIRTH, ip, NOW);
    await openReport(r.id, r.token, BIRTH, ip, new Date(NOW.getTime() + DAY));
    expect((await latestReport(storeId, id, NOW))?.openedAt).toEqual(NOW);
    expect(await latestReport(otherId, id, NOW)).toBeNull();
  });

  it("dez datas erradas travam o link, até com a data certa; acertar no meio não devolve as erradas", async () => {
    const id = await person();
    await measure(id, "2026-12-15", 70000);
    const r = await make(id);
    const wrong = (n: number) => openReport(r.id, r.token, { day: n, month: 1 }, `${ip}-${n}`, NOW);
    for (let i = 1; i <= 9; i++) expect((await wrong(i)).state).toBe("wrong");
    expect((await openReport(r.id, r.token, BIRTH, ip, NOW)).state).toBe("ok");
    expect((await openReport(r.id, r.token, BIRTH, ip, NOW)).state).toBe("ok");
    expect((await wrong(10)).state).toBe("wrong");
    expect((await openReport(r.id, r.token, BIRTH, ip, NOW)).state).toBe("wait");
  });

  it("um aparelho só não fica tentando", async () => {
    const states = [];
    for (let i = 0; i < 31; i++) states.push((await openReport("nao-existe", "x".repeat(43), BIRTH, ip, NOW)).state);
    expect(states.slice(0, 30)).toEqual(Array(30).fill("gone"));
    expect(states[30]).toBe("wait");
  });

  it("ficha sem nascimento abre sem perguntar", async () => {
    const id = await person({ birth: null });
    await measure(id, "2026-12-15", 70000);
    const r = await make(id);
    expect(await peekReport(r.id, r.token, NOW)).toEqual({ asksBirth: false });
    expect((await openReport(r.id, r.token, null, ip, NOW)).state).toBe("ok");
  });

  it("sem o segredo do cofre, a página do paciente só diz que o link não vale", async () => {
    vi.stubEnv("COURIER_SECRET", "");
    try {
      expect(await peekReport("x", "y".repeat(43), NOW)).toBeNull();
      expect(await openReport("x", "y".repeat(43), BIRTH, ip, NOW)).toEqual({ state: "gone" });
    } finally {
      vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
    }
  });
});

describe("telas", () => {
  const page = async (id: string, t?: string) => renderToStaticMarkup(await PatientReportPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(t === undefined ? {} : { t }) }));

  it("a loja vem da sessão, e o WhatsApp leva só o primeiro nome e o link", async () => {
    const id = await person();
    await measure(id, "2026-12-15", 70000, "conduta interna");
    gate.storeId = otherId;
    expect(await makeReport(id, { note: "", withPlan: false })).toMatchObject({ ok: false });
    gate.storeId = storeId;
    const r = await makeReport(id, { note: "Beba água", withPlan: false });
    if (!r.ok) throw new Error(r.message);
    const link = new URL(r.url);
    expect(link.pathname).toMatch(/^\/relatorio\/[\w-]+$/);
    const wa = new URL(r.whatsapp);
    expect(wa.pathname).toBe("/5518990000000");
    expect(wa.searchParams.get("text")).toBe(`Olá, Bia! Seu relatório está pronto: ${r.url}`);
    const reportId = link.pathname.split("/")[2];
    expect((await stopReport(id, reportId)).ok).toBe(true);
    expect((await stopReport(id, reportId)).ok).toBe(false);
  });

  it("criança sem número próprio: o WhatsApp abre no do responsável", async () => {
    gate.storeId = storeId;
    const saved = await saveClient(storeId, { name: "Téo Modelo", phone: "", data: clientDataSchema.parse({ birth: "2016-03-02", guardian: { name: "Rui Modelo", phone: "18991112222" } }) });
    if (!saved.ok) throw new Error(saved.error);
    await measure(saved.id, "2026-12-15", 30000);
    const r = await makeReport(saved.id, { note: "", withPlan: false });
    if (!r.ok) throw new Error(r.message);
    const wa = new URL(r.whatsapp);
    expect(wa.pathname).toBe("/5518991112222");
    expect(wa.searchParams.get("text")).toBe(`Olá, Rui! Seu relatório está pronto: ${r.url}`);
  });

  it("com link ativo, dá para cancelar mesmo quando o relatório não pode ser gerado", async () => {
    gate.storeId = storeId;
    const panel = async (id: string) => renderToStaticMarkup(await ClientReportPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }));
    const id = await person();
    await measure(id, "2026-12-15", 70000);
    expect(await panel(id)).not.toContain("Cancelar link");
    const r = await make(id, undefined, new Date());
    expect(await panel(id)).toContain("Cancelar link");
    await db.clientRecord.updateMany({ where: { clientId: id }, data: { data: "lixo" } });
    const broken = await panel(id);
    expect(broken).not.toContain("Gerar link");
    expect(broken).toContain("Cancelar link");
    await stopReport(id, r.id);
    expect(await panel(id)).not.toContain("Cancelar link");
  });

  it("a página do link não traz nenhum dado antes de conferir, e é a mesma para todo link que não vale", async () => {
    const id = await person();
    await measure(id, "2026-12-15", 70000);
    const r = await make(id, undefined, new Date());
    const ok = await page(r.id, r.token);
    expect(ok).toContain("Seu relatório");
    expect(ok).toContain("Mês");
    expect(ok).not.toMatch(/Bia|Lia|Espaço|70,0|05-10/);
    const dead = await page(r.id);
    expect(dead).toContain("Este link não vale mais");
    await cancelReport(storeId, id, r.id);
    for (const other of [await page("nao-existe", r.token), await page(r.id, "x".repeat(43)), await page(r.id, r.token)]) expect(other).toBe(dead);
  });
});
