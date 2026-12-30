/** Fichas de pacientes: só a loja dona enxerga, o conteúdo vai cifrado, correção guarda a versão anterior e nada some sozinho. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getClient, listClients, listRecords, removeEmptyClient, saveClient, saveRecord, setArchived, setReturnOn, voidRecord } from "@/lib/clients/server";
import { sealJson } from "@/lib/clients/secret";
import { assessmentCore, clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";

const TAG = `pacientes-${randomUUID().slice(0, 8)}`;
let ownerId = "";
let storeId = "";
let otherId = "";

const newStore = async (slug: string, categoryId: string) =>
  (await db.store.create({ data: { slug, name: slug, description: "", address: "", ownerId, categoryId } })).id;
const add = async (name = "Paciente de Teste", store = storeId) => {
  const r = await saveClient(store, { name, phone: "(18) 99000-0000", data: clientDataSchema.parse({ goal: "ganhar massa", sex: "F", birth: "1990-05-10" }) });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const measure = (weightG: number) => ({ weightG, heightMm: 1650, conduct: "beber mais água" });

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  ownerId = (await db.user.create({ data: { name: TAG, email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  const categoryId = (await db.category.create({ data: { slug: TAG, name: TAG, icon: "x" } })).id;
  storeId = await newStore(TAG, categoryId);
  otherId = await newStore(`${TAG}-2`, categoryId);
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: [storeId, otherId] } } });
  await db.category.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { id: ownerId } });
  vi.unstubAllEnvs();
});

describe("ficha", () => {
  it("guarda cifrado e abre igual; no banco só nome e telefone são legíveis", async () => {
    const id = await add();
    const raw = await db.storeClient.findUniqueOrThrow({ where: { id } });
    expect(raw.phone).toBe("18990000000");
    expect(JSON.stringify(raw)).not.toMatch(/massa|1990/);
    const c = await getClient(storeId, id);
    expect(c?.data.goal).toBe("ganhar massa");
    expect(c?.broken).toBe(false);
  });

  it("outra loja não lê, não muda, não arquiva, não apaga nem lança avaliação", async () => {
    const id = await add();
    expect(await getClient(otherId, id)).toBeNull();
    expect((await saveClient(otherId, { name: "X", phone: "", data: clientDataSchema.parse({}) }, id)).ok).toBe(false);
    expect(await setArchived(otherId, id, true)).toBe(false);
    expect(await setReturnOn(otherId, id, "2027-01-10")).toBe(false);
    expect(await removeEmptyClient(otherId, id)).toBe(false);
    expect((await saveRecord(otherId, id, { kind: "NUTRI", day: "2026-12-30", data: measure(70_000) })).ok).toBe(false);
    expect((await listClients(otherId)).length).toBe(0);
  });

  it("bloco copiado para a ficha de outra pessoa não abre, e a ficha ilegível não é gravada por cima", async () => {
    const [a, b] = [await add("Ana"), await add("Bia")];
    const { data } = await db.storeClient.findUniqueOrThrow({ where: { id: a } });
    await db.storeClient.update({ where: { id: b }, data: { data } });
    expect((await getClient(storeId, b))?.broken).toBe(true);
    expect((await saveClient(storeId, { name: "Bia", phone: "", data: clientDataSchema.parse({}) }, b)).ok).toBe(false);
    expect((await db.storeClient.findUniqueOrThrow({ where: { id: b } })).data).toBe(data);
  });

  it("busca sem acento e por parte do telefone; arquivada sai da lista; retorno filtra pela data", async () => {
    const id = await add("Conceição Árvore");
    expect((await listClients(storeId, { q: "conceicao" })).map((c) => c.id)).toEqual([id]);
    expect((await listClients(storeId, { q: "9900" })).some((c) => c.id === id)).toBe(true);
    await setReturnOn(storeId, id, "2027-01-10");
    expect((await listClients(storeId, { back: "2027-01-10" })).map((c) => c.id)).toEqual([id]);
    expect(await listClients(storeId, { back: "2027-01-09" })).toEqual([]);
    await setArchived(storeId, id, true);
    expect(await listClients(storeId, { q: "conceicao" })).toEqual([]);
    expect((await listClients(storeId, { q: "conceicao", archived: true })).length).toBe(1);
  });
});

describe("avaliação", () => {
  it("lança, marca o retorno e a última consulta; data antiga não volta a última consulta", async () => {
    const id = await add();
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-20", data: measure(72_000), returnOn: "2027-01-20" });
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-11-20", data: measure(74_000) });
    const c = await getClient(storeId, id);
    expect([c?.lastSeenOn, c?.returnOn]).toEqual(["2026-12-20", "2027-01-20"]);
    const { records, broken } = await listRecords(storeId, id, "NUTRI");
    expect(records.map((r) => r.data.weightG)).toEqual([72_000, 74_000]);
    expect(broken).toBe(0);
  });

  it("corrigir guarda a versão anterior", async () => {
    const id = await add();
    const r = await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-20", data: measure(27_000) });
    if (!r.ok) throw new Error(r.error);
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-20", data: measure(72_000) }, r.id);
    const [rec] = (await listRecords(storeId, id, "NUTRI")).records;
    expect(rec.data.weightG).toBe(72_000);
    expect(rec.data.history.map((h) => h.was.weightG)).toEqual([27_000]);
  });

  it("chegou a 50 correções: não guarda outra, não apaga as de antes e diz o que fazer", async () => {
    const id = await add();
    const r = await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-20", data: measure(70_000) });
    if (!r.ok) throw new Error(r.error);
    const [rec] = (await listRecords(storeId, id, "NUTRI")).records;
    const history = Array.from({ length: 49 }, () => ({ at: "2026-12-20T12:00:00.000Z", day: "2026-12-20", was: assessmentCore.parse(rec.data) }));
    await db.clientRecord.update({ where: { id: r.id }, data: { data: sealJson("record", storeId, r.id, { ...rec.data, history }) } });
    const fix = (g: number) => saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-20", data: measure(g) }, r.id);
    expect(await fix(71_000)).toMatchObject({ ok: true });
    expect(await fix(72_000)).toEqual({ ok: false, error: "Este registro chegou a 50 correções, que é o limite. Anule e lance de novo." });
    const [now] = (await listRecords(storeId, id, "NUTRI")).records;
    expect([now.data.weightG, now.data.history.length]).toEqual([71_000, 50]);
    expect(await voidRecord(storeId, id, r.id, true)).toMatchObject({ ok: true });
  });

  it("anulada sai das contas, continua guardada e devolve a última consulta certa", async () => {
    const id = await add();
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-11-01", data: measure(70_000) });
    const r = await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-20", data: measure(99_000) });
    if (!r.ok) throw new Error(r.error);
    await voidRecord(storeId, id, r.id, true);
    expect((await listRecords(storeId, id, "NUTRI")).records.length).toBe(1);
    expect((await listRecords(storeId, id, "NUTRI", { voided: true })).records.length).toBe(2);
    expect((await getClient(storeId, id))?.lastSeenOn).toBe("2026-11-01");
  });

  it("número impossível não entra, e ficha com avaliação não é apagada", async () => {
    const id = await add();
    expect((await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-20", data: measure(7) })).ok).toBe(false);
    expect((await saveRecord(storeId, id, { kind: "PLAN", day: "2026-12-20", data: { meals: [{ time: "07:00", name: "Café da manhã", text: "1 ovo" }] } })).ok).toBe(true);
    expect(await removeEmptyClient(storeId, id)).toBe(false);
    expect(await removeEmptyClient(storeId, await add())).toBe(true);
  });

  it("corrigir o dia para trás acerta a última consulta e guarda o dia antigo; corrigir uma anulada não a traz de volta", async () => {
    const id = await add();
    const r = await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-20", data: measure(70_000) });
    if (!r.ok) throw new Error(r.error);
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-02", data: measure(70_000) }, r.id);
    expect((await getClient(storeId, id))?.lastSeenOn).toBe("2026-12-02");
    expect((await listRecords(storeId, id, "NUTRI")).records[0].data.history[0].day).toBe("2026-12-20");
    await voidRecord(storeId, id, r.id, true);
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-25", data: measure(71_000) }, r.id);
    expect((await getClient(storeId, id))?.lastSeenOn).toBeNull();
  });

  it("só a consulta mais nova mexe no retorno; anular devolve o de antes e derruba o link enviado", async () => {
    const id = await add();
    const back = async () => (await getClient(storeId, id))?.returnOn;
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-10", data: measure(70_000), returnOn: "2027-02-01" });
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-10-10", data: measure(72_000), returnOn: "2026-11-10" });
    expect(await back()).toBe("2027-02-01");
    const r = await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-20", data: measure(69_000), returnOn: "2027-03-01" });
    if (!r.ok) throw new Error(r.error);
    await db.clientReport.create({ data: { id: `${TAG}-rel`, storeId, clientId: id, data: "x", tokenHash: `${TAG}-hash` } });
    await voidRecord(storeId, id, r.id, true);
    expect(await back()).toBe("2027-02-01");
    expect((await db.clientReport.findUniqueOrThrow({ where: { id: `${TAG}-rel` } })).tokenHash).toBeNull();
    await voidRecord(storeId, id, r.id, false);
    expect(await back()).toBe("2027-03-01");
  });

  it("gestante e sexo são os do dia: mudar a ficha depois não muda a avaliação", async () => {
    const id = await add();
    const sheet = (over: object) => saveClient(storeId, { name: "Ana", phone: "", data: clientDataSchema.parse({ sex: "F", birth: "1990-05-10", ...over }) }, id);
    await sheet({ pregnant: true });
    const folds = { a: 200, b: 200, c: 200 };
    const r = await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-20", data: { ...measure(70_000), fat: { method: "JP3", folds } } });
    if (!r.ok) throw new Error(r.error);
    await sheet({ pregnant: false, sex: "M" });
    const read = async () => (await listRecords(storeId, id, "NUTRI")).records[0].data;
    expect([(await read()).pregnant, (await read()).fat]).toEqual([true, { method: "JP3", folds, sex: "F" }]);
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-20", data: { ...measure(71_000), fat: { method: "JP3", folds } } }, r.id);
    expect([(await read()).pregnant, (await read()).fat]).toEqual([true, { method: "JP3", folds, sex: "F" }]);
  });

  it("quem já tem consulta marcada não aparece para chamar de volta", async () => {
    const id = await add("Retorno Marcado");
    await setReturnOn(storeId, id, "2026-12-01");
    const has = async () => (await listClients(storeId, { back: "2026-12-30" })).some((c) => c.id === id);
    expect(await has()).toBe(true);
    await db.storeVisit.create({ data: { storeId, clientId: id, slot: "2026-12-30|10:00", minutes: 30 } });
    expect(await has()).toBe(false);
  });
});
