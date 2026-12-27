/** Conferência do dono do Vitraa: aprovar, pedir correção, recusar, liberar loja, e as leituras das telas dele. */
import { randomUUID } from "node:crypto";
import { Prisma, type CourierFileKind } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { missingOf, missingText } from "@/lib/courier/rules";
import { cpfHash, open, seal } from "@/lib/courier/secret";
import type { Items } from "@/lib/courier/types";
import { CPF, CPF_2, courierWorld, type TestUser } from "./courier-fixtures";
import { after, dayKey, dealWorld, form, key, MIN, MISSING, must, NOW, signBy } from "./courier-deal-kit";
import { makeDay, makeDeal, makeJob, PROPOSAL } from "./courier-ops-kit";

const sent: Record<string, string>[] = [];
vi.mock("@/lib/courier/notify", () => ({ announce: (e: Record<string, string>) => void sent.push(e) }));

const { allowStore, correctMember, decideProfile, reopenProfile } = await import("@/lib/courier/check");
const { readCourierFile, saveCourierFile, sealFile } = await import("@/lib/courier/files");
const { SEALED, signupView } = await import("@/lib/courier/profile");
const { acceptDeal, applyToJob, publishJob, sendInvite } = await import("@/lib/courier/deal");
const { dayStart } = await import("@/lib/dates");
const q = await import("@/lib/courier/queries-admin");
const { courierProfileView } = await import("@/lib/courier/queries-courier");
const { getAdminBadges } = await import("@/lib/queries/admin");
type Sheet = import("@/lib/courier/check").Sheet;

const TAG = `moto-chk-${randomUUID().slice(0, 8)}`;
const w = courierWorld(TAG);
const HOUR = 3_600_000, DAY = 24 * HOUR;
const now = () => new Date();
const SHEET: Sheet = { cpf: "MATCH", cnh: "MATCH", face: "MATCH", phone: "MATCH", catA: "MATCH", ear: "MATCH", plate: "MATCH", course: "UNABLE", redPlate: "UNABLE", inspection: "UNABLE" };
const DECLARED: Items = { cpf: "DECLARED", cnh: "DECLARED", face: "DECLARED", phone: "DECLARED", catA: "DECLARED", ear: "DECLARED", plate: "DECLARED", course: "NO", redPlate: "UNKNOWN", inspection: "UNKNOWN" };
const bytes = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]);
let admin: TestUser;

const put = (profileId: string, kind: CourierFileKind, createdAt = now(), b = bytes) =>
  db.courierFile.create({ data: { profileId, kind, type: "image/jpeg", size: b.length, data: new Uint8Array(sealFile(profileId, kind, b)), createdAt } });
const kinds = async (profileId: string) => (await db.courierFile.findMany({ where: { profileId }, select: { kind: true } })).map((f) => f.kind).sort();
const get = (id: string) => db.courierProfile.findUniqueOrThrow({ where: { id } });
const events = (profileId: string, kind = "CHECK") => db.courierEvent.findMany({ where: { profileId, kind } });
/** cadastro enviado há dois dias, com CNH, selfie e foto */
async function waiting(more: Partial<Prisma.CourierProfileUncheckedCreateInput> = {}, extra: CourierFileKind[] = []) {
  const { user, profile } = await w.rider({
    status: "PENDING", submittedAt: new Date(Date.now() - 2 * DAY), checkedAt: null, items: DECLARED, cpfHash: `teste-${randomUUID()}`, cpfSealed: seal(CPF, SEALED.cpf), phoneCode: seal("4821", SEALED.phoneCode),
    refSealed: seal(JSON.stringify({ name: "Ana Lima", phone: "18900000077", from: "Trabalhamos juntos" }), SEALED.reference), ...more,
  });
  for (const k of ["CNH", "SELFIE", "PHOTO", ...extra] as const) await put(profile.id, k, new Date(Date.now() - 2 * DAY));
  return { user, id: profile.id };
}
/** quem já está na rede e mandou uma mudança */
async function change(items: Items, files: CourierFileKind[], more: Partial<Prisma.CourierProfileUncheckedCreateInput> = {}) {
  const { user, profile } = await w.rider({ submittedAt: new Date(Date.now() - HOUR), checkedAt: new Date(Date.now() - 30 * DAY), ...more });
  await db.courierProfile.update({ where: { id: profile.id }, data: { items: { ...(profile.items as Items), ...items } } });
  await put(profile.id, "PHOTO", new Date(Date.now() - 30 * DAY));
  for (const k of files) await put(profile.id, k, now(), Buffer.from([0xff, 0xd8, 0xff, 9, 9, 9]));
  return { user, id: profile.id, before: await get(profile.id) };
}
const blank = Object.fromEntries(Object.keys(SHEET).map((k) => [k, "UNABLE"])) as Sheet;

beforeAll(async () => {
  admin = await w.user("Dono do Vitraa", "ADMIN");
  await w.network("ON");
});
beforeEach(() => void (sent.length = 0));
afterAll(async () => {
  await db.courierEvent.deleteMany({ where: { kind: "WAITLIST" } });
  await w.clean();
});

