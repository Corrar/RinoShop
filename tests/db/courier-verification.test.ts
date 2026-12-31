/** O que a tela da verificação lê, e o reenvio sozinho depois de uma correção só de arquivos. Leitura sempre inventada. */
import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type { CourierFileKind, Prisma } from "@prisma/client";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Reading } from "@/lib/courier/auto-check/decide";
import { MAX_FIXES } from "@/lib/courier/check-view";
import { cpfHash, seal } from "@/lib/courier/secret";
import { db } from "@/lib/db";
import { COURIER_TERMS_VERSION } from "@/lib/legal";
import { rateLimitStoreKey } from "@/lib/rate-limit";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => me }));
const sent: { kind: string }[] = [];
vi.mock("@/lib/courier/notify", () => ({ announce: (e: { kind: string }) => void sent.push(e) }));

const { checkCourier } = await import("@/lib/courier/auto-check/run");
const { askPerson, decideProfile, reopenProfile } = await import("@/lib/courier/check");
const { sealFile } = await import("@/lib/courier/files");
const { savePart, SEALED, signupView, submitProfile } = await import("@/lib/courier/profile");
const { courierProfileView } = await import("@/lib/courier/queries-courier");
const { POST } = await import("@/app/api/motoboy/arquivo/route");
const { GET } = await import("@/app/api/motoboy/verificacao/route");

const w = courierWorld(`moto-verif-${randomUUID().slice(0, 8)}`);
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const now = () => new Date();
let image: Buffer;
let admin: TestUser;
let seq = 0;

/** CPF que existe só na conta dos dígitos */
function newCpf(): string {
  const base = String(100_000_000 + ((Date.now() + seq++ * 7919) % 800_000_000));
  const digit = (s: string) => String((([...s].reduce((a, c, i) => a + Number(c) * (s.length + 1 - i), 0) * 10) % 11) % 10);
  const one = base + digit(base);
  return one + digit(one);
}
type Cnh = Partial<Reading["cnh"]>;
const reading = (cpf: string, kinds: CourierFileKind[], more: Partial<Omit<Reading, "cnh">> & { cnh?: Cnh } = {}): Reading => ({
  files: kinds.map((k) => ({ file: k === "PHOTO_NEW" ? "PHOTO" : k, right: true, clear: true, flaw: "none", signs: [] })), orders: false,
  selfie: { paper: true, code: "4821", people: "ONE" }, photo: "ONE", course: { name: "" }, bike: { plate: "", rental: "UNSEEN", inspection: "UNSEEN" }, ...more,
  cnh: { name: "PESSOA EXEMPLO FICTICIA", cpf, birth: "10/03/1995", expires: "20/08/2031", categories: "AB", first: "20/06/2015", catA: "", ear: "YES", earOn: "FRONT", regFront: "", regBack: "", ...more.cnh },
});
const model = (input: Reading) => ({ client: { beta: { messages: { create: async () => ({ stop_reason: "tool_use", model: "modelo-falso", content: [{ type: "tool_use", id: "t", name: "registrar_leitura", input }] }) } } } as unknown as Pick<Anthropic, "beta"> });
const get = (id: string) => db.courierProfile.findUniqueOrThrow({ where: { id } });
const count = (profileId: string, kind: string) => db.courierEvent.count({ where: { profileId, kind } });
const DOCS: CourierFileKind[] = ["CNH", "SELFIE", "PHOTO"];

