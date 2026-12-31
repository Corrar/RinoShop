/** Cadastro do motoboy: passo a passo, código do e-mail, envio, Pix, lista de espera e a entrada da loja. */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { recordError } from "@/lib/monitoring";
import { findAuthToken } from "@/lib/tokens";
import { cpfHash, open, seal } from "@/lib/courier/secret";
import { CPF, CPF_2, courierWorld } from "./courier-fixtures";

const sent: Record<string, string>[] = [];
vi.mock("@/lib/courier/notify", () => ({ announce: (e: Record<string, string>) => void sent.push(e) }));
// os termos da rede têm versão própria: mudar os termos gerais não muda o que ele aceitou aqui
vi.mock("@/lib/legal", async (orig) => ({ ...(await orig<typeof import("@/lib/legal")>()), COURIER_TERMS_VERSION: "rede-teste" }));
const mails: { to: string; subject: string; text: string }[] = [];
let mailWorks = true;
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  emailEnabled: () => true,
  sendEmail: async (to: string, subject: string, _html: string, text: string) => {
    if (mailWorks) mails.push({ to, subject, text });
    return mailWorks;
  },
}));

const s = await import("@/lib/courier/profile");
const { saveCourierFile } = await import("@/lib/courier/files");

const TAG = `moto-prof-${randomUUID().slice(0, 8)}`;
const w = courierWorld(TAG);
const HOUR = 3_600_000, DAY = 24 * HOUR;
const now = () => new Date();
const CLASH = "Não deu para concluir. Fale com a gente.";
const LAW = "A lei pede 21 anos ou mais e CNH A há pelo menos 2 anos. Ainda não dá para continuar. Não guardamos seus dados.";

const one = { birth: "1995-03-10", catA: "yes", twoYears: "yes", ear: "yes", expires: "2031-08-20", citySlug: "rinopolis" };
const two = {
  legalName: "João Pereira", publicName: "João", cpf: "529.982.247-25", phone: "(18) 90000-0002", alsoCities: ["piacatu"], hasBike: "yes", bikeBrand: "Honda", bikeModel: "CG 160", bikeColor: "preta", bikeYear: "2019",
  plate: "abc-1d23", hasBag: "on", course: "NO", redPlate: "UNKNOWN", inspection: "UNKNOWN", dailyFrom: "", deliveryFrom: "6,00",
};
const boxes = { truth: "on", documents: "on", terms: "on", liability: "on" };
let photo: Buffer;