describe("aprovar", () => {
  it("entra na rede; documentos, referência e código somem, e um registro guarda cada item", async () => {
    const { id, user } = await waiting({}, ["CNH_BACK"]);
    expect(await decideProfile(admin.id, { profileId: id, action: "APPROVE", sheet: SHEET, cnhExpires: "2031-08-20" }, now())).toMatchObject({ ok: true });
    const p = await get(id);
    expect(p).toMatchObject({ status: "APPROVED", submittedAt: null, refSealed: null, phoneCode: null, checkedAt: expect.any(Date), phoneOkAt: expect.any(Date), items: { cpf: "CHECKED", cnh: "CHECKED", face: "CHECKED", phone: "CHECKED", catA: "CHECKED", ear: "CHECKED", plate: "CHECKED" } });
    expect(p.cnhExpires?.toISOString().slice(0, 10)).toBe("2031-08-20");
    expect(await kinds(id)).toEqual(["PHOTO"]);
    expect(await readCourierFile(id, "PHOTO", user, now())).not.toBeNull();
    const [e, ...rest] = await events(id);
    expect(rest).toEqual([]);
    expect(e).toMatchObject({ actorId: admin.id, data: { action: "APPROVE", first: true, sheet: SHEET, waitH: 48 } });
    expect(Object.keys((e.data as { sheet: Sheet }).sheet).sort()).toEqual(Object.keys(SHEET).sort());
    expect(sent).toEqual([{ kind: "PROFILE_RESULT", profileId: id }]);
    // dois toques: o segundo não decide de novo
    expect(await decideProfile(admin.id, { profileId: id, action: "REJECT", sheet: SHEET, reason: "FAKE" }, now())).toMatchObject({ ok: false, code: "STALE" });
    expect((await get(id)).status).toBe("APPROVED");
  });

  it('sem curso e sem placa vermelha: aprova e aparece em "Falta"', async () => {
    const { id } = await waiting();
    // mesmo que o dono marque "Não bateu" no que ele já disse não ter
    const r = await decideProfile(admin.id, { profileId: id, action: "APPROVE", sheet: { ...SHEET, course: "NO", redPlate: "NO", inspection: "NO" } }, now());
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const items = (await get(id)).items as Items;
    expect(missingText(items, missingOf(items, { hasBike: true, bike: "COURIER" }))).toBe("Falta: curso de motofrete. Não informou: placa vermelha, vistoria.");
  });

  it("curso e placa vermelha só viram conferidos com o comprovante", async () => {
    const said = { ...DECLARED, course: "DECLARED", redPlate: "DECLARED", inspection: "DECLARED" } as Items;
    const all = { ...SHEET, course: "MATCH", redPlate: "MATCH", inspection: "MATCH" } as Sheet;
    const a = await waiting({ items: said });
    const r = await decideProfile(admin.id, { profileId: a.id, action: "APPROVE", sheet: all }, now());
    expect(r).toMatchObject({ ok: true, message: expect.stringContaining("curso de motofrete, placa vermelha, vistoria") });
    expect((await get(a.id)).items).toMatchObject({ course: "DECLARED", redPlate: "DECLARED", inspection: "DECLARED" });
    const b = await waiting({ items: said }, ["COURSE", "BIKE_DOC"]);
    await decideProfile(admin.id, { profileId: b.id, action: "APPROVE", sheet: all }, now());
    expect((await get(b.id)).items).toMatchObject({ course: "CHECKED", redPlate: "CHECKED", inspection: "CHECKED" });
    expect(await kinds(b.id)).toEqual(["PHOTO"]);
  });

  it("os obrigatórios precisam bater; qualquer divergência impede; Não consegui no resto passa e nunca vira conferido", async () => {
    const { id } = await waiting({ items: { ...DECLARED, course: "DECLARED" } });
    const before = await get(id);
    const tryWith = (more: Partial<Sheet>) => decideProfile(admin.id, { profileId: id, action: "APPROVE", sheet: { ...SHEET, ...more } }, now());
    for (const k of ["cpf", "cnh", "face", "catA", "ear"] as const) {
      expect((await tryWith({ [k]: "UNABLE" })).ok, k).toBe(false);
      expect((await tryWith({ [k]: "NO" })).ok, k).toBe(false);
      expect((await tryWith({ [k]: undefined })).ok, k).toBe(false);
    }
    for (const k of ["phone", "plate", "course"] as const) expect((await tryWith({ [k]: "NO" })).ok, k).toBe(false);
    expect((await decideProfile(admin.id, { profileId: id, action: "APPROVE", sheet: undefined as unknown as Sheet }, now())).ok).toBe(false);
    expect([await get(id), await kinds(id), sent]).toEqual([before, ["CNH", "PHOTO", "SELFIE"], []]);
    expect((await tryWith({ plate: "UNABLE", phone: "UNABLE" })).ok).toBe(true);
    // o WhatsApp não é obrigatório: sem conferência, a loja lê "ele declarou"
    expect(await get(id)).toMatchObject({ phoneOkAt: null, items: { phone: "DECLARED", plate: "DECLARED", course: "DECLARED" } });
  });

  it("tempo na categoria A que a CNH não mostra continua como declarado", async () => {
    const { id } = await waiting();
    expect((await decideProfile(admin.id, { profileId: id, action: "APPROVE", sheet: SHEET, catADeclared: true }, now())).ok).toBe(true);
    expect((await get(id)).items).toMatchObject({ catA: "DECLARED", ear: "CHECKED" });
  });

  it("CNH vencida, imagem que falta ou que passou de 5 dias: não aprova", async () => {
    const { id } = await waiting();
    const approve = (cnhExpires?: string) => decideProfile(admin.id, { profileId: id, action: "APPROVE", sheet: SHEET, cnhExpires }, now());
    for (const date of ["2020-01-01", "ontem", "2099-01-01"]) expect(await approve(date), date).toMatchObject({ ok: false, errors: { cnhExpires: [expect.any(String)] } });
    await db.courierFile.updateMany({ where: { profileId: id, kind: "CNH" }, data: { createdAt: new Date(Date.now() - 5 * DAY - 60_000) } });
    expect(await approve()).toMatchObject({ ok: false, code: "EXPIRED" });
    await db.courierFile.deleteMany({ where: { profileId: id, kind: "CNH" } });
    expect(await approve()).toMatchObject({ ok: false, code: "EXPIRED" });
    expect((await get(id)).status).toBe("PENDING");
  });

  it("uma falha no meio deixa tudo como estava", async () => {
    const { id } = await waiting();
    const before = await get(id);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    await db.$executeRawUnsafe(`ALTER TABLE "CourierEvent" ADD CONSTRAINT "teste_decisao" CHECK ("kind" NOT IN ('CHECK', 'REJECTED')) NOT VALID`);
    try {
      for (const action of ["APPROVE", "REJECT", "FIX"] as const)
        await expect(decideProfile(admin.id, { profileId: id, action, sheet: SHEET, reason: action === "FIX" ? "Mande outra CNH." : "FAKE", badFiles: ["CNH"] }, now())).rejects.toThrow("decidir cadastro");
    } finally {
      await db.$executeRawUnsafe(`ALTER TABLE "CourierEvent" DROP CONSTRAINT "teste_decisao"`);
      quiet.mockRestore();
    }
    expect([await get(id), await kinds(id), await events(id), sent]).toEqual([before, ["CNH", "PHOTO", "SELFIE"], [], []]);
  });

  it("só o dono do Vitraa decide, e só o que está na fila", async () => {
    const { id, user } = await waiting();
    const { owner } = await w.store();
    for (const who of [user.id, owner.id, "x"]) expect((await decideProfile(who, { profileId: id, action: "APPROVE", sheet: SHEET }, now())).ok).toBe(false);
    expect(await decideProfile(admin.id, { profileId: "nao-existe", action: "APPROVE", sheet: SHEET }, now())).toMatchObject({ code: "NOT_FOUND" });
    expect((await decideProfile(admin.id, { profileId: id, action: "DELETE" as "FIX", sheet: SHEET }, now())).ok).toBe(false);
    for (const status of ["DRAFT", "FIX", "REJECTED", "REMOVED"] as const) {
      const { profile } = await w.rider({ status });
      expect(await decideProfile(admin.id, { profileId: profile.id, action: "APPROVE", sheet: SHEET }, now()), status).toMatchObject({ ok: false, code: "STALE" });
    }
  });
});