async function rider(more: Partial<Prisma.CourierProfileUncheckedCreateInput> = {}, files = DOCS) {
  const cpf = newCpf();
  const { user, profile } = await w.rider({
    status: "PENDING", isTest: false, legalName: "Pessoa Exemplo Fictícia", submittedAt: now(), checkedAt: null, items: { cpf: "DECLARED", catA: "DECLARED", ear: "DECLARED" }, cpfHash: cpfHash(cpf), cpfSealed: seal(cpf, SEALED.cpf),
    phoneCode: seal("4821", SEALED.phoneCode), termsVersion: COURIER_TERMS_VERSION, termsAt: new Date(Date.now() - HOUR), ...more,
  });
  await db.user.update({ where: { id: user.id }, data: { emailConfirmedAt: now() } });
  for (const kind of files) await db.courierFile.create({ data: { profileId: profile.id, kind, type: "image/webp", size: image.length, data: new Uint8Array(sealFile(profile.id, kind, image)) } });
  return { user, id: profile.id, cpf, files };
}
type Rider = Awaited<ReturnType<typeof rider>>;
/** o agente lê e pede correção */
async function corrected(more: Parameters<typeof reading>[2], files = DOCS): Promise<Rider> {
  const x = await rider({}, files);
  expect(await checkCourier(x.id, model(reading(x.cpf, files, more)))).toBe("FIX");
  sent.length = 0;
  return x;
}
const upload = async (x: Rider, kind: CourierFileKind, raw: Uint8Array = image) => {
  me = x.user;
  const form = new FormData();
  form.set("kind", kind);
  form.set("file", new File([new Uint8Array(raw)], "arquivo"));
  const res = await POST(new Request("https://vitraa.test/api/motoboy/arquivo", { method: "POST", body: form, headers: { origin: "https://vitraa.test", host: "vitraa.test", "x-forwarded-for": randomUUID() } }));
  return { status: res.status, body: (await res.json()) as { ok: boolean; sent?: boolean } };
};
const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n");
const BAD_SELFIE = { selfie: { paper: true, code: "1111", people: "ONE" } } as const;
const page = async (id: string) => (await courierProfileView(id, now()))!;
const progress = async (user: TestUser | null) => {
  me = user;
  const res = await GET();
  return { status: res.status, cache: res.headers.get("cache-control"), body: await res.json() };
};
const freeDay = () => db.rateLimit.deleteMany({ where: { key: rateLimitStoreKey("courier-check:day") } });

beforeAll(async () => {
  image = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#c8371f" } }).webp().toBuffer();
  admin = await w.user("Dono do Vitraa", "ADMIN");
});
beforeEach(async () => {
  sent.length = 0;
  vi.stubEnv("ANTHROPIC_API_KEY", "falsa");
  vi.spyOn(console, "error").mockImplementation(() => {});
  await w.network("ON");
  await freeDay();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await freeDay();
  await w.clean();
});

describe("o que a tela lê", () => {
  it("enviado, lendo, vai tentar de novo, com uma pessoa, e pronto", async () => {
    const x = await rider();
    const at = (await get(x.id)).submittedAt!.toISOString();
    const put = (kind: string, more = {}) => db.courierEvent.create({ data: { profileId: x.id, kind, data: { sent: at, ...more } } });
    expect(await page(x.id)).toMatchObject({ check: { stage: "SENT", since: at, files: ["CNH", "PHOTO", "SELFIE"] }, asks: [], selfieCode: null });
    await put("AUTO_START");
    expect((await page(x.id)).check?.stage).toBe("READING");
    expect(await progress(x.user)).toEqual({ status: 200, cache: "no-store", body: { stage: "READING", situation: "PENDING", due: false } });
    await put("AUTO_FAIL");
    expect((await page(x.id)).check).toMatchObject({ stage: "AGAIN", since: at });
    await put("AUTO_START");
    await put("AUTO_WAIT");
    expect((await progress(x.user)).body).toMatchObject({ stage: "AGAIN", due: false });
    await put("AUTO_PERSON", { why: "TAMPER" });
    const last = await page(x.id);
    expect(last.check?.stage).toBe("PERSON");
    // o motivo é só do dono do Vitraa
    expect(JSON.stringify([last, (await progress(x.user)).body])).not.toMatch(/TAMPER|suspeit|montage/i);
    await decideProfile(admin.id, { profileId: x.id, action: "FIX", sheet: {} as never, reason: "Mande outra foto da CNH.", badFiles: ["CNH"] }, now());
    expect(await page(x.id)).toMatchObject({ check: null, asks: [{ text: "Mande outra foto da CNH.", files: ["CNH"], field: null }] });
    expect((await progress(x.user)).body).toMatchObject({ stage: null, situation: "FIX", due: false });
  });
  it("a leitura que se perdeu pode recomeçar: due", async () => {
    const x = await rider({ submittedAt: new Date(Date.now() - 6 * MIN) });
    expect((await progress(x.user)).body).toMatchObject({ stage: "SENT", due: true });
  });
  it("sem login: 401; sem cadastro: null; rascunho: nada em conferência", async () => {
    expect((await progress(null)).status).toBe(401);
    expect(await progress(await w.user("Sem cadastro"))).toMatchObject({ status: 200, body: null });
    const x = await rider({ status: "DRAFT", submittedAt: null });
    expect((await progress(x.user)).body).toMatchObject({ stage: null, situation: "DRAFT" });
  });
  it("correção: só o que ainda falta, com o passo do cadastro, e o código da selfie", async () => {
    const x = await corrected({ ...BAD_SELFIE, photo: "MORE", cnh: { birth: "11/03/1995" } });
    const v = await page(x.id);
    expect(v.asks.map((a) => [a.files, a.field])).toEqual([[[], "you"], [["SELFIE"], null], [["PHOTO"], null]]);
    expect([v.check, v.selfieCode]).toEqual([null, "4821"]);
    await upload(x, "SELFIE");
    const after = await page(x.id);
    expect(after.asks.map((a) => a.files)).toEqual([[], ["PHOTO"]]);
    expect(after.selfieCode).toBeNull();
  });
  it("código apagado numa decisão: a tela já mostra um novo, o mesmo do cadastro", async () => {
    const x = await corrected(BAD_SELFIE);
    await db.courierProfile.update({ where: { id: x.id }, data: { phoneCode: null } });
    const { selfieCode } = await page(x.id);
    expect(selfieCode).toMatch(/^\d{4}$/);
    expect((await signupView(x.user.id, now())).profile?.phoneCode).toBe(selfieCode);
  });
  it("quem já está na rede: a mudança em conferência, e o que não passou", async () => {
    const x = await rider({ status: "APPROVED", checkedAt: new Date(Date.now() - DAY), items: { cpf: "CHECKED", cnh: "CHECKED", face: "CHECKED", phone: "CHECKED", catA: "CHECKED", ear: "CHECKED" } }, ["PHOTO", "PHOTO_NEW"]);
    expect((await page(x.id)).check).toMatchObject({ stage: "SENT", files: ["PHOTO"] });
    expect(await checkCourier(x.id, model(reading(x.cpf, ["PHOTO_NEW"], { photo: "MORE" })))).toBe("FIX");
    // a foto antiga continua no ar e não responde ao pedido
    expect(await page(x.id)).toMatchObject({ check: null, asks: [{ files: ["PHOTO"], field: null }], situation: { canAccept: true } });
  });
});

