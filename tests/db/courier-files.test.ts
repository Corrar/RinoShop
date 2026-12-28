/** Documentos e fotos do motoboy: cifrados, sem localização, e cada um só para quem pode ver. */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CourierFileKind } from "@prisma/client";
import { localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => me }));
const sent: { kind: string }[] = [];
vi.mock("@/lib/courier/notify", () => ({ announce: (e: { kind: string }) => void sent.push(e) }));

const { saveCourierFile, readCourierFile } = await import("@/lib/courier/files");
const { POST } = await import("@/app/api/motoboy/arquivo/route");
const { GET } = await import("@/app/api/motoboy/[id]/arquivo/[kind]/route");

const w = courierWorld(`moto-files-${randomUUID().slice(0, 8)}`);
const HOUR = 3_600_000, DAY = 24 * HOUR, MIN = 60_000;
const DOCS = ["CNH", "CNH_BACK", "SELFIE", "COURSE", "BIKE_DOC", "PHOTO_NEW"] as const;
let jpeg: Buffer;
const pdf = (extra = "") => Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog ${extra}>>\nendobj\ntrailer\n<< /Root 1 0 R ${extra}>>\n%%EOF\n`);

const draft = async () => (await w.rider({ status: "DRAFT", checkedAt: null })).profile.id;
/** arquivo pequeno direto pelo serviço */
const put = async (profileId: string, kind: CourierFileKind, raw: Uint8Array = jpeg) => {
  const r = await saveCourierFile(profileId, kind, raw);
  if (!r.ok) throw new Error(r.message);
  return r;
};
const read = (id: string, kind: CourierFileKind, viewer: TestUser, now = new Date()) => readCourierFile(id, kind, viewer, now);
const day = async (storeId: string, profileId: string, from: number, to: number, cancelledAt: Date | null = null) =>
  db.courierDeal.create({
    data: {
      idemKey: randomUUID(), storeId, profileId, waitingFor: "STORE", status: "ACCEPTED", terms: {}, termsHash: "h", expiresAt: new Date(), modelVersion: "minuta-1", storeName: "Pizzaria X", courierName: "João",
      contractHash: "h", contractSealed: "v1.x", acceptedAt: new Date(), days: { create: { profileId, startsAt: new Date(Date.now() + from), endsAt: new Date(Date.now() + to), cancelledAt } },
    },
  });
const attendantOf = async (storeId: string) => {
  const u = await w.user("Ana");
  await db.storeStaff.create({ data: { storeId, userId: u.id, role: "ATTENDANT", name: "Ana", joinedAt: new Date() } });
  return u;
};

beforeAll(async () => {
  jpeg = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#c8371f" } })
    .jpeg()
    .withExif({ IFD0: { Make: "Celular" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "21/1 43/1 0/1" } })
    .toBuffer();
});
beforeEach(async () => {
  me = null;
  sent.length = 0;
  await w.network();
});
afterAll(() => w.clean());

describe("guardar", () => {
  it("a imagem é refeita sem localização e fica cifrada no banco", async () => {
    expect((await sharp(jpeg).metadata()).exif).toBeTruthy();
    const id = await draft();
    const r = await put(id, "PHOTO");
    const row = await db.courierFile.findFirstOrThrow({ where: { profileId: id } });
    const stored = Buffer.from(row.data);
    for (const header of [Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("RIFF"), Buffer.from("WEBP"), Buffer.from("Exif")]) expect(stored.includes(header)).toBe(false);
    const { user } = { user: await db.user.findFirstOrThrow({ where: { courierProfile: { id } } }) };
    const out = (await read(id, "PHOTO", user))!;
    const meta = await sharp(out.bytes).metadata();
    expect([out.type, meta.format, meta.exif, meta.width]).toEqual(["image/webp", "webp", undefined, 1600]);
    expect([r.kind, r.size, row.size]).toEqual(["PHOTO", out.bytes.length, out.bytes.length]);
  });

  it("mandar de novo troca o arquivo e recomeça o prazo", async () => {
    const id = await draft();
    await put(id, "CNH");
    await db.courierFile.updateMany({ where: { profileId: id }, data: { createdAt: new Date(Date.now() - 3 * DAY) } });
    await put(id, "CNH", pdf());
    const rows = await db.courierFile.findMany({ where: { profileId: id } });
    expect(rows.map((f) => [f.kind, f.type])).toEqual([["CNH", "application/pdf"]]);
    expect(Date.now() - rows[0].createdAt.getTime()).toBeLessThan(MIN);
  });

  it("PDF só em CNH, curso e documento da moto; com senha, não", async () => {
    const id = await draft();
    for (const kind of ["CNH", "COURSE", "BIKE_DOC"] as const) expect((await saveCourierFile(id, kind, pdf())).ok, kind).toBe(true);
    for (const kind of ["SELFIE", "PHOTO", "CNH_BACK"] as const) expect((await saveCourierFile(id, kind, pdf())).ok, kind).toBe(false);
    const locked = "Este PDF tem senha. Mande o arquivo sem senha ou uma foto.";
    expect(await saveCourierFile(id, "CNH", pdf("/Encrypt 5 0 R "))).toMatchObject({ ok: false, message: locked });
    expect(await saveCourierFile(id, "CNH", pdf("/Encrypt << /Filter /Standard >> "))).toMatchObject({ ok: false, message: locked });
    expect(await saveCourierFile(id, "CNH", Buffer.concat([pdf(), Buffer.alloc(3 * 1024 * 1024)]))).toMatchObject({ ok: false, message: expect.stringContaining("3 MB") });
  });

  it("o tipo vem do conteúdo: página, vazio, imagem quebrada e GIF são recusados", async () => {
    const id = await draft();
    const gif = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#fff" } }).gif().toBuffer();
    for (const raw of [Buffer.from("<!doctype html><script>alert(1)</script>"), Buffer.alloc(0), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(50)]), gif])
      expect((await saveCourierFile(id, "CNH", raw)).ok).toBe(false);
    expect(await db.courierFile.count({ where: { profileId: id } })).toBe(0);
  });

  it("em conferência, recusado, pausado ou fora da rede não manda nada", async () => {
    for (const status of ["PENDING", "REJECTED", "PAUSED", "REMOVED"] as const) {
      const { profile } = await w.rider({ status });
      expect((await saveCourierFile(profile.id, "CNH", jpeg)).ok, status).toBe(false);
      expect(await db.courierFile.count({ where: { profileId: profile.id } })).toBe(0);
    }
    const id = await draft();
    await w.network("OFF");
    expect((await saveCourierFile(id, "CNH", jpeg)).ok).toBe(false);
    expect((await saveCourierFile("nao-existe", "CNH", jpeg)).ok).toBe(false);
  });

  it("quem já está na rede: a foto nova espera ao lado da antiga, e o cadastro volta para a fila sem sair do ar", async () => {
    const { user, profile } = await w.rider({ status: "DRAFT" });
    await put(profile.id, "PHOTO");
    await db.courierProfile.update({ where: { id: profile.id }, data: { status: "APPROVED" } });
    const before = (await read(profile.id, "PHOTO", user))!;
    const other = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#123456" } }).png().toBuffer();
    expect((await put(profile.id, "PHOTO", other)).kind).toBe("PHOTO_NEW");
    await put(profile.id, "CNH");
    expect(Buffer.from((await read(profile.id, "PHOTO", user))!.bytes).equals(Buffer.from(before.bytes))).toBe(true);
    expect(await db.courierProfile.findUnique({ where: { id: profile.id }, select: { status: true, submittedAt: true } })).toEqual({ status: "APPROVED", submittedAt: expect.any(Date) });
    // um por arquivo: a leitura que começou com o anterior não vale mais. Avisar o dono uma vez só é de notify.ts
    expect(sent).toEqual([{ kind: "PROFILE_SENT", profileId: profile.id }, { kind: "PROFILE_SENT", profileId: profile.id }]);
  });

  it("CNH vencida pode mandar a nova", async () => {
    const { profile } = await w.rider({ cnhExpires: new Date("2020-01-01") });
    expect((await saveCourierFile(profile.id, "CNH", pdf())).ok).toBe(true);
  });
});

describe("abrir", () => {
  it("documentos: só o admin, e cada abertura fica registrada", async () => {
    const { user, profile } = await w.rider({ status: "DRAFT" });
    for (const kind of ["CNH", "CNH_BACK", "SELFIE", "COURSE", "BIKE_DOC", "PHOTO_NEW", "PHOTO"] as const) await db.courierFile.create({ data: { ...(await sealedRow(profile.id, kind)) } });
    await db.courierProfile.update({ where: { id: profile.id }, data: { status: "APPROVED", submittedAt: new Date() } });
    const { owner, store } = await w.store();
    const attendant = await attendantOf(store.id);
    await day(store.id, profile.id, -HOUR, HOUR);
    const other = (await w.rider()).user;
    for (const kind of DOCS) {
      for (const u of [other, owner, attendant]) expect(await read(profile.id, kind, u), `${kind} ${u.name}`).toBeNull();
      if (kind !== "PHOTO_NEW") expect(await read(profile.id, kind, user), kind).toBeNull();
    }
    expect(await db.courierEvent.count({ where: { profileId: profile.id } })).toBe(0);
    const admin = await w.user("Admin", "ADMIN");
    for (const kind of DOCS) expect((await read(profile.id, kind, admin))?.type, kind).toBe("image/webp");
    const events = await db.courierEvent.findMany({ where: { profileId: profile.id }, orderBy: { createdAt: "asc" } });
    expect(events.map((e) => [e.kind, e.actorId, e.data])).toEqual(DOCS.map((kind) => ["FILE_OPEN", admin.id, { file: kind }]));
  });

  it("com 5 dias e 1 minuto nem o admin abre, mesmo com a linha no banco; sem estar na fila, também não", async () => {
    const id = await draft();
    await put(id, "CNH");
    const admin = await w.user("Admin", "ADMIN");
    expect(await read(id, "CNH", admin)).toBeNull();
    await db.courierProfile.update({ where: { id }, data: { status: "PENDING", submittedAt: new Date() } });
    const { createdAt } = await db.courierFile.findFirstOrThrow({ where: { profileId: id } });
    expect(await read(id, "CNH", admin, new Date(createdAt.getTime() + 5 * DAY - MIN))).not.toBeNull();
    expect(await read(id, "CNH", admin, new Date(createdAt.getTime() + 5 * DAY + MIN))).toBeNull();
    expect(await db.courierFile.count({ where: { profileId: id } })).toBe(1);
    expect(await db.courierEvent.count({ where: { profileId: id } })).toBe(1);
  });

  it("foto: a própria pessoa, o admin e o dono de loja liberada do mesmo mundo", async () => {
    const { user, profile } = await w.rider({ status: "DRAFT" });
    await put(profile.id, "PHOTO");
    const allowed = await w.store();
    const admin = await w.user("Admin", "ADMIN");
    const sees = async (u: TestUser) => (await read(profile.id, "PHOTO", u)) !== null;
    expect([await sees(user), await sees(admin), await sees(allowed.owner)]).toEqual([true, true, false]);
    await db.courierProfile.update({ where: { id: profile.id }, data: { status: "APPROVED" } });
    expect(await sees(allowed.owner)).toBe(true);
    for (const [name, more, entry] of [
      ["não pediu", {}, null],
      ["não liberada", {}, { allowedAt: null }],
      ["pausada", {}, { pausedAt: new Date() }],
      ["de verdade × motoboy de teste", { isTest: false }, {}],
      ["suspensa", { status: "SUSPENDED" }, {}],
      ["saiu", { deletedAt: new Date() }, {}],
    ] as const)
      expect(await sees((await w.store(more, entry)).owner), name).toBe(false);
    expect(await sees(await attendantOf(allowed.store.id))).toBe(false);
    expect(await sees(await w.user("Cliente"))).toBe(false);
    await w.network("OFF");
    expect(await sees(allowed.owner)).toBe(false);
  });

  it("foto no dia: dono e atendente da loja com esse motoboy hoje, com a rede desligada e a loja pausada", async () => {
    const { profile } = await w.rider({ status: "DRAFT" });
    await put(profile.id, "PHOTO");
    await db.courierProfile.update({ where: { id: profile.id }, data: { status: "PAUSED" } });
    await w.network("OFF");
    const world = async (from: number, to: number, cancelled: Date | null = null) => {
      const s = await w.store({}, { pausedAt: new Date() });
      await day(s.store.id, profile.id, from, to, cancelled);
      return [s.owner, await attendantOf(s.store.id)];
    };
    const see = async (people: TestUser[]) => Promise.all(people.map(async (u) => (await read(profile.id, "PHOTO", u)) !== null));
    expect(await see(await world(-MIN, MIN))).toEqual([true, true]);
    // marcado para outro dia: o dono já fechou com ele; o atendente só vê no dia
    expect(await see(await world(3 * DAY, 3 * DAY + HOUR))).toEqual([true, false]);
    expect(await see(await world(-3 * DAY, -3 * DAY + HOUR))).toEqual([false, false]);
    await db.courierDay.deleteMany({ where: { profileId: profile.id } });
    expect(await see(await world(-MIN, MIN, new Date()))).toEqual([false, false]);
  });

  it("foto no acerto: o dono vê até receber, com a rede desligada; o atendente não", async () => {
    const { profile } = await w.rider({ status: "DRAFT" });
    await put(profile.id, "PHOTO");
    await db.courierProfile.update({ where: { id: profile.id }, data: { status: "APPROVED" } });
    await w.network("OFF");
    const s = await w.store();
    const desk = await attendantOf(s.store.id);
    const other = await w.store();
    const deal = await day(s.store.id, profile.id, -3 * DAY, -3 * DAY + HOUR);
    const at = new Date(Date.now() - 3 * DAY);
    const set = (data: object) => db.courierDay.updateMany({ where: { dealId: deal.id }, data });
    const see = async (now = new Date()) => Promise.all([s.owner, desk, other.owner].map(async (u) => (await read(profile.id, "PHOTO", u, now)) !== null));
    // não apareceu: não há conta a fechar
    expect(await see()).toEqual([false, false, false]);
    await set({ doorOkAt: at, endedAt: at });
    expect(await see()).toEqual([true, false, false]);
    await set({ agreedAt: at, totalCents: 10_000, paidAt: at });
    expect(await see()).toEqual([true, false, false]);
    // conta esquecida para de valer em 30 dias; a queixa de pagamento, não
    const late = new Date(Date.now() + 40 * DAY);
    expect(await see(late)).toEqual([false, false, false]);
    await set({ unpaidAt: at });
    expect(await see(late)).toEqual([true, false, false]);
    await set({ receivedAt: new Date() });
    expect(await see()).toEqual([false, false, false]);
  });

  it("dia que começa logo depois da meia-noite: o atendente vê a foto desde que a porta abre, na véspera", async () => {
    const { profile } = await w.rider({ status: "DRAFT" });
    await put(profile.id, "PHOTO");
    const s = await w.store();
    const desk = await attendantOf(s.store.id);
    const start = new Date(`${localDayKey(new Date(Date.now() + 5 * DAY))}T03:30:00.000Z`);
    await day(s.store.id, profile.id, start.getTime() - Date.now(), start.getTime() - Date.now() + 4 * HOUR);
    const at = async (before: number) => (await readCourierFile(profile.id, "PHOTO", desk, new Date(start.getTime() - before))) !== null;
    // 00h30 no relógio da loja: a porta abre às 22h30 do dia anterior
    expect([await at(2 * HOUR + 5 * MIN), await at(2 * HOUR - 5 * MIN), await at(HOUR)]).toEqual([false, true, true]);
  });
});

describe("rotas", () => {
  const post = (body: FormData, headers: Record<string, string> = {}) =>
    POST(new Request("http://localhost:3000/api/motoboy/arquivo", { method: "POST", body, headers: { origin: "http://localhost:3000", host: "localhost:3000", ...headers } }));
  const form = (kind: string, bytes: Uint8Array, name = "arquivo.pdf", type = "application/pdf") => {
    const f = new FormData();
    f.set("kind", kind);
    f.set("file", new File([new Uint8Array(bytes)], name, { type }));
    return f;
  };
  const get = (id: string, kind: string) => GET(new Request("http://localhost:3000/x"), { params: Promise.resolve({ id, kind }) });

  it("envio: sem conta, de outro site, sem cadastro ou com tipo inventado, nada é guardado", async () => {
    expect((await post(form("CNH", pdf()))).status).toBe(401);
    const { user, profile } = await w.rider({ status: "DRAFT" });
    me = user;
    expect((await post(form("CNH", pdf()), { origin: "https://mal.exemplo" })).status).toBe(403);
    expect((await post(form("CNH", pdf()), { origin: "null" })).status).toBe(403);
    expect((await post(form("OUTRO", pdf()))).status).toBe(400);
    expect((await post(form("PHOTO_NEW", jpeg))).status).toBe(400);
    expect((await post(form("CNH", pdf()), { "content-length": String(9 * 1024 * 1024) })).status).toBe(413);
    expect(await db.courierFile.count({ where: { profileId: profile.id } })).toBe(0);
    me = await w.user("Sem cadastro");
    expect((await post(form("CNH", pdf()))).status).toBe(404);
  });

  it("envio: página com nome de PDF é recusada, PDF de verdade entra no cadastro de quem está logado", async () => {
    const { user, profile } = await w.rider({ status: "DRAFT" });
    me = user;
    const bad = await post(form("CNH", Buffer.from("<html><script>1</script></html>")));
    expect([bad.status, (await bad.json()).ok]).toEqual([400, false]);
    const good = await post(form("CNH", pdf()));
    expect([good.status, await good.json()]).toEqual([200, { ok: true, kind: "CNH", size: pdf().length, sent: false }]);
    expect(await db.courierFile.count({ where: { profileId: profile.id } })).toBe(1);
  });

  it("20 arquivos por hora", async () => {
    const { user } = await w.rider({ status: "DRAFT" });
    me = user;
    const codes: number[] = [];
    for (let i = 0; i < 21; i++) codes.push((await post(form("CNH", pdf()))).status);
    expect(codes).toEqual([...Array(20).fill(200), 429]);
  });

  it("leitura: 404 para quem não pode, nunca 403; PDF só como anexo; nada em cache", async () => {
    const { user, profile } = await w.rider({ status: "DRAFT" });
    await put(profile.id, "CNH", pdf());
    await put(profile.id, "PHOTO");
    await db.courierProfile.update({ where: { id: profile.id }, data: { status: "PENDING", submittedAt: new Date() } });
    const codes = async () => Promise.all([get(profile.id, "CNH"), get(profile.id, "PHOTO"), get(profile.id, "cnh"), get("x", "PHOTO"), get("y".repeat(100), "PHOTO")].map(async (r) => (await r).status));
    expect(await codes()).toEqual([404, 404, 404, 404, 404]);
    me = (await w.rider()).user;
    expect(await codes()).toEqual([404, 404, 404, 404, 404]);
    me = user;
    expect(await codes()).toEqual([404, 200, 404, 404, 404]);
    me = await w.user("Admin", "ADMIN");
    const doc = await get(profile.id, "CNH");
    expect(doc.status).toBe(200);
    expect(Object.fromEntries(doc.headers)).toMatchObject({
      "content-type": "application/pdf", "content-disposition": 'attachment; filename="cnh.pdf"', "cache-control": "private, no-store", "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, nofollow", "cross-origin-resource-policy": "same-origin",
    });
    expect(Buffer.from(await doc.arrayBuffer()).equals(pdf())).toBe(true);
    expect((await get(profile.id, "PHOTO")).headers.get("content-disposition")).toBe("inline");
  });
});

/** linha pronta, cifrada pelo serviço, sem passar pelas regras de envio (kinds que o motoboy não manda direto) */
async function sealedRow(profileId: string, kind: CourierFileKind) {
  const { sealFile } = await import("@/lib/courier/files");
  const bytes = new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).webp().toBuffer());
  return { profileId, kind, type: "image/webp", size: bytes.length, data: sealFile(profileId, kind, bytes) };
}