describe("pedir correção", () => {
  it("só o arquivo ruim sai, e a pessoa lê o motivo", async () => {
    const { id, user } = await waiting();
    const r = (reason?: string) => decideProfile(admin.id, { profileId: id, action: "FIX", sheet: SHEET, reason, badFiles: ["CNH", "COURSE"] }, now());
    expect(await r()).toMatchObject({ ok: false, errors: { reason: [expect.any(String)] } });
    expect((await r("Não deu para ler a validade da CNH. Mande outra, sem reflexo.")).ok).toBe(true);
    expect(await kinds(id)).toEqual(["PHOTO", "SELFIE"]);
    const p = await get(id);
    expect(p).toMatchObject({ status: "FIX", submittedAt: null, statusReason: "Não deu para ler a validade da CNH. Mande outra, sem reflexo." });
    expect([open(p.phoneCode, SEALED.phoneCode), p.refSealed === null]).toEqual(["4821", false]);
    expect((await signupView(user.id, now())).profile?.text).toBe("Não deu para ler a validade da CNH. Mande outra, sem reflexo.");
    const view = async () => (await signupView(user.id, now())).profile!;
    expect(await view()).toMatchObject({ answered: false, asks: [{ files: ["CNH"] }] });
    expect((await saveCourierFile(id, "CNH", Buffer.from("%PDF-1.4 teste"))).ok).toBe(true);
    // mandou a CNH nova: o recado dela não aparece mais
    expect(await view()).toMatchObject({ key: "FIX", answered: true, text: "Você já mandou de novo o que pedimos. Falta enviar o cadastro." });
    // reaberto ou pedido por outro caminho: o registro antigo não esconde o texto novo
    await db.courierProfile.update({ where: { id }, data: { statusReason: "Mande o comprovante." } });
    expect(await view()).toMatchObject({ answered: false, text: "Mande o comprovante." });
  });
});

describe("recusar", () => {
  it("precisa de um motivo da lista; apaga tudo e só libera o CPF quando os dados não eram dele", async () => {
    const own = await waiting();
    for (const reason of [undefined, "não gostei", "toString"]) expect((await decideProfile(admin.id, { profileId: own.id, action: "REJECT", sheet: SHEET, reason }, now())).ok).toBe(false);
    expect((await decideProfile(admin.id, { profileId: own.id, action: "REJECT", sheet: SHEET, reason: "LICENSE" }, now())).ok).toBe(true);
    expect(await get(own.id)).toMatchObject({ status: "REJECTED", statusReason: "sem categoria, tempo ou EAR", cpfHash: expect.any(String), submittedAt: null, refSealed: null, phoneCode: null });
    expect(await kinds(own.id)).toEqual([]);
    // cases.ts conta os 15 dias da nova análise a partir deste registro
    expect([(await events(own.id, "REJECTED")).length, (await events(own.id)).length]).toEqual([1, 0]);
    for (const [reason, frees] of [["MISMATCH", true], ["NOT_SAME", true], ["CPF", true], ["FAKE", false]] as const) {
      const { id } = await waiting();
      await decideProfile(admin.id, { profileId: id, action: "REJECT", sheet: SHEET, reason }, now());
      expect((await get(id)).cpfHash === null, reason).toBe(frees);
    }
  });

  it("documento falso: o CPF fica bloqueado por 2 anos, mesmo depois que o cadastro é apagado; reabrir solta", async () => {
    const hash = `teste-${randomUUID()}`;
    const { id } = await waiting({ cpfHash: hash });
    await decideProfile(admin.id, { profileId: id, action: "REJECT", sheet: SHEET, reason: "FAKE" }, new Date("2026-03-01T12:00:00Z"));
    expect(await db.courierBan.findUnique({ where: { cpfHash: hash } })).toMatchObject({ reason: "sinais de documento falso", until: new Date("2028-03-01T12:00:00Z") });
    expect((await reopenProfile(admin.id, id, "Vamos olhar de novo.", now())).ok).toBe(true);
    expect(await db.courierBan.count({ where: { cpfHash: hash } })).toBe(0);
    // quem já está na rede e teve só a mudança recusada não é bloqueado
    const member = `teste-${randomUUID()}`;
    const x = await waiting({ status: "APPROVED", checkedAt: now(), cpfHash: member });
    expect((await decideProfile(admin.id, { profileId: x.id, action: "REJECT", sheet: SHEET, reason: "FAKE" }, now())).ok).toBe(true);
    expect(await db.courierBan.count({ where: { cpfHash: member } })).toBe(0);
  });
});

describe("nova análise de quem não foi aprovado", () => {
  it("o dono reabre: a pessoa lê o que mandar, ganha outro código e envia de novo", async () => {
    const { id, user } = await waiting();
    const reopen = (who: string, text = "Vamos olhar de novo. Mande a CNH nova.") => reopenProfile(who, id, text, now());
    expect((await reopen(admin.id)).ok).toBe(false);
    await decideProfile(admin.id, { profileId: id, action: "REJECT", sheet: SHEET, reason: "UNREADABLE" }, now());
    sent.length = 0;
    expect((await reopen(user.id)).ok).toBe(false);
    expect((await reopen(admin.id, "")).ok).toBe(false);
    expect((await reopen(admin.id)).ok).toBe(true);
    expect(await get(id)).toMatchObject({ status: "FIX", statusReason: "Vamos olhar de novo. Mande a CNH nova.", submittedAt: null });
    expect((await signupView(user.id, now())).profile?.phoneCode).toMatch(/^\d{4}$/);
    expect([(await events(id, "REOPENED")).length, sent]).toEqual([1, [{ kind: "PROFILE_RESULT", profileId: id }]]);
  });
});