describe("reenvio sozinho", () => {
  it("o último arquivo pedido reenvia, com o consentimento que já existia", async () => {
    const x = await corrected({ ...BAD_SELFIE, photo: "MORE" });
    const before = await get(x.id);
    expect((await upload(x, "SELFIE")).body).toMatchObject({ ok: true, sent: false });
    expect([(await get(x.id)).status, sent.length]).toEqual(["FIX", 0]);
    expect((await upload(x, "PHOTO")).body).toMatchObject({ ok: true, sent: true });
    const p = await get(x.id);
    expect(p).toMatchObject({ status: "PENDING", statusReason: "", submittedAt: expect.any(Date), termsVersion: COURIER_TERMS_VERSION, termsAt: before.termsAt });
    expect(sent).toEqual([{ kind: "PROFILE_SENT", profileId: x.id }]);
    expect(await db.courierEvent.findFirst({ where: { profileId: x.id, kind: "SENT" } })).toMatchObject({ actorId: x.user.id, data: { auto: true } });
    expect((await page(x.id)).check?.stage).toBe("SENT");
    // já está em conferência
    expect((await upload(x, "PHOTO")).status).toBe(409);
    expect(await checkCourier(x.id, model(reading(x.cpf, DOCS)))).toBe("APPROVED");
  });
  it("dois arquivos juntos: um envio só, e o código continua o mesmo", async () => {
    for (let i = 0; i < 3; i++) {
      const x = await corrected({ ...BAD_SELFIE, photo: "MORE" });
      const r = await Promise.all([upload(x, "SELFIE"), upload(x, "PHOTO")]);
      expect(r.map((y) => y.status)).toEqual([200, 200]);
      expect(r.some((y) => y.body.sent)).toBe(true);
      expect([await count(x.id, "SENT"), sent.length, (await get(x.id)).status]).toEqual([1, 1, "PENDING"]);
    }
  });
  it("a cota do dia conta só o que foi enviado, e as 5 correções cabem nela", async () => {
    const quota = async (x: Rider) => (await db.rateLimit.findUnique({ where: { key: rateLimitStoreKey(`courier-submit:${x.user.id}`) } }))?.count ?? 0;
    const x = await corrected({ ...BAD_SELFIE, photo: "MORE" });
    await Promise.all([upload(x, "SELFIE"), upload(x, "PHOTO")]);
    expect(await quota(x)).toBe(1);
    const boxes = { truth: "on", documents: "on", terms: "on", liability: "on" };
    const y = await corrected(BAD_SELFIE);
    await db.courierFile.create({ data: { profileId: y.id, kind: "SELFIE", type: "image/webp", size: image.length, data: new Uint8Array(sealFile(y.id, "SELFIE", image)) } });
    // toques juntos no botão: um envio, uma vez na conta
    expect((await Promise.all([1, 2, 3].map((i) => submitProfile(y.user.id, boxes, `${randomUUID()}-${i}`, now())))).map((r) => r.ok)).toEqual([true, true, true]);
    expect([await quota(y), await count(y.id, "SENT")]).toEqual([1, 1]);
    // o primeiro envio e as 5 correções, no mesmo dia e no mesmo aparelho
    const z = await rider({ status: "DRAFT", submittedAt: null });
    const ip = randomUUID();
    for (let i = 0; i <= MAX_FIXES; i++) {
      expect(await submitProfile(z.user.id, boxes, ip, now()), String(i)).toMatchObject({ ok: true });
      expect(await checkCourier(z.id, model(reading(z.cpf, DOCS, BAD_SELFIE)))).toBe(i < MAX_FIXES ? "FIX" : "PERSON");
      if (i < MAX_FIXES) await db.courierFile.create({ data: { profileId: z.id, kind: "SELFIE", type: "image/webp", size: image.length, data: new Uint8Array(sealFile(z.id, "SELFIE", image)) } });
    }
  });
  it("CPF bloqueado gasta a cota: não dá para testar um atrás do outro", async () => {
    const x = await corrected(BAD_SELFIE);
    const hash = (await get(x.id)).cpfHash!;
    await db.courierBan.create({ data: { cpfHash: hash, reason: "teste", until: new Date(Date.now() + DAY) } });
    await upload(x, "SELFIE");
    await db.courierBan.delete({ where: { cpfHash: hash } });
    expect((await db.rateLimit.findUnique({ where: { key: rateLimitStoreKey(`courier-submit:${x.user.id}`) } }))?.count).toBe(1);
  });
  it("frente e verso pedidos: a frente sozinha espera o verso; em PDF, já traz os dois", async () => {
    const x = await corrected({ cnh: { expires: "01/01/2020" } }, [...DOCS, "CNH_BACK"]);
    expect((await upload(x, "CNH")).body.sent).toBe(false);
    expect((await upload(x, "CNH_BACK")).body.sent).toBe(true);
    const y = await corrected({ cnh: { expires: "01/01/2020" } }, [...DOCS, "CNH_BACK"]);
    expect((await upload(y, "CNH", PDF)).body.sent).toBe(true);
  });

  /** manda o arquivo pedido e confere que nada foi enviado: fica para o botão */
  const stays = async (x: Rider, kind: CourierFileKind = "SELFIE") => {
    const r = await upload(x, kind);
    expect([r.status, r.body.sent]).toEqual([200, false]);
    expect([(await get(x.id)).status, (await get(x.id)).submittedAt, await count(x.id, "SENT"), sent.filter((e) => e.kind === "PROFILE_SENT").length]).toEqual(["FIX", null, 0, 0]);
  };
  it("pedido que depende de dado digitado", async () => {
    await stays(await corrected({ ...BAD_SELFIE, cnh: { birth: "11/03/1995" } }));
    const files: CourierFileKind[] = [...DOCS, "BIKE_DOC"];
    await stays(await corrected({ bike: { plate: "XYZ9A88", rental: "UNSEEN", inspection: "UNSEEN" } }, files), "BIKE_DOC");
  });
  it("mudou algum dado digitado depois da resposta: a declaração antiga não cobre o dado novo", async () => {
    const x = await corrected(BAD_SELFIE);
    const p = await get(x.id);
    const one = { birth: "1995-03-10", expires: p.cnhExpires!.toISOString().slice(0, 10), citySlug: "rinopolis", catA: "yes", twoYears: "yes", ear: "yes" };
    expect(await savePart(x.user.id, 1, one, now())).toMatchObject({ ok: true });
    // o mesmo de antes não conta como mudança
    expect(await count(x.id, "TYPED")).toBe(0);
    expect(await savePart(x.user.id, 1, { ...one, birth: "1995-03-11" }, now())).toMatchObject({ ok: true });
    expect(await count(x.id, "TYPED")).toBe(1);
    await stays(x);
    // a tela da moto também é guardada ao passar por ela: igual ao que está, não conta
    const two = { publicName: "Pessoa", phone: "18900000002", hasBike: "yes", bikeBrand: "Honda", bikeModel: "CG 160", bikeColor: "preta", bikeYear: "2020", plate: "ABC1D23", hasBag: "on", course: "NO", redPlate: "UNKNOWN", inspection: "UNKNOWN", dailyFrom: "", deliveryFrom: "6,00" };
    const saves = [];
    for (let i = 0; i < 2; i++) saves.push([(await savePart(x.user.id, 2, two, now())).ok, await count(x.id, "TYPED")]);
    expect(saves).toEqual([[true, 2], [true, 2]]);
  });
  it("consentimento de outra versão, ou nenhum", async () => {
    for (const data of [{ termsVersion: "antiga" }, { termsVersion: null, termsAt: null }]) {
      const x = await corrected(BAD_SELFIE);
      await db.courierProfile.update({ where: { id: x.id }, data });
      await stays(x);
    }
  });
  it("e-mail sem confirmar, documento antigo e limite de envios do dia", async () => {
    const a = await corrected(BAD_SELFIE);
    await db.user.update({ where: { id: a.user.id }, data: { emailConfirmedAt: null } });
    await stays(a);
    const b = await corrected(BAD_SELFIE);
    await db.courierFile.updateMany({ where: { profileId: b.id, kind: "CNH" }, data: { createdAt: new Date(Date.now() - 25 * HOUR) } });
    await stays(b);
    const c = await corrected(BAD_SELFIE);
    await db.rateLimit.create({ data: { key: rateLimitStoreKey(`courier-submit:${c.user.id}`), count: 6, resetAt: new Date(Date.now() + DAY) } });
    await stays(c);
  });
  it("CPF bloqueado ou de outro cadastro: não envia, e só o dono do Vitraa fica sabendo", async () => {
    const x = await corrected(BAD_SELFIE);
    const hash = (await get(x.id)).cpfHash!;
    await db.courierBan.create({ data: { cpfHash: hash, reason: "teste", until: new Date(Date.now() + DAY) } });
    await stays(x);
    await db.courierBan.delete({ where: { cpfHash: hash } });
    expect([await count(x.id, "CPF_CLASH"), sent]).toEqual([1, [{ kind: "CPF_CLASH", profileId: x.id }]]);
  });
  it("sob suspeita, com pedido de uma pessoa, reaberto ou corrigido por uma pessoa", async () => {
    const a = await corrected(BAD_SELFIE);
    await db.courierEvent.create({ data: { profileId: a.id, kind: "AUTO_PERSON", data: { sent: "antes", why: "TAMPER" } } });
    await stays(a);
    const b = await corrected(BAD_SELFIE);
    expect((await askPerson(b.user.id, now())).ok).toBe(true);
    await stays(b);
    const c = await rider();
    await decideProfile(admin.id, { profileId: c.id, action: "FIX", sheet: {} as never, reason: "Mande outra selfie.", badFiles: ["SELFIE"] }, now());
    sent.length = 0;
    await stays(c);
    const d = await rider();
    await decideProfile(admin.id, { profileId: d.id, action: "REJECT", sheet: {} as never, reason: "UNREADABLE" }, now());
    expect((await reopenProfile(admin.id, d.id, "Vamos olhar de novo.", now())).ok).toBe(true);
    sent.length = 0;
    for (const k of DOCS) await stays(d, k);
  });
  it("recusado, pausado ou com a rede desligada: nem o arquivo entra", async () => {
    for (const data of [{ status: "REJECTED" }, { status: "PAUSED", statusUntil: null }] as const) {
      const x = await corrected(BAD_SELFIE);
      await db.courierProfile.update({ where: { id: x.id }, data });
      expect((await upload(x, "SELFIE")).status).toBe(409);
      expect([(await get(x.id)).status, await count(x.id, "SENT")]).toEqual([data.status, 0]);
    }
    const x = await corrected(BAD_SELFIE);
    await w.network("OFF");
    expect((await upload(x, "SELFIE")).status).toBe(409);
    expect(await count(x.id, "SENT")).toBe(0);
  });
  it("rascunho nunca é enviado sozinho", async () => {
    const x = await rider({ status: "DRAFT", submittedAt: null }, ["CNH", "PHOTO"]);
    expect((await upload(x, "SELFIE")).body.sent).toBe(false);
    expect((await get(x.id)).status).toBe("DRAFT");
  });
});