const ok = <T extends { ok: boolean; message?: string }>(r: T) => {
  if (!r.ok) throw new Error(`recusou: ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
};
const ip = () => `10.${randomUUID().slice(0, 12)}`;
const profileOf = (userId: string) => db.courierProfile.findUniqueOrThrow({ where: { userId } });
/** Faz o banco recusar gravações nas tabelas pedidas e devolve os erros e tudo o que foi impresso */
async function broken(tables: string[], runs: (() => Promise<unknown>)[]) {
  const said: string[] = [];
  const spies = (["error", "warn", "log", "info"] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a) => void said.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(" "))));
  for (const t of tables) await db.$executeRawUnsafe(`ALTER TABLE "${t}" ADD CONSTRAINT "teste_quebrado" CHECK (false) NOT VALID`);
  const errors: Error[] = [];
  try {
    for (const run of runs) errors.push(await run().then(() => new Error("não falhou"), (e: Error) => e));
  } finally {
    for (const t of tables) await db.$executeRawUnsafe(`ALTER TABLE "${t}" DROP CONSTRAINT "teste_quebrado"`);
    spies.forEach((x) => x.mockRestore());
  }
  return { errors, said: said.join("\n") };
}
/** cadastro pronto para enviar */
async function ready(cpf = CPF, more: { confirmed?: boolean; files?: boolean } = {}) {
  const u = await w.user("João Pereira");
  ok(await s.savePart(u.id, 1, one, now()));
  ok(await s.savePart(u.id, 2, { ...two, cpf }, now()));
  const p = await profileOf(u.id);
  if (more.files !== false) for (const kind of ["CNH", "SELFIE", "PHOTO"] as const) ok(await saveCourierFile(p.id, kind, photo));
  if (more.confirmed !== false) await db.user.update({ where: { id: u.id }, data: { emailConfirmedAt: now() } });
  return { u, id: p.id };
}

beforeAll(async () => {
  photo = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#c8371f" } }).jpeg().toBuffer();
});
beforeEach(async () => {
  sent.length = 0;
  mails.length = 0;
  mailWorks = true;
  await w.network("SIGNUP");
  await db.settings.update({ where: { id: "global" }, data: { courierSignupPaused: false } });
  // cada teste começa com a fila e os CPFs livres
  await db.courierProfile.updateMany({ where: { user: { email: { startsWith: TAG } } }, data: { status: "REJECTED", cpfHash: null } });
});
afterAll(async () => {
  await db.courierBan.deleteMany({ where: { cpfHash: { in: [cpfHash(CPF), cpfHash(CPF_2)] } } });
  await db.courierEvent.deleteMany({ where: { kind: "WAITLIST" } });
  await w.clean();
});

describe("tela 1", () => {
  it("quem não pode para aqui e nada é gravado", async () => {
    const u = await w.user("Novo");
    for (const [more, message] of [
      [{ birth: "2010-01-01" }, LAW],
      [{ catA: "no" }, LAW],
      [{ twoYears: "no" }, LAW],
      [{ ear: "no" }, "Falta a observação EAR na sua CNH. Peça a inclusão no Detran e volte aqui."],
    ] as const)
      expect(await s.savePart(u.id, 1, { ...one, ...more }, now())).toMatchObject({ ok: false, message });
    expect(await db.courierProfile.count({ where: { userId: u.id } })).toBe(0);
  });

  it("quem pode ganha o rascunho, com o código do papel; repetir atualiza o mesmo", async () => {
    const u = await w.user("Novo");
    const a = ok(await s.savePart(u.id, 1, one, now()));
    const p = await profileOf(u.id);
    expect(p).toMatchObject({ id: a.profileId, status: "DRAFT", citySlug: "rinopolis", isTest: false, items: { catA: "DECLARED", ear: "DECLARED" }, submittedAt: null });
    expect([p.birthDate?.toISOString(), p.cnhExpires?.toISOString()]).toEqual(["1995-03-10T00:00:00.000Z", "2031-08-20T00:00:00.000Z"]);
    expect(s.phoneCodeOf(p)).toMatch(/^\d{4}$/);
    expect(p.phoneCode).not.toContain(s.phoneCodeOf(p)!);
    const code = s.phoneCodeOf(p);
    ok(await s.savePart(u.id, 1, { ...one, expires: "2030-01-01" }, now()));
    expect(s.phoneCodeOf(await profileOf(u.id))).toBe(code);
  });

  it("dois toques juntos criam um rascunho só", async () => {
    const u = await w.user("Novo");
    const r = await Promise.all([1, 2, 3].map(() => s.savePart(u.id, 1, one, now())));
    expect(new Set(r.map((x) => ok(x).profileId)).size).toBe(1);
  });

  it("voltar à tela 1 e responder que não pode não apaga nem muda o que já estava, e a frase não mente", async () => {
    const u = await w.user("Novo");
    ok(await s.savePart(u.id, 1, one, now()));
    const before = await profileOf(u.id);
    const r = await s.savePart(u.id, 1, { ...one, ear: "yes", catA: "no", citySlug: "piacatu" }, now());
    expect(r.ok).toBe(false);
    expect(r.message).not.toContain("Não guardamos");
    expect(await profileOf(u.id)).toEqual(before);
  });

  it("resposta que falta é cobrada no campo", async () => {
    const u = await w.user("Novo");
    const r = await s.savePart(u.id, 1, { citySlug: "rinopolis" }, now());
    expect(r.ok === false && Object.keys(r.errors ?? {}).sort()).toEqual(["birth", "catA", "ear", "expires", "twoYears"]);
    for (const junk of [null, "x", 3, [], undefined]) expect((await s.savePart(u.id, 1, junk, now())).ok).toBe(false);
  });

  it("cidade fechada, rede desligada, cadastros pausados e 5 esperando: não começa, e oferece o aviso", async () => {
    const u = await w.user("Novo");
    await w.network("SIGNUP", ["tres-lagoas"]);
    expect(await s.savePart(u.id, 1, one, now())).toMatchObject({ ok: false, message: "A rede ainda não abriu na sua cidade. Quer um aviso?" });
    await w.network("SIGNUP");
    await db.settings.update({ where: { id: "global" }, data: { courierSignupPaused: true } });
    expect(await s.savePart(u.id, 1, one, now())).toMatchObject({ ok: false, code: "LIMIT", message: expect.stringContaining("Quer um aviso quando abrir?") });
    await db.settings.update({ where: { id: "global" }, data: { courierSignupPaused: false } });
    await w.network("OFF");
    expect((await s.savePart(u.id, 1, one, now())).ok).toBe(false);
    expect(await db.courierProfile.count({ where: { userId: u.id } })).toBe(0);
  });

  it("veio pelo convite de uma loja liberada: guarda qual, e o convite de loja de teste cria motoboy de teste", async () => {
    const real = await w.store({ isTest: false }), test = await w.store(), waiting = await w.store({}, { allowedAt: null });
    const start = async (store: string) => {
      const u = await w.user("Novo");
      ok(await s.savePart(u.id, 1, { ...one, store }, now()));
      const p = await profileOf(u.id);
      return [p.invitedById, p.isTest];
    };
    expect(await start(real.store.slug)).toEqual([real.store.id, false]);
    expect(await start(test.store.slug)).toEqual([test.store.id, true]);
    expect(await start(waiting.store.slug)).toEqual([null, false]);
    expect(await start("nao-existe")).toEqual([null, false]);
  });
});

describe("tela 2", () => {
  const draft = async () => {
    const u = await w.user("Novo");
    ok(await s.savePart(u.id, 1, one, now()));
    return u;
  };

  it("guarda os dados; o CPF só cifrado, sem reservar", async () => {
    const u = await draft();
    ok(await s.savePart(u.id, 2, two, now()));
    const p = await profileOf(u.id);
    expect(p).toMatchObject({
      legalName: "João Pereira", publicName: "João", phone: "18900000002", alsoCities: ["piacatu"], hasBike: true, plate: "ABC1D23", bikeYear: 2019, hasBag: true, dailyFrom: null, deliveryFrom: 600, cpfHash: null,
      items: { catA: "DECLARED", ear: "DECLARED", plate: "DECLARED", course: "NO", redPlate: "UNKNOWN", inspection: "UNKNOWN" },
    });
    expect(open(p.cpfSealed, s.SEALED.cpf)).toBe(CPF);
    expect(JSON.stringify(p)).not.toContain(CPF);
    // voltar sem digitar o CPF de novo mantém o que está guardado
    ok(await s.savePart(u.id, 2, { ...two, cpf: "", publicName: "Jô" }, now()));
    expect(open((await profileOf(u.id)).cpfSealed, s.SEALED.cpf)).toBe(CPF);
  });

  it("CPF de outra pessoa em rascunho não reserva nada", async () => {
    const thief = await draft();
    ok(await s.savePart(thief.id, 2, two, now()));
    const { u } = await ready(CPF);
    expect((await s.submitProfile(u.id, boxes, ip(), now())).ok).toBe(true);
  });

  it("sem moto própria, placa e modelo saem; curso, placa vermelha e vistoria nunca são cobrados", async () => {
    const u = await draft();
    ok(await s.savePart(u.id, 2, two, now()));
    const bare = { legalName: two.legalName, publicName: two.publicName, cpf: two.cpf, phone: two.phone, hasBike: "no", hasBag: "no" };
    ok(await s.savePart(u.id, 2, bare, now()));
    const p = await profileOf(u.id);
    expect(p).toMatchObject({ hasBike: false, plate: null, bikeModel: "", bikeYear: null, hasBag: false });
    expect(p.items).toEqual({ catA: "DECLARED", ear: "DECLARED", course: "UNKNOWN" });
    ok(await s.savePart(u.id, 2, { ...bare, hasBike: "yes", bikeBrand: "Honda", bikeModel: "CG 160", bikeColor: "preta", plate: "ABC1D23" }, now()));
  });

  it("a bag precisa de resposta; marca e modelo vêm separados e ficam num texto só", async () => {
    const u = await draft();
    const wrong = async (more: object) => {
      const r = await s.savePart(u.id, 2, { ...two, ...more }, now());
      return r.ok ? [] : Object.keys(r.errors ?? {});
    };
    expect(await wrong({ hasBag: undefined })).toEqual(["hasBag"]);
    expect(await wrong({ hasBag: "", hasBike: "no" })).toEqual(["hasBag"]);
    expect(await wrong({ bikeBrand: "" })).toEqual(["bikeBrand"]);
    expect(await wrong({ bikeModel: "" })).toEqual(["bikeModel"]);
    expect(await wrong({ hasBag: "no" })).toEqual([]);
    expect(await profileOf(u.id)).toMatchObject({ bikeModel: "Honda CG 160", hasBag: false });
  });

  it("cadastro antigo sem a marca: completar a marca não é trocar de moto", async () => {
    const { user, profile } = await w.rider({ cpfSealed: seal(CPF, s.SEALED.cpf), bikeModel: "cg 160", bikeColor: "preta", items: { plate: "CHECKED", inspection: "CHECKED" } });
    ok(await s.savePart(user.id, 2, { ...two, legalName: "", publicName: "João", cpf: "", plate: "ABC1D23", inspection: "DECLARED" }, now()));
    expect(await db.courierProfile.findUniqueOrThrow({ where: { id: profile.id } })).toMatchObject({ bikeModel: "Honda CG 160", items: { plate: "CHECKED", inspection: "CHECKED" } });
  });

  it("o que está errado volta por campo, sem repetir o que foi digitado", async () => {
    const u = await draft();
    const r = await s.savePart(u.id, 2, { ...two, legalName: "João", publicName: "Zap 18 99999", cpf: "529.982.247-26", phone: "123", plate: "A1", meiCnpj: "11", alsoCities: ["marte"], dailyFrom: "abc" }, now());
    expect(r.ok === false && Object.keys(r.errors ?? {}).sort()).toEqual(["alsoCities", "cpf", "dailyFrom", "legalName", "meiCnpj", "phone", "plate", "publicName"]);
    expect(JSON.stringify(r)).not.toContain("247");
    expect((await s.savePart((await w.user("Outro")).id, 2, two, now())).ok).toBe(false);
  });

  it("nome da CNH só com as nossas letras; nome nas lojas não se passa pelo Vitraa nem por autoridade", async () => {
    const u = await draft();
    const wrong = async (more: object) => {
      const r = await s.savePart(u.id, 2, { ...two, ...more }, now());
      return r.ok ? [] : Object.keys(r.errors ?? {});
    };
    for (const legalName of ["Jоão Pereira", "João Pereira 2", "João Pereira (CNH)", "João Иван", "João @ Pereira"]) expect(await wrong({ legalName }), legalName).toEqual(["legalName"]);
    for (const publicName of ["Vitraa", "Suporte do Vitraa", "V i t r a a", "ADMIN", "Entregador Oficial", "Policia", "Polícia Militar", "Detran-SP", "Vіtraa"]) expect(await wrong({ publicName }), publicName).toEqual(["publicName"]);
    for (const more of [{ legalName: "Maria D’Ávila Sant'Anna" }, { legalName: "José C. Müller-Souza" }, { publicName: "Carla" }, { publicName: "Zé" }, { publicName: "Vitória" }]) expect(await wrong(more), JSON.stringify(more)).toEqual([]);
  });
});

describe("código do e-mail", () => {
  const codeIn = (m: { text: string }) => /\b(\d{6})\b/.exec(m.text)![1];

  it("o código certo confirma a conta uma vez; o e-mail não leva o código no assunto", async () => {
    const u = await w.user("Novo");
    ok(await s.sendEmailCode(u.id));
    expect(mails).toHaveLength(1);
    const code = codeIn(mails[0]);
    expect([mails[0].to, mails[0].subject.includes(code)]).toEqual([u.email, false]);
    const row = await db.authToken.findFirstOrThrow({ where: { userId: u.id } });
    expect([row.type, row.tokenHash.includes(code)]).toEqual(["EMAIL_CODE", false]);
    expect(row.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(15 * 60_000);
    // nunca abre a troca de senha
    expect(await findAuthToken(code)).toBeNull();
    expect(await findAuthToken(row.tokenHash)).toBeNull();
    const other = await w.user("Outro");
    expect((await s.confirmEmailCode(other.id, code)).ok).toBe(false);
    ok(await s.confirmEmailCode(u.id, ` ${code.slice(0, 3)} ${code.slice(3)} `));
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).emailConfirmedAt).not.toBeNull();
    // já confirmado: não manda outro
    ok(await s.sendEmailCode(u.id));
    expect(mails).toHaveLength(1);
  });

  it("5 tentativas por código; vencido ou trocado não vale", async () => {
    const u = await w.user("Novo");
    ok(await s.sendEmailCode(u.id));
    const code = codeIn(mails[0]);
    const wrong = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) expect((await s.confirmEmailCode(u.id, wrong)).ok).toBe(false);
    expect(await s.confirmEmailCode(u.id, code)).toMatchObject({ ok: false, code: "LIMIT" });
    ok(await s.sendEmailCode(u.id));
    expect((await s.confirmEmailCode(u.id, code)).ok && codeIn(mails[1]) !== code).toBe(false);
    await db.authToken.updateMany({ where: { userId: u.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await s.confirmEmailCode(u.id, codeIn(mails[1]))).toMatchObject({ ok: false, code: "EXPIRED" });
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).emailConfirmedAt).toBeNull();
  });

  it("dois envios juntos do mesmo código confirmam sem erro; pedir demais espera; e-mail fora do ar é dito", async () => {
    const u = await w.user("Novo");
    ok(await s.sendEmailCode(u.id));
    const code = codeIn(mails[0]);
    const r = await Promise.all([s.confirmEmailCode(u.id, code), s.confirmEmailCode(u.id, code)]);
    expect(r.map((x) => x.ok)).toEqual([true, true]);
    const v = await w.user("Outro");
    mailWorks = false;
    expect((await s.sendEmailCode(v.id)).ok).toBe(false);
    expect(await db.authToken.count({ where: { userId: v.id, usedAt: null } })).toBe(0);
    mailWorks = true;
    const many = [];
    for (let i = 0; i < 6; i++) many.push(await s.sendEmailCode(v.id));
    expect(many.at(-1)).toMatchObject({ ok: false, code: "LIMIT" });
  });
});

describe("envio", () => {
  it("vai para a fila, reserva o CPF e avisa uma vez, mesmo com dois toques", async () => {
    const { u, id } = await ready();
    const r = await Promise.all([s.submitProfile(u.id, boxes, ip(), now()), s.submitProfile(u.id, boxes, ip(), now())]);
    expect(r.map((x) => x.ok)).toEqual([true, true]);
    expect(ok(r[0]).message).toBe("Uma pessoa do Vitraa vai conferir. A resposta sai em até 3 dias.");
    const p = await profileOf(u.id);
    expect(p).toMatchObject({ status: "PENDING", cpfHash: cpfHash(CPF), submittedAt: expect.any(Date), termsAt: expect.any(Date), termsVersion: "rede-teste", items: { cpf: "DECLARED", cnh: "DECLARED", face: "DECLARED", phone: "DECLARED", course: "NO" } });
    expect(sent).toEqual([{ kind: "PROFILE_SENT", profileId: id }]);
    // em conferência, nada muda por baixo de quem está conferindo
    for (const step of [1, 2] as const) expect((await s.savePart(u.id, step, { 1: one, 2: two }[step], now())).ok).toBe(false);
  });

  it("diz tudo o que falta, e curso, placa vermelha e vistoria nunca estão na lista", async () => {
    const u = await w.user("Novo");
    expect((await s.submitProfile(u.id, boxes, ip(), now())).ok).toBe(false);
    ok(await s.savePart(u.id, 1, one, now()));
    const r = await s.submitProfile(u.id, {}, ip(), now());
    const errors = r.ok ? {} : (r.errors ?? {});
    expect(Object.keys(errors).sort()).toEqual(["CNH", "cpf", "documents", "email", "legalName", "liability", "phone", "publicName", "terms", "truth"]);
    expect(JSON.stringify(r)).not.toMatch(/curso|placa|vistoria/i);
    expect((await profileOf(u.id)).status).toBe("DRAFT");
  });

  it("só com a CNH envia; selfie e foto de um rascunho antigo que já venceram saem em vez de travar", async () => {
    const { u, id } = await ready(CPF, { files: false });
    ok(await saveCourierFile(id, "CNH", photo));
    for (const kind of ["SELFIE", "PHOTO"] as const) ok(await saveCourierFile(id, kind, photo));
    await db.courierFile.updateMany({ where: { profileId: id, kind: { not: "CNH" } }, data: { createdAt: new Date(Date.now() - 3 * DAY) } });
    ok(await s.submitProfile(u.id, boxes, ip(), now()));
    expect((await db.courierFile.findMany({ where: { profileId: id } })).map((f) => f.kind)).toEqual(["CNH"]);
    const p = await profileOf(u.id);
    expect(p.status).toBe("PENDING");
    // ninguém conferiu rosto nenhum: o item não aparece como declarado
    expect(p.items).not.toHaveProperty("face");
  });

  it("com o agente ligado, ele lê que a resposta sai em minutos, e o cadastro não ocupa lugar na fila de gente", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "falsa");
    try {
      await Promise.all([1, 2, 3, 4, 5].map(() => w.rider({ status: "PENDING", isTest: false, submittedAt: now() })));
      const { u } = await ready();
      expect(ok(await s.submitProfile(u.id, boxes, ip(), now())).message).toBe("Estamos conferindo. Costuma levar poucos minutos.");
      expect((await s.signupView(u.id, now())).profile).toMatchObject({ key: "PENDING", soon: true, canAskPerson: false, text: "Estamos conferindo. Costuma levar poucos minutos." });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("sem o aceite de quem responde pelo quê não envia; com ele, a versão e a hora ficam gravadas", async () => {
    const { u, id } = await ready();
    const { liability: _, ...without } = boxes;
    for (const sent of [without, { ...without, liability: "" }, { ...without, liability: "no" }]) {
      const r = await s.submitProfile(u.id, sent, ip(), now());
      expect(r.ok || Object.keys(r.errors ?? {})).toEqual(["liability"]);
    }
    expect(await db.courierProfile.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "DRAFT", termsAt: null, submittedAt: null });
    const at = now();
    ok(await s.submitProfile(u.id, boxes, ip(), at));
    expect(await db.courierProfile.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "PENDING", termsVersion: "rede-teste", termsAt: at });
  });

  it("quem já mandou, já entrou ou está pausado não é barrado nem refaz nada; quem corrige lê o aviso", async () => {
    const { u, id } = await ready();
    const { liability: _, ...old } = boxes;
    const put = (status: "PENDING" | "APPROVED" | "PAUSED" | "FIX") => db.courierProfile.update({ where: { id }, data: { status, termsVersion: "antiga" } });
    await put("PENDING");
    ok(await s.submitProfile(u.id, old, ip(), now()));
    for (const status of ["APPROVED", "PAUSED"] as const) {
      await put(status);
      const view = (await s.signupView(u.id, now())).profile!;
      expect(view.canAccept).toBe(status === "APPROVED");
      expect(await db.courierProfile.findUniqueOrThrow({ where: { id } })).toMatchObject({ status, termsVersion: "antiga" });
    }
    await put("APPROVED");
    ok(await s.savePart(u.id, 2, { ...two, dailyFrom: "90" }, now()));
    await put("FIX");
    expect((await s.submitProfile(u.id, old, ip(), now()) as { errors?: object }).errors).toHaveProperty("liability");
    ok(await s.submitProfile(u.id, boxes, ip(), now()));
  });

  it("documento com mais de 24 h precisa ser mandado de novo", async () => {
    const { u, id } = await ready();
    await db.courierFile.updateMany({ where: { profileId: id, kind: "CNH" }, data: { createdAt: new Date(Date.now() - 24 * HOUR - 60_000) } });
    expect(await s.submitProfile(u.id, boxes, ip(), now())).toMatchObject({ ok: false, errors: { CNH: ["Mande de novo a foto da CNH: a anterior está perto de ser apagada."] } });
    ok(await saveCourierFile(id, "CNH", photo));
    ok(await s.submitProfile(u.id, boxes, ip(), now()));
  });

  it("CNH que venceu desde a tela 1 não passa", async () => {
    const { u, id } = await ready();
    await db.courierProfile.update({ where: { id }, data: { cnhExpires: new Date("2020-01-01") } });
    const r = await s.submitProfile(u.id, boxes, ip(), now());
    expect(r.ok === false && r.errors).toHaveProperty("expires");
  });

  it("CPF bloqueado por fraude e CPF repetido dão a mesma mensagem, e o dono do Vitraa é avisado", async () => {
    const first = await ready();
    ok(await s.submitProfile(first.u.id, boxes, ip(), now()));
    const second = await ready();
    sent.length = 0;
    const repeated = await s.submitProfile(second.u.id, boxes, ip(), now());
    const third = await ready(CPF_2);
    await db.courierBan.create({ data: { cpfHash: cpfHash(CPF_2), reason: "teste", until: new Date(Date.now() + DAY) } });
    const banned = await s.submitProfile(third.u.id, boxes, ip(), now());
    expect(repeated).toMatchObject({ ok: false, message: CLASH });
    expect(banned).toEqual(repeated);
    expect(sent).toEqual([{ kind: "CPF_CLASH", profileId: second.id }, { kind: "CPF_CLASH", profileId: third.id }]);
    expect(await profileOf(third.u.id)).toMatchObject({ status: "DRAFT", cpfHash: null, submittedAt: null });
    // bloqueio vencido não vale mais
    await db.courierBan.update({ where: { cpfHash: cpfHash(CPF_2) }, data: { until: new Date(Date.now() - 1000) } });
    ok(await s.submitProfile(third.u.id, boxes, ip(), now()));
  });

  it("dois envios com o mesmo CPF ao mesmo tempo: um ganha", async () => {
    const [a, b] = [await ready(), await ready()];
    const r = await Promise.all([a, b].map((x) => s.submitProfile(x.u.id, boxes, ip(), now())));
    expect(r.map((x) => x.ok).sort()).toEqual([false, true]);
    expect(r.find((x) => !x.ok)?.message).toBe(CLASH);
    expect(await db.courierProfile.count({ where: { cpfHash: cpfHash(CPF) } })).toBe(1);
  });

  it("CPF: 6 tentativas por dia por conta e por IP", async () => {
    const owner = await ready();
    ok(await s.submitProfile(owner.u.id, boxes, ip(), now()));
    const { u } = await ready();
    const same = ip();
    for (let i = 0; i < 6; i++) expect(await s.submitProfile(u.id, boxes, same, now())).toMatchObject({ message: CLASH });
    expect(await s.submitProfile(u.id, boxes, ip(), now())).toMatchObject({ ok: false, code: "LIMIT" });
    const other = await ready(CPF_2);
    expect(await s.submitProfile(other.u.id, boxes, same, now())).toMatchObject({ ok: false, code: "LIMIT" });
  });

  it("com 5 esperando, o sexto fica no aviso; quem volta de uma correção passa", async () => {
    const waiting = await Promise.all([1, 2, 3, 4, 5].map(() => w.rider({ status: "PENDING", isTest: false, submittedAt: now() })));
    const u = await w.user("Novo");
    expect(await s.savePart(u.id, 1, one, now())).toMatchObject({ ok: false, code: "LIMIT" });
    await db.courierProfile.update({ where: { id: waiting[0].profile.id }, data: { status: "DRAFT" } });
    const a = await ready(), b = await ready(CPF_2);
    const r = await Promise.all([a, b].map((x) => s.submitProfile(x.u.id, boxes, ip(), now())));
    expect(r.map((x) => x.ok).sort()).toEqual([false, true]);
    const left = r[0].ok ? b : a;
    expect(r.find((x) => !x.ok)).toMatchObject({ code: "LIMIT", message: expect.stringContaining("Quer um aviso quando abrir? Peça na página inicial dos motoboys.") });
    // a página inicial oferece o aviso também a quem já tinha começado
    expect((await s.signupView(left.u.id, now())).closed).toContain("Quer um aviso quando abrir?");
    expect((await s.signupView((r[0].ok ? a : b).u.id, now())).closed).toBeNull();
    await db.courierProfile.update({ where: { id: left.id }, data: { status: "FIX" } });
    ok(await s.submitProfile(left.u.id, boxes, ip(), now()));
  });

  it("um erro do banco no meio do envio não leva CPF, código nem WhatsApp para o registro de erros", async () => {
    const { u, id } = await ready();
    await db.courierProfile.update({ where: { id }, data: { phoneCode: seal("7391", s.SEALED.phoneCode) } });
    const secrets = [CPF, "529.982.247-25"];
    const said: string[] = [];
    const spies = (["error", "warn", "log", "info"] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a) => void said.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(" "))));
    await db.$executeRawUnsafe(`ALTER TABLE "CourierProfile" ADD CONSTRAINT "teste_envio" CHECK ("status" <> 'PENDING') NOT VALID`);
    let e: Error | null = null;
    try {
      e = await s.submitProfile(u.id, boxes, ip(), now()).then(() => null, (x: Error) => x);
      expect(e).toBeInstanceOf(Error);
      await recordError({ source: "SERVER", message: `${e!.name}: ${e!.message}`, stack: e!.stack, path: "/motoboys/cadastro" });
    } finally {
      await db.$executeRawUnsafe(`ALTER TABLE "CourierProfile" DROP CONSTRAINT "teste_envio"`);
      spies.forEach((x) => x.mockRestore());
    }
    const log = await db.errorLog.findMany({ where: { path: "/motoboys/cadastro" } });
    await db.errorLog.deleteMany({ where: { path: "/motoboys/cadastro" } });
    expect(log).toHaveLength(1);
    expect(e!.message).toContain("envio do cadastro");
    const all = JSON.stringify(log) + said.join("\n");
    for (const x of secrets) expect(all.includes(x), `vazou ${secrets.indexOf(x)}`).toBe(false);
    expect(all).not.toMatch(/\b7391\b/);
    // nome e WhatsApp também não ficam guardados
    for (const x of ["João Pereira", "18900000002"]) expect(JSON.stringify(log).includes(x)).toBe(false);
    expect((await db.courierProfile.findUniqueOrThrow({ where: { id } })).status).toBe("DRAFT");
    expect(sent).toEqual([]);
  });
});

describe("quem já está na rede", () => {
  const member = async () => {
    const { u, id } = await ready();
    const p = await profileOf(u.id);
    const items = { ...(p.items as object), cpf: "CHECKED", cnh: "CHECKED", face: "CHECKED", phone: "CHECKED", catA: "CHECKED", ear: "CHECKED", plate: "CHECKED", course: "CHECKED", redPlate: "CHECKED", inspection: "NO" };
    await db.courierProfile.update({ where: { id }, data: { status: "APPROVED", checkedAt: now(), items, phoneCode: null, cpfHash: cpfHash(CPF) } });
    return { u, id };
  };
  const same = { ...two, course: "DECLARED", redPlate: "DECLARED", inspection: "NO" };

  it("trocar a placa fica como declarada, sem fila: não há arquivo para conferir; o que não mudou continua conferido", async () => {
    const { u, id } = await member();
    ok(await s.savePart(u.id, 2, same, now()));
    expect(await profileOf(u.id)).toMatchObject({ status: "APPROVED", submittedAt: null, items: { plate: "CHECKED", course: "CHECKED" } });
    ok(await s.savePart(u.id, 2, { ...same, plate: "XYZ9A88" }, now()));
    expect(await profileOf(u.id)).toMatchObject({ status: "APPROVED", plate: "XYZ9A88", submittedAt: null, items: { plate: "DECLARED", redPlate: "DECLARED", inspection: "NO", phone: "CHECKED", cpf: "CHECKED" } });
    expect(sent).toEqual([]);
    // com documento na fila, a conferência recomeça: ela comparava com a placa antiga
    const before = new Date(Date.now() - HOUR);
    await db.courierProfile.update({ where: { id }, data: { submittedAt: before } });
    ok(await s.savePart(u.id, 2, { ...same, plate: "XYZ9A87" }, now()));
    expect((await profileOf(u.id)).submittedAt!.getTime()).toBeGreaterThan(before.getTime());
    expect(sent).toEqual([{ kind: "PROFILE_SENT", profileId: id }]);
  });

  it("WhatsApp novo fica como declarado, sem fila", async () => {
    const { u } = await member();
    ok(await s.savePart(u.id, 2, { ...same, phone: "18900000009" }, now()));
    const p = await profileOf(u.id);
    expect(p).toMatchObject({ status: "APPROVED", submittedAt: null, phoneOkAt: null, items: { phone: "DECLARED" } });
  });

  it("nome, nome que as lojas veem, CPF e nascimento não mudam pelo motoboy", async () => {
    const { u } = await member();
    const before = await profileOf(u.id);
    for (const more of [{ legalName: "Outro Nome" }, { publicName: "Pedro" }, { cpf: CPF_2 }])
      expect(await s.savePart(u.id, 2, { ...same, ...more }, now())).toMatchObject({ ok: false, errors: { [Object.keys(more)[0]]: ["Só o Vitraa muda isto. Fale com a gente."] } });
    expect((await s.savePart(u.id, 1, { ...one, birth: "1990-01-01" }, now())).ok).toBe(false);
    expect(await profileOf(u.id)).toEqual(before);
    // sem mandar nome nem CPF, o resto muda
    const rest = { ...same, legalName: "", cpf: "" };
    expect((await s.savePart(u.id, 2, { ...rest, citySlug: "piacatu" }, now())).ok).toBe(false);
    await w.network("ON", ["rinopolis", "piacatu"]);
    ok(await s.savePart(u.id, 2, { ...rest, citySlug: "piacatu", alsoCities: ["rinopolis"] }, now()));
    expect(await profileOf(u.id)).toMatchObject({ publicName: "João", legalName: "João Pereira", citySlug: "piacatu", alsoCities: ["rinopolis"] });
  });

  it("pausado, recusado e fora da rede não mexem no cadastro", async () => {
    for (const status of ["PAUSED", "REJECTED", "REMOVED"] as const) {
      const { user } = await w.rider({ status });
      expect((await s.savePart(user.id, 2, two, now())).ok, status).toBe(false);
      expect((await s.submitProfile(user.id, boxes, ip(), now())).ok, status).toBe(false);
    }
  });
});

describe("disponível e Pix", () => {
  it("disponível é escolha dele", async () => {
    const { user } = await w.rider();
    ok(await s.setAvailable(user.id, false));
    expect((await profileOf(user.id)).available).toBe(false);
    expect((await s.setAvailable((await w.user("Outro")).id, true)).ok).toBe(false);
  });

  it("a chave fica cifrada; trocar grava a data e avisa; funciona com a rede desligada", async () => {
    const { user, profile } = await w.rider();
    await w.network("OFF");
    ok(await s.setPix(user.id, "529.982.247-25"));
    let p = await profileOf(user.id);
    expect([open(p.pixSealed, s.SEALED.pix), p.pixChangedAt, JSON.stringify(p).includes(CPF)]).toEqual([CPF, null, false]);
    ok(await s.setPix(user.id, "52998224725"));
    expect([(await profileOf(user.id)).pixChangedAt, sent.length]).toEqual([null, 0]);
    ok(await s.setPix(user.id, "joao@exemplo.invalid"));
    p = await profileOf(user.id);
    expect(p.pixChangedAt).toEqual(expect.any(Date));
    expect(sent).toEqual([{ kind: "PIX_CHANGED", profileId: profile.id }]);
    expect((await s.setPix(user.id, "chave?")).ok).toBe(false);
    expect(open((await profileOf(user.id)).pixSealed, s.SEALED.pix)).toBe("joao@exemplo.invalid");
  });
});

describe("erro do banco em cada passo com dado sigiloso", () => {
  it("nem CPF, nem Pix, nem nome e WhatsApp aparecem no erro ou no que é impresso", async () => {
    const { u } = await ready();
    const { owner, store } = await w.store({}, null);
    await db.user.update({ where: { id: owner.id }, data: { emailConfirmedAt: now() } });
    const novo = await w.user("Novo");
    const { errors, said } = await broken(["CourierProfile", "CourierStore"], [
      () => s.savePart(novo.id, 1, one, now()),
      () => s.savePart(u.id, 2, { ...two, cpf: CPF_2 }, now()),
      () => s.setPix(u.id, "18900000055"),
      () => s.askStoreEntry(store.id, owner.id, { signerName: "Maria Souza", signerCpf: CPF, terms: "on" }),
    ]);
    expect(errors.map((e) => e.message.startsWith("Rede de motoboys: "))).toEqual([true, true, true, true]);
    const all = errors.map((e) => `${e.message} ${e.stack}`).join("\n") + said;
    expect(said).toContain("23514 teste_quebrado");
    for (const x of [CPF, CPF_2, "18900000055", "18900000002", "João Pereira", "Maria Souza"]) expect(all.includes(x), x).toBe(false);
  });
});

describe("lista de espera", () => {
  it("guarda só a conta e a cidade, uma vez por pessoa", async () => {
    const u = await w.user("Novo");
    ok(await s.joinWaitlist(u.id, "piacatu", now()));
    ok(await s.joinWaitlist(u.id, "parapua", now()));
    const rows = await db.courierEvent.findMany({ where: { kind: "WAITLIST", actorId: u.id } });
    expect(rows.map((r) => [r.profileId, r.storeId, r.data])).toEqual([[null, null, { citySlug: "parapua" }]]);
    expect((await s.joinWaitlist(u.id, "marte", now())).ok).toBe(false);
  });
});

describe("tela do cadastro", () => {
  it("devolve o que já foi feito, com o CPF encoberto e sem nenhum campo cifrado", async () => {
    const { u } = await ready(CPF, { confirmed: false });
    const v = await s.signupView(u.id, now());
    expect(v.profile).toMatchObject({ key: "DRAFT", birth: "1995-03-10", expires: "2031-08-20", legalName: "João Pereira", cpf: "***.982.247-**", phoneCode: expect.stringMatching(/^\d{4}$/), soon: false, canAskPerson: false, checking: false });
    expect(v.profile?.files.map((f) => f.kind).sort()).toEqual(["CNH", "PHOTO", "SELFIE"]);
    expect([v.emailConfirmed, v.mode, v.closed]).toEqual([false, "SIGNUP", null]);
    const text = JSON.stringify(v);
    for (const x of ["Sealed", "v1.", CPF, "cpfHash"]) expect(text.includes(x), x).toBe(false);
    expect((await s.signupView((await w.user("Novo")).id, now())).profile).toBeNull();
  });
  it("sem código guardado (depois de uma nova análise), cria outro", async () => {
    const { u, id } = await ready();
    await db.courierProfile.update({ where: { id }, data: { status: "FIX", phoneCode: null } });
    const code = (await s.signupView(u.id, now())).profile?.phoneCode;
    expect(code).toMatch(/^\d{4}$/);
    expect(s.phoneCodeOf(await profileOf(u.id))).toBe(code);
  });
});

describe("entrada da loja", () => {
  const input = { signerName: "Maria Souza", signerCpf: "529.982.247-25", terms: "on" };
  const shop = async (more: Parameters<typeof w.store>[0] = {}, confirmed = true) => {
    const r = await w.store(more, null);
    if (confirmed) await db.user.update({ where: { id: r.owner.id }, data: { emailConfirmedAt: now() } });
    return r;
  };

  it("loja que o dono já tirou uma vez: pede uma vez, com o CPF de quem assina cifrado, e avisa o dono do Vitraa uma vez", async () => {
    const { owner, store } = await shop();
    await db.courierEvent.create({ data: { storeId: store.id, kind: "STORE_STOPPED" } });
    expect(ok(await s.askStoreEntry(store.id, owner.id, input)).message).toBe("Pedido enviado. A gente avisa quando liberar.");
    ok(await s.askStoreEntry(store.id, owner.id, { ...input, signerName: "Maria de Souza" }));
    const e = await db.courierStore.findUniqueOrThrow({ where: { storeId: store.id } });
    expect([e.signerName, open(e.signerCpfSealed, s.SEALED.cpf), e.allowedAt, e.termsVersion, JSON.stringify(e).includes(CPF)]).toEqual(["Maria de Souza", CPF, null, "rede-teste", false]);
    expect(sent).toEqual([{ kind: "STORE_ASKED", storeId: store.id }]);
  });

  it("cada coisa que falta é dita; loja de teste pode entrar", async () => {
    for (const [name, more, word] of [
      ["em análise", { status: "PENDING" }, "liberada"],
      ["suspensa", { status: "SUSPENDED" }, "suspensa"],
      ["saiu", { deletedAt: new Date() }, "saiu"],
      ["sem documento", { document: null }, "CPF ou CNPJ"],
      ["sem endereço", { address: "" }, "endereço"],
      ["sem WhatsApp", { whatsapp: null }, "WhatsApp"],
      ["cidade fechada", { city: "Lins" }, "Lins"],
    ] as const) {
      const { owner, store } = await shop(more);
      const r = await s.askStoreEntry(store.id, owner.id, input);
      expect([r.ok, r.message?.includes(word)], `${name}: ${r.message}`).toEqual([false, true]);
    }
    const { owner, store } = await shop({}, false);
    expect(await s.askStoreEntry(store.id, owner.id, input)).toMatchObject({ ok: false, errors: { email: [expect.any(String)] } });
    await db.user.update({ where: { id: owner.id }, data: { emailConfirmedAt: now() } });
    const bad = await s.askStoreEntry(store.id, owner.id, { signerName: "M", signerCpf: "1" });
    expect(bad.ok === false && Object.keys(bad.errors ?? {}).sort()).toEqual(["signerCpf", "signerName", "terms"]);
    const other = await shop();
    expect(await s.askStoreEntry(store.id, other.owner.id, input)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    await w.network("OFF");
    expect((await s.askStoreEntry(store.id, owner.id, input)).ok).toBe(false);
    expect(await db.courierStore.count({ where: { storeId: store.id } })).toBe(0);
  });
});