describe("mudança de quem já está na rede", () => {
  it("CNH nova: pede só as linhas da CNH e a validade; o resto não muda, nem a data do selo", async () => {
    const { id, before } = await change({}, ["CNH"]);
    const approve = (more: Partial<Sheet>, cnhExpires?: string) => decideProfile(admin.id, { profileId: id, action: "APPROVE", sheet: { ...blank, ...more }, cnhExpires }, now());
    expect((await approve({})).ok).toBe(false);
    expect(await approve({ cnh: "MATCH", catA: "MATCH", ear: "MATCH" })).toMatchObject({ ok: false, errors: { cnhExpires: [expect.any(String)] } });
    expect((await approve({ cnh: "MATCH", catA: "MATCH", ear: "MATCH" }, "2033-05-01")).ok).toBe(true);
    const p = await get(id);
    expect([p.status, p.submittedAt, p.items, p.checkedAt, p.cnhExpires?.toISOString().slice(0, 10)]).toEqual(["APPROVED", null, before.items, before.checkedAt, "2033-05-01"]);
    expect(await kinds(id)).toEqual(["PHOTO"]);
  });

  it("foto nova só aparece depois de conferida; recusada, fica a antiga", async () => {
    const a = await change({}, ["PHOTO_NEW"]);
    const shown = async (id: string, u: TestUser) => (await readCourierFile(id, "PHOTO", u, now()))?.bytes[3];
    expect(await shown(a.id, a.user)).toBe(1);
    expect((await decideProfile(admin.id, { profileId: a.id, action: "APPROVE", sheet: { ...blank, face: "MATCH" } }, now())).ok).toBe(true);
    expect([await shown(a.id, a.user), await kinds(a.id)]).toEqual([9, ["PHOTO"]]);
    const b = await change({}, ["PHOTO_NEW"]);
    expect((await decideProfile(admin.id, { profileId: b.id, action: "REJECT", sheet: blank, reason: "NOT_SAME" }, now())).ok).toBe(true);
    expect([await shown(b.id, b.user), await kinds(b.id)]).toEqual([1, ["PHOTO"]]);
    expect(await get(b.id)).toMatchObject({ status: "APPROVED", submittedAt: null, statusReason: "" });
    const c = await change({}, ["PHOTO_NEW"]);
    await decideProfile(admin.id, { profileId: c.id, action: "FIX", sheet: blank, reason: "Mande uma foto sem capacete.", badFiles: ["PHOTO"] }, now());
    expect([await shown(c.id, c.user), await kinds(c.id), (await get(c.id)).status]).toEqual([1, ["PHOTO"], "APPROVED"]);
    // ele fica sabendo do que aconteceu com a mudança
    expect((await signupView(c.user.id, now())).profile?.changeAnswer).toBe("Mande uma foto sem capacete.");
    expect((await signupView(a.user.id, now())).profile?.changeAnswer).toBeNull();
    expect([(await courierProfileView(c.id, now()))?.changeAnswer, (await courierProfileView(a.id, now()))?.changeAnswer]).toEqual(["Mande uma foto sem capacete.", null]);
  });

  it("documentos apagados por demora: a pessoa lê o aviso até mandar de novo, e a conferência limpa", async () => {
    const { profile, user } = await w.rider({ statusReason: "Demoramos para conferir." });
    const answer = async () => (await signupView(user.id, now())).profile?.changeAnswer;
    expect(await answer()).toBe("Demoramos para conferir.");
    expect((await courierProfileView(profile.id, now()))?.changeAnswer).toBe("Demoramos para conferir.");
    expect((await saveCourierFile(profile.id, "CNH", Buffer.from("%PDF-1.4 teste"))).ok).toBe(true);
    expect([await answer(), (await get(profile.id)).statusReason]).toEqual([null, ""]);
  });

  it("WhatsApp e placa que não deu para conferir ficam declarados, e nunca impedem", async () => {
    const { id } = await change({ phone: "DECLARED", plate: "DECLARED" }, [], { phoneCode: seal("1111", SEALED.phoneCode) });
    expect((await decideProfile(admin.id, { profileId: id, action: "APPROVE", sheet: blank }, now())).ok).toBe(true);
    expect((await get(id)).items).toMatchObject({ phone: "DECLARED", plate: "DECLARED" });
    await db.courierProfile.update({ where: { id }, data: { submittedAt: now() } });
    expect((await decideProfile(admin.id, { profileId: id, action: "APPROVE", sheet: { ...blank, phone: "MATCH" } }, now())).ok).toBe(true);
    expect(await get(id)).toMatchObject({ status: "APPROVED", phoneOkAt: expect.any(Date), phoneCode: null, items: { phone: "CHECKED", plate: "DECLARED", cpf: "CHECKED" } });
  });

  it("se ele mandou outra coisa enquanto o dono conferia, a decisão não vale", async () => {
    const { id, before } = await change({}, ["CNH"]);
    await db.courierProfile.update({ where: { id }, data: { submittedAt: now() } });
    const r = await decideProfile(admin.id, { profileId: id, action: "REJECT", sheet: blank, reason: "UNREADABLE", seen: before.submittedAt!.toISOString() }, now());
    expect(r).toMatchObject({ ok: false, code: "STALE" });
    expect(await kinds(id)).toEqual(["CNH", "PHOTO"]);
  });

  it("pausado com mudança na fila: decidir a mudança não tira a pausa", async () => {
    const { id } = await change({ plate: "DECLARED" }, [], { status: "PAUSED", statusReason: "Furto ou golpe" });
    expect((await decideProfile(admin.id, { profileId: id, action: "APPROVE", sheet: { ...blank, plate: "MATCH" } }, now())).ok).toBe(true);
    expect(await get(id)).toMatchObject({ status: "PAUSED", statusReason: "Furto ou golpe", items: { plate: "CHECKED" } });
  });
});

describe("entrada da loja", () => {
  it("libera uma vez, avisa uma vez, e tirar não mexe em mais nada", async () => {
    const { store, owner } = await w.store({}, { allowedAt: null });
    expect((await allowStore(owner.id, store.id, true)).ok).toBe(false);
    expect((await allowStore(admin.id, store.id, true)).ok).toBe(true);
    const first = await db.courierStore.findUniqueOrThrow({ where: { storeId: store.id } });
    expect(first.allowedAt).not.toBeNull();
    expect((await allowStore(admin.id, store.id, true)).ok).toBe(true);
    expect(await db.courierStore.findUniqueOrThrow({ where: { storeId: store.id } })).toEqual(first);
    expect(sent).toEqual([{ kind: "STORE_ALLOWED", storeId: store.id }]);
    expect((await allowStore(admin.id, store.id, false)).ok).toBe(true);
    expect((await db.courierStore.findUniqueOrThrow({ where: { storeId: store.id } })).allowedAt).toBeNull();
    expect((await db.courierEvent.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "asc" } })).map((e) => e.kind)).toEqual(["STORE_ALLOWED", "STORE_STOPPED"]);
    const { store: other } = await w.store({}, null);
    expect(await allowStore(admin.id, other.id, true)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });
});

/** nenhum campo cifrado, CPF, código HMAC nem byte de documento sai numa leitura */
const clean = (v: unknown) => {
  const text = JSON.stringify(v);
  for (const x of ["Sealed", "v1.", "cpfHash", "ciphertext", CPF, "529.982.247-25"]) expect(text.includes(x), x).toBe(false);
  return text;
};
const newCase = (data: Partial<Prisma.CourierCaseUncheckedCreateInput>) => db.courierCase.create({ data: { kind: "REPORT", target: "COURIER", reason: "OTHER", ...data } });

describe("corrigir nome, CPF e nascimento de quem está na rede", () => {
  const NEUTRAL = "Não deu para concluir. Fale com a gente.";
  const WHY = "Letra trocada no cadastro.";
  const member = async (more: Partial<Prisma.CourierProfileUncheckedCreateInput> = {}) => {
    const { hash, cpf } = { hash: `teste-${randomUUID()}`, cpf: CPF };
    const { user, profile } = await w.rider({ cpfHash: hash, cpfSealed: seal(cpf, SEALED.cpf), ...more });
    return { user, id: profile.id };
  };
  beforeEach(async () => void (await db.courierBan.deleteMany({ where: { cpfHash: cpfHash(CPF_2) } })));

  it("troca o que veio, com um registro sem os valores, e avisa a pessoa; contrato fechado fica igual", async () => {
    const { id } = await member();
    const { store } = await w.store();
    const deal = await makeDeal(store.id, id, new Date(Date.now() + DAY), { contractSealed: seal("Contrato de João Pereira", "contract") });
    const closed = () => db.courierDeal.findUniqueOrThrow({ where: { id: deal.id }, include: { signatures: true } });
    const before = await closed();
    expect(await correctMember(admin.id, id, { fullName: "  João  Pereira Lima ", cpf: "111.444.777-35", birth: "1994-03-10" }, WHY, now())).toMatchObject({ ok: true });
    const p = await get(id);
    expect([p.legalName, open(p.cpfSealed, SEALED.cpf), p.cpfHash, p.birthDate?.toISOString().slice(0, 10), p.status]).toEqual(["João Pereira Lima", CPF_2, cpfHash(CPF_2), "1994-03-10", "APPROVED"]);
    const list = await events(id, "CORRECTED");
    expect(list.map((e) => [e.actorId, e.data])).toEqual([[admin.id, { fields: ["fullName", "cpf", "birth"], reason: WHY }]]);
    expect(await closed()).toEqual(before);
    expect(sent).toEqual([{ kind: "PROFILE_CORRECTED", profileId: id }]);
    await db.courierProfile.update({ where: { id }, data: { cpfHash: null } });
  });

  it("o nome que aparece para as lojas também: o dono confere e troca, com as mesmas letras do cadastro", async () => {
    const { id } = await member();
    expect(await correctMember(admin.id, id, { publicName: "Zap 18 99999" }, WHY, now())).toMatchObject({ ok: false, errors: { publicName: [expect.any(String)] } });
    expect(await correctMember(admin.id, id, { publicName: " Joana " }, WHY, now())).toMatchObject({ ok: true });
    expect(await get(id)).toMatchObject({ publicName: "Joana", legalName: "João Pereira" });
    expect((await events(id, "CORRECTED")).map((e) => e.data)).toEqual([{ fields: ["publicName"], reason: WHY }]);
  });

  it("os mesmos dados outra vez, ou nenhum: nada muda, sem registro e sem aviso", async () => {
    const { id } = await member();
    expect(await correctMember(admin.id, id, { fullName: "João Pereira", cpf: CPF, birth: "1995-03-10" }, WHY, now())).toMatchObject({ ok: true, message: expect.stringContaining("Nada mudou") });
    expect((await correctMember(admin.id, id, { fullName: "", cpf: "" }, WHY, now())).ok).toBe(false);
    expect([await events(id, "CORRECTED"), sent]).toEqual([[], []]);
  });

  it("CPF de outro cadastro ou bloqueado: a mesma frase do envio, e nada muda", async () => {
    const { id } = await member();
    const before = await get(id);
    const other = await member({ status: "PENDING", cpfHash: cpfHash(CPF_2), cpfSealed: seal(CPF_2, SEALED.cpf) });
    const taken = await correctMember(admin.id, id, { cpf: CPF_2, fullName: "Outro Nome" }, WHY, now());
    await db.courierProfile.update({ where: { id: other.id }, data: { cpfHash: null } });
    await db.courierBan.create({ data: { cpfHash: cpfHash(CPF_2), reason: "Furto ou golpe", until: new Date(Date.now() + DAY) } });
    const banned = await correctMember(admin.id, id, { cpf: CPF_2 }, WHY, now());
    expect([taken, banned]).toEqual([{ ok: false, message: NEUTRAL, code: "NOT_ALLOWED" }, { ok: false, message: NEUTRAL, code: "NOT_ALLOWED" }]);
    expect([await get(id), await events(id, "CORRECTED"), sent]).toEqual([before, [], []]);
    // bloqueio que já venceu não conta
    await db.courierBan.update({ where: { cpfHash: cpfHash(CPF_2) }, data: { until: new Date(Date.now() - HOUR) } });
    expect((await correctMember(admin.id, id, { cpf: CPF_2 }, WHY, now())).ok).toBe(true);
    await db.courierProfile.update({ where: { id }, data: { cpfHash: null } });
  });

  it("duas correções para o mesmo CPF ao mesmo tempo: só uma vale", async () => {
    const [a, b] = [await member(), await member()];
    const r = await Promise.all([a, b].map((x) => correctMember(admin.id, x.id, { cpf: CPF_2 }, WHY, now())));
    expect(r.map((x) => x.ok).sort()).toEqual([false, true]);
    expect(r.find((x) => !x.ok)?.message).toBe(NEUTRAL);
    await db.courierProfile.updateMany({ where: { id: { in: [a.id, b.id] } }, data: { cpfHash: null } });
  });

  it("recusa CPF que não existe, nome sem sobrenome, menor de 21 anos e motivo vazio ou com os dados", async () => {
    const { id } = await member();
    const before = await get(id);
    const day = (years: number, plus: number) => {
      const d = new Date(Date.now() + plus * DAY);
      d.setUTCFullYear(d.getUTCFullYear() - years);
      return d.toISOString().slice(0, 10);
    };
    for (const [i, reason, field] of [
      [{ cpf: "11111111111" }, WHY, "cpf"],
      [{ fullName: "João" }, WHY, "fullName"],
      [{ birth: day(21, 2) }, WHY, "birth"],
      [{ birth: "2999-01-01" }, WHY, "birth"],
      [{ birth: "10/03/1994" }, WHY, "birth"],
      [{ fullName: "João Pereira Lima" }, "  ", "reason"],
      [{ cpf: CPF_2 }, "Era 111.444.777-35.", "reason"],
      [{ fullName: "João Pereira Lima" }, "O certo é joão pereira lima", "reason"],
      [{ birth: "1994-03-10" }, "Nasceu em 10/03/1994", "reason"],
    ] as const) {
      const r = await correctMember(admin.id, id, i, reason, now());
      expect(r, JSON.stringify([i, reason])).toMatchObject({ ok: false, errors: { [field]: [expect.any(String)] } });
      expect(JSON.stringify(r)).not.toMatch(/444|1994|Lima/);
    }
    expect([await get(id), await events(id, "CORRECTED"), sent]).toEqual([before, [], []]);
    expect((await correctMember(admin.id, id, { birth: day(21, -2) }, WHY, now())).ok).toBe(true);
  });

  it("só o dono do Vitraa, e só de quem já está na rede (pausado também); os outros corrigem sozinhos", async () => {
    const x = await member();
    expect((await correctMember(x.user.id, x.id, { fullName: "João Lima" }, WHY, now())).ok).toBe(false);
    for (const status of ["DRAFT", "PENDING", "FIX", "REJECTED", "REMOVED"] as const) expect((await correctMember(admin.id, (await member({ status })).id, { fullName: "João Lima" }, WHY, now())).ok, status).toBe(false);
    expect(await correctMember(admin.id, "nao-existe", { fullName: "João Lima" }, WHY, now())).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(sent).toEqual([]);
    for (const more of [{ status: "PAUSED" as const }, { cnhExpires: new Date("2020-01-01") }]) expect((await correctMember(admin.id, (await member(more)).id, { fullName: "João Lima" }, WHY, now())).ok).toBe(true);
  });
});

describe("corrigir quem tem proposta assinada esperando a loja", () => {
  const d = dealWorld(`${TAG}-deal`);
  const deal = (id: string) => db.courierDeal.findUniqueOrThrow({ where: { id }, include: { signatures: { orderBy: [{ version: "asc" }, { acceptedAt: "asc" }], select: { side: true, version: true } } } });
  const start = new Date(dayStart(dayKey(2)).getTime() + 18 * HOUR).toISOString();
  const accept = async (dealId: string, side: "STORE" | "COURIER", userId: string, version: number, at: Date) =>
    acceptDeal({ dealId, side, version, termsHash: (await deal(dealId)).termsHash, missingAck: side === "STORE" ? [...MISSING] : undefined }, signBy(userId, at), at);
  beforeEach(() => d.network());
  afterAll(() => d.clean());

  it("a proposta volta para ele assinar com o dado certo; convite sem resposta dele, vencida e contrato fechado ficam iguais", async () => {
    const [a, b, c] = [await d.store(), await d.store(), await d.store()];
    const { user, profile } = await d.rider();
    const apply = async (s: typeof a) => must(await applyToJob(profile.id, must(await publishJob(s.store.id, form(), key(), NOW)).code, { starts: [start] }, signBy(user.id), key(), NOW)).dealId;
    const mine = await apply(a);
    const over = await apply(b);
    await db.courierDeal.update({ where: { id: over }, data: { expiresAt: after(-MIN) } });
    const invite = must(await sendInvite(c.store.id, profile.id, form({ days: [dayKey(3)], missingAck: MISSING }), signBy(c.owner.id), key(), NOW)).dealId;
    const closed = (await makeDeal(b.store.id, profile.id, after(9 * DAY))).id;
    const same = () => Promise.all([over, invite, closed].map(deal));
    const [before, rest] = [await deal(mine), await same()];
    expect(before).toMatchObject({ version: 1, waitingFor: "STORE" });

    // o nome que as lojas veem não entra na assinatura
    must(await correctMember(admin.id, profile.id, { publicName: "Joca" }, "Prefere o apelido.", after(MIN)));
    expect([await deal(mine), await same()]).toEqual([before, rest]);

    const r = must(await correctMember(admin.id, profile.id, { fullName: "João Pereira Lima" }, "Faltava um sobrenome.", after(2 * MIN)));
    expect(r.message).toContain("1 proposta");
    const now1 = await deal(mine);
    expect(now1).toMatchObject({ status: "PROPOSED", version: 2, waitingFor: "COURIER", termsHash: before.termsHash, terms: before.terms });
    // a assinatura antiga fica como registro da versão 1; a versão que vale não tem nenhuma
    expect(now1.signatures).toEqual([{ side: "COURIER", version: 1 }]);
    expect(await same()).toEqual(rest);
    expect((await db.courierEvent.findMany({ where: { profileId: profile.id, kind: "SIGN_AGAIN" } })).map((e) => [e.dealId, e.storeId, e.data])).toEqual([[mine, a.store.id, { version: 1 }]]);

    // a loja não fecha com a assinatura antiga; ele assina de novo e só então ela fecha
    for (const v of [1, 2]) expect((await accept(mine, "STORE", a.owner.id, v, after(3 * MIN))).ok).toBe(false);
    expect(must(await accept(mine, "COURIER", user.id, 2, after(4 * MIN)))).toMatchObject({ closed: false });
    expect(must(await accept(mine, "STORE", a.owner.id, 2, after(5 * MIN)))).toMatchObject({ closed: true });
    const text = open((await deal(mine)).contractSealed, "contract")!;
    expect(text).toContain("João Pereira Lima");

    // fechado: outra correção não mexe em mais nada
    const done = await deal(mine);
    must(await correctMember(admin.id, profile.id, { birth: "1994-03-10" }, "Ano trocado no envio.", after(6 * MIN)));
    expect(await deal(mine)).toEqual(done);
  });
});

describe("a fila do dono", () => {
  it("cada coisa na sua lista, a mais antiga primeiro, e nada cifrado", async () => {
    const old = await waiting({ submittedAt: new Date(Date.now() - 3 * DAY) });
    const recent = await waiting({ submittedAt: new Date(Date.now() - HOUR) });
    const changed = await change({}, ["PHOTO_NEW"]);
    const paused = await w.rider({ status: "PAUSED", statusReason: "Furto ou golpe", statusUntil: new Date(Date.now() + 10 * HOUR) });
    const { store } = await w.store();
    const pair = { profileId: paused.profile.id, storeId: store.id };
    const theft = await newCase({ ...pair, reason: "THEFT", autoPaused: true, status: "WAITING_DEFENSE", defenseDue: new Date(Date.now() + 5 * DAY) });
    const violence = await newCase({ ...pair, reason: "VIOLENCE", target: "STORE" });
    const appeal = await newCase({ profileId: old.id, kind: "APPEAL" });
    const defended = await newCase({ ...pair, reason: "UNPAID", defenseDue: new Date(), defense: "Eu paguei no dia seguinte." });
    const plain = await newCase({ ...pair, reason: "HARASSMENT" });
    const done = await newCase({ ...pair, reason: "THEFT", status: "CLOSED", closedAt: now() });
    const { store: asking } = await w.store({}, { allowedAt: null });
    const list = await q.adminQueue(now());
    const text = clean(list);
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id).filter((id) => [theft, violence, appeal, defended, plain, done].some((c) => c.id === id));
    expect([ids(list.urgent), ids(list.reviews), ids(list.reports)]).toEqual([[theft.id, violence.id], [appeal.id, defended.id], [plain.id]]);
    expect(list.urgent.find((c) => c.id === theft.id)).toMatchObject({ reason: "Furto ou golpe", who: "João", other: "Pizzaria X", pausedUntil: paused.profile.statusUntil!.toISOString(), isTest: true });
    const check = list.toCheck.filter((r) => [old.id, recent.id, changed.id].includes(r.profileId));
    expect(check.map((r) => [r.profileId, r.member])).toEqual([[old.id, false], ...(changed.before.submittedAt! < (await get(recent.id)).submittedAt! ? [[changed.id, true], [recent.id, false]] : [[recent.id, false], [changed.id, true]])]);
    // as imagens têm 2 dias e somem com 4
    expect(Math.round((Date.parse(check[0].goneAt!) - Date.now()) / DAY)).toBe(2);
    expect(Math.round((Date.parse(check.find((r) => r.member)!.goneAt!) - Date.now()) / DAY)).toBe(4);
    expect(list.stores.map((x) => x.storeId)).toContain(asking.id);
    expect(list.stores.map((x) => x.storeId)).not.toContain(store.id);
    expect(text).not.toContain("18900000077");
    await db.courierCase.updateMany({ where: { OR: [{ profileId: paused.profile.id }, { id: appeal.id }] }, data: { status: "CLOSED" } });
  });

  it("o número do menu não conta o mundo de teste", async () => {
    const before = await q.courierBadge(now());
    await waiting();
    await w.store({}, { allowedAt: null });
    expect(await q.courierBadge(now())).toBe(before);
    const real = await waiting({ isTest: false });
    await w.store({ isTest: false }, { allowedAt: null });
    const c = await newCase({ profileId: real.id });
    expect(await q.courierBadge(now())).toBe(before + 3);
    expect((await getAdminBadges()).couriers).toBe(before + 3);
    await db.courierCase.update({ where: { id: c.id }, data: { status: "CLOSED" } });
    expect(await q.courierBadge(now())).toBe(before + 2);
  });

  it("CPF repetido aparece com o outro cadastro, e some quando se resolve", async () => {
    const owner = await waiting({ cpfHash: cpfHash(CPF) });
    const { profile } = await w.rider({ status: "DRAFT", cpfSealed: seal(CPF, SEALED.cpf) });
    await db.courierEvent.create({ data: { profileId: profile.id, kind: "CPF_CLASH", data: { banned: false } } });
    const mine = async () => (await q.adminQueue(now())).clashes.find((c) => c.profileId === profile.id);
    expect(await mine()).toMatchObject({ banned: false, banReason: null, otherProfileId: owner.id });
    await db.courierProfile.update({ where: { id: owner.id }, data: { cpfHash: null } });
    expect(await mine()).toBeUndefined();
    // bloqueado: o dono lê o motivo; o id de quem apagou a conta não aparece
    for (const [reason, text] of [["CASE:perfil-que-saiu", "Saiu no meio de um caso grave"], ["Furto ou golpe", "Furto ou golpe"]]) {
      await db.courierBan.upsert({ where: { cpfHash: cpfHash(CPF) }, create: { cpfHash: cpfHash(CPF), reason, until: new Date(Date.now() + DAY) }, update: { reason } });
      const row = (await mine())!;
      expect(row).toMatchObject({ banned: true, banReason: text, otherProfileId: null });
      expect(JSON.stringify(row)).not.toContain("perfil-que-saiu");
    }
    await db.courierBan.deleteMany({ where: { cpfHash: cpfHash(CPF) } });
    expect(await mine()).toBeUndefined();
  });

  it("loja travada por falta de pagamento aparece com o texto que ela lê", async () => {
    const { store } = await w.store();
    const { profile } = await w.rider();
    const start = new Date(Date.now() - 10 * DAY);
    const deal = await makeDeal(store.id, profile.id, start);
    const day = await makeDay(deal, start, { doorOkAt: start, unpaidAt: new Date(Date.now() - 4 * DAY) });
    const mine = async () => (await q.adminQueue(now())).locked.find((x) => x.storeId === store.id);
    expect((await mine())?.lock).toContain("não recebeu o pagamento");
    expect((await q.adminStores(now())).find((x) => x.storeId === store.id)?.lock).toBeTruthy();
    await db.courierDay.update({ where: { id: day.id }, data: { receivedAt: now() } });
    expect(await mine()).toBeUndefined();
  });
});

describe("uma pessoa", () => {
  it("mostra o que o dono precisa para conferir, com o código só enquanto está na fila, e nunca a referência antiga", async () => {
    const { id } = await waiting();
    const v = (await q.adminCourier(id, now()))!;
    clean(v);
    expect(v).toMatchObject({
      name: "João Pereira", birth: "1995-03-10", hasCpf: true, phoneCode: "4821", member: false, missing: "Falta: curso de motofrete. Não informou: placa vermelha, vistoria.", bike: { plate: "ABC1D23" }, turn: { by: "PERSON", noted: false }, canUndo: false,
    });
    expect(JSON.stringify(v)).not.toContain("Ana Lima");
    expect(v.files.map((f) => [f.kind, f.readable])).toEqual([["CNH", true], ["SELFIE", true], ["PHOTO", true]]);
    expect((await decideProfile(admin.id, { profileId: id, action: "FIX", sheet: SHEET, reason: "Mande outra selfie.", seen: v.sentAt! }, now())).ok).toBe(true);
    const later = (await q.adminCourier(id, now()))!;
    expect([later.phoneCode, later.turn, later.sentAt, later.files.map((f) => f.readable)]).toEqual([null, null, null, [false, false, true]]);
    expect(later.events[0]).toMatchObject({ kind: "CHECK", by: "Dono do Vitraa" });
    expect(await q.adminCourier("nao-existe", now())).toBeNull();
  });

  it("a busca acha por nome, WhatsApp e placa", async () => {
    const { profile } = await w.rider({ legalName: `Zé ${TAG}`, phone: "18900004321", plate: "QWE4R56" });
    for (const text of [`zé ${TAG}`, "(18) 90000-4321", "qwe-4r56"]) expect((await q.adminPeople({ q: text }, now())).rows.map((r) => r.profileId), text).toContain(profile.id);
    expect((await q.adminPeople({ q: `zé ${TAG}`, status: "REMOVED" }, now())).rows).toEqual([]);
    const all = await q.adminPeople({}, now());
    clean(all);
    const total = await db.courierProfile.count();
    expect([all.rows.length, all.more]).toEqual([Math.min(30, total), total > 30]);
  });
});

describe("abrir CPF e contrato", () => {
  it("o CPF aparece só para o dono, com registro a cada vez", async () => {
    const { id, user } = await waiting();
    expect((await q.openCpf(user.id, id, now())).ok).toBe(false);
    expect(await events(id, "CPF_OPEN")).toHaveLength(0);
    expect(await q.openCpf(admin.id, id, now())).toEqual({ ok: true, cpf: "529.982.247-25" });
    const list = await events(id, "CPF_OPEN");
    expect([list.length, list[0].actorId, JSON.stringify(list).includes("529")]).toEqual([1, admin.id, false]);
  });

  it("contrato só com caso aberto que o envolva; fechou o caso, não abre mais", async () => {
    const { store } = await w.store();
    const { store: elsewhere } = await w.store();
    const { profile } = await w.rider();
    const start = new Date(Date.now() - DAY);
    const sealed = { contractSealed: seal("Contrato entre as partes", "contract") };
    const deal = await makeDeal(store.id, profile.id, start, sealed);
    const other = await makeDeal(elsewhere.id, profile.id, start, sealed);
    const proposal = await makeDeal(store.id, profile.id, start, PROPOSAL);
    const day = await makeDay(deal, start);
    const tryOpen = async (id: string) => (await q.openContract(admin.id, id, now())).ok;
    expect(await tryOpen(deal.id)).toBe(false);
    const c = await newCase({ profileId: profile.id, storeId: store.id, dayId: day.id });
    expect((await q.openContract(profile.userId, deal.id, now())).ok).toBe(false);
    expect(await q.openContract(admin.id, deal.id, now())).toEqual({ ok: true, number: deal.number, text: "Contrato entre as partes", code: "c0d1g0" });
    expect([await tryOpen(other.id), await tryOpen(proposal.id)]).toEqual([false, false]);
    const view = (await q.adminCase(c.id, now()))!;
    clean(view);
    expect(view).toMatchObject({ openedBy: null, canRemove: false, courier: { id: profile.id }, store: { id: store.id }, day: { id: day.id, number: deal.number } });
    expect(view.deals.map((d) => [d.id, d.canOpen])).toEqual([[deal.id, true]]);
    expect((await q.adminCourier(profile.id, now()))!.deals.map((d) => [d.id, d.canOpen]).sort()).toEqual([[deal.id, true], [other.id, false]].sort());
    await db.courierCase.update({ where: { id: c.id }, data: { status: "CLOSED" } });
    expect(await tryOpen(deal.id)).toBe(false);
    expect((await db.courierEvent.findMany({ where: { dealId: deal.id, kind: "CONTRACT_OPEN" } })).map((e) => e.actorId)).toEqual([admin.id]);
    // pedido de nova análise dele: vale para os contratos dele
    const appeal = await newCase({ profileId: profile.id, kind: "APPEAL" });
    expect(await tryOpen(other.id)).toBe(true);
    await db.courierCase.update({ where: { id: appeal.id }, data: { status: "CLOSED" } });
    expect(await q.adminCase("nao-existe", now())).toBeNull();
  });
});

describe("números e configurações", () => {
  it("cidades, vagas, faltas, queixas e dias para conferir, sem misturar com o mundo de teste", async () => {
    const [a, test] = [await q.adminNumbers(now()), await q.adminNumbers(now(), true)];
    const { store } = await w.store({ isTest: false });
    const { profile } = await w.rider({ isTest: false, citySlug: "tres-lagoas" });
    await w.rider({ isTest: false, citySlug: "tres-lagoas", cnhExpires: new Date("2020-01-01") });
    const start = new Date(Date.now() - 5 * DAY);
    const job = await makeJob(store.id, start);
    await makeJob(store.id, start, "INVITE");
    await makeJob(store.id, start, "URGENT");
    const deal = await makeDeal(store.id, profile.id, start, { jobId: job.id });
    await makeDay(deal, start, { doorOkAt: start, unpaidAt: now() });
    await makeDay(deal, new Date(start.getTime() + DAY), { noShowAt: new Date(Date.now() - 3 * DAY) });
    await makeDay(deal, new Date(start.getTime() + 2 * DAY), { noShowAt: new Date(Date.now() - 2.5 * DAY), noShowReply: "CAME" });
    await db.courierEvent.create({ data: { profileId: profile.id, kind: "CHECK", data: { action: "APPROVE", waitH: 36 } } });
    const b = await q.adminNumbers(now());
    const people = (n: typeof b) => n.cities.find((c) => c.slug === "tres-lagoas")?.people ?? 0;
    expect([people(b) - people(a), b.jobs - a.jobs, b.filled - a.filled, b.days - a.days, b.absences - a.absences, b.unpaid - a.unpaid, b.decided - a.decided]).toEqual([1, 2, 1, 1, 1, 1, 1]);
    if (a.decided === 0) expect(b.daysToCheck).toBe(1.5);
    expect(await q.adminNumbers(now(), true)).toEqual(test);
  });

  it("diz o que falta para ligar e quantas pessoas esperam em cada cidade", async () => {
    const before = await q.networkSettings();
    expect(before).toMatchObject({ chosen: "ON", mode: "ON", missing: [], cities: ["rinopolis", "tres-lagoas"] });
    const u = await w.user("Novo");
    await db.courierEvent.create({ data: { kind: "WAITLIST", actorId: u.id, data: { citySlug: "piacatu" } } });
    const n = (v: typeof before) => v.waitlist.find((x) => x.slug === "piacatu")?.people ?? 0;
    expect(n(await q.networkSettings()) - n(before)).toBe(1);
    await w.network("ON", undefined, "");
    expect(await q.networkSettings()).toMatchObject({ chosen: "ON", mode: "OFF", missing: ["PHONE"] });
    await w.network("ON");
  });
});
