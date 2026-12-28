/** Rede de motoboys: convite, outro valor, aceite, contrato fechado e desfazer. */
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { dayStart } from "@/lib/dates";
import { MODEL_VERSION } from "@/lib/courier/contract";
import { open } from "@/lib/courier/secret";
import type { ItemKey, NetworkEvent } from "@/lib/courier/types";
import { after, DAY, dayKey, dealWorld, form, HOUR, key, MIN, MISSING, must, NOW, refused, signBy, storeBike } from "./courier-deal-kit";

const said: NetworkEvent[] = [];
const queued: string[] = [];
let lock: string | null = null;
vi.mock("@/lib/courier/notify", () => ({ announce: (e: NetworkEvent) => void said.push(e) }));
vi.mock("@/lib/courier/queue", () => ({ queueDay: async (id: string) => (queued.push(id), true) }));
vi.mock("@/lib/courier/day", () => ({ storeUnpaidLock: async () => lock }));

const { acceptDeal, applyToJob, counterDeal, declineDeal, publishJob, saveEmergency, saveSafety, sendInvite, undoDeal, withdrawDeal } = await import("@/lib/courier/deal");
const { CONTRACT_ROW, contractView } = await import("@/lib/courier/deal-view");
const w = dealWorld(`moto-deal-${randomUUID().slice(0, 8)}`);

beforeEach(async () => {
  said.length = queued.length = 0;
  lock = null;
  await w.network();
});
afterAll(() => w.clean());

const start = (n = 2) => new Date(dayStart(dayKey(n)).getTime() + 18 * HOUR).toISOString();
const row = (id: string) => db.courierDeal.findUniqueOrThrow({ where: { id }, include: { signatures: { orderBy: { acceptedAt: "asc" } }, days: { orderBy: { startsAt: "asc" } }, job: true } });
type Pair = { store: { id: string }; owner: { id: string }; user: { id: string }; profile: { id: string } };
const pair = async (rider: Parameters<typeof w.rider>[0] = {}, store: Parameters<typeof w.store>[0] = {}): Promise<Pair> => ({ ...(await w.store(store)), ...(await w.rider(rider)) });
const invite = (p: Pair, more: Record<string, unknown> = {}, now = NOW) => sendInvite(p.store.id, p.profile.id, form({ missingAck: MISSING, ...more }), signBy(p.owner.id, now), key(), now);
/** candidatura numa vaga nova */
const applied = async (p: Pair, more: Record<string, unknown> = {}, i: Partial<Parameters<typeof applyToJob>[2]> = {}) => {
  const job = must(await publishJob(p.store.id, form(more), key(), NOW));
  const a = must(await applyToJob(p.profile.id, job.code, { starts: [start()], ...i }, signBy(p.user.id), key(), NOW));
  return { ...a, ...job };
};
const accept = async (p: Pair, dealId: string, side: "STORE" | "COURIER", more: { version?: number; termsHash?: string; missingAck?: ItemKey[]; now?: Date } = {}) => {
  const d = await row(dealId);
  const now = more.now ?? after(MIN);
  return acceptDeal(
    { dealId, side, version: more.version ?? d.version, termsHash: more.termsHash ?? d.termsHash, missingAck: more.missingAck ?? (side === "STORE" ? [...MISSING] : undefined) },
    signBy(side === "STORE" ? p.owner.id : p.user.id, now), now,
  );
};

describe("convite", () => {
  it("a loja assina ao enviar; vale 24 horas e não abre pelo link", async () => {
    const p = await pair();
    const k = key();
    const send = () => sendInvite(p.store.id, p.profile.id, form({ missingAck: [...MISSING].reverse() }), signBy(p.owner.id), k, NOW);
    const [a, b] = await Promise.all([send(), send()]);
    expect(must(a).dealId).toBe(must(b).dealId);
    expect(said).toEqual([{ kind: "INVITED", dealId: must(a).dealId }]);
    const d = await row(must(a).dealId);
    expect(d).toMatchObject({ status: "PROPOSED", waitingFor: "COURIER", version: 1, missingAck: [...MISSING], expiresAt: after(DAY), job: { kind: "INVITE", slots: 1 } });
    expect(d.signatures).toEqual([expect.objectContaining({ side: "STORE", version: 1, termsHash: d.termsHash, userId: p.owner.id })]);
    expect(refused(await applyToJob(p.profile.id, d.job!.code, { starts: [start()] }, signBy(p.user.id), key(), NOW)).code).toBe("NOT_FOUND");
  });

  it("para hoje, 30 minutos, e nunca depois do começo", async () => {
    const p = await pair();
    const a = await row(must(await invite(p, { days: [dayKey(0)] })).dealId);
    expect(a.expiresAt).toEqual(after(30 * MIN));
    const now = new Date(dayStart(dayKey(0)).getTime() + 17.8 * HOUR);
    const b = await row(must(await invite(p, { days: [dayKey(0)] }, now)).dealId);
    expect(b.expiresAt.toISOString()).toBe(start(0));
    const night = new Date(dayStart(dayKey(1)).getTime() + 20 * HOUR);
    expect((await row(must(await invite(p, {}, night)).dealId)).expiresAt.toISOString()).toBe(start(2));
  });

  it("a moto sai escolhida, e a loja precisa ter visto o que falta agora", async () => {
    const p = await pair();
    expect(refused(await invite(p, { ...storeBike, bike: "ANY" })).message).toContain("moto");
    expect(refused(await invite(p, { missingAck: undefined }))).toEqual({ code: "STALE", message: "A situação de João mudou. Confira de novo." });
    expect(refused(await invite(p, { missingAck: ["course"] })).code).toBe("STALE");
    // com a moto da loja, placa e vistoria não são dele
    must(await invite(p, { ...storeBike, missingAck: ["course"] }));
    expect(said).toHaveLength(1);
  });

  it("5 convites esperando por dia de trabalho", async () => {
    const p = await pair();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(must(await invite(p)).dealId);
    expect(refused(await invite(p, { days: [dayKey(2), dayKey(3)] })).code).toBe("LIMIT");
    must(await invite(p, { days: [dayKey(3)] }));
    must(await withdrawDeal(ids[0], "STORE", NOW));
    must(await invite(p));
    // os vencidos não contam
    must(await invite(p, {}, after(DAY)));
  });

  it("quem não pode ser convidado: outro mundo, a si mesmo, atendente, bloqueado, pausado, CNH que vence, conta de outra pessoa", async () => {
    const p = await pair();
    const tryWith = async (more: Parameters<typeof w.rider>[0]) => refused(await invite({ ...p, ...(await w.rider(more)) }));
    expect((await tryWith({ isTest: false })).code).toBe("NOT_FOUND");
    expect((await tryWith({ status: "PAUSED", statusReason: "Furto ou golpe" })).message).toBe("João não pode aceitar trabalho agora.");
    expect((await tryWith({ cnhExpires: new Date(`${dayKey(1)}T00:00:00Z`) })).message).toContain("CNH");
    expect((await tryWith({ hasBike: false })).message).toContain("moto");
    const own = await db.courierProfile.create({ data: { userId: p.owner.id, status: "APPROVED", publicName: "Maria", citySlug: "rinopolis", isTest: true } });
    expect(refused(await invite({ ...p, profile: own })).message).toContain("si mesmo");
    const team = await w.rider();
    await db.storeStaff.create({ data: { storeId: p.store.id, userId: team.user.id, role: "ATTENDANT", name: "Ana", joinedAt: NOW } });
    expect(refused(await invite({ ...p, ...team })).message).toBe("Esta pessoa já é da sua equipe.");
    // entregador fixo da equipe pode
    const fixed = await w.rider();
    await db.storeStaff.create({ data: { storeId: p.store.id, userId: fixed.user.id, role: "COURIER", name: "João", joinedAt: NOW } });
    must(await invite({ ...p, ...fixed }));
    const muted = await w.rider();
    await db.courierMute.create({ data: { storeId: p.store.id, profileId: muted.profile.id, by: "COURIER" } });
    expect(refused(await invite({ ...p, ...muted })).message).not.toMatch(/marcou|bloque/);
    const stranger = await w.store();
    expect((await sendInvite(p.store.id, p.profile.id, form({ missingAck: MISSING }), signBy(stranger.owner.id), key(), NOW)).ok).toBe(false);
    expect(await db.courierDeal.count({ where: { storeId: p.store.id } })).toBe(1);
  });
});

/** o que a tela diz antes de ele aceitar: fecha na hora, ou ainda falta a loja */
const closes = async (dealId: string) => contractView(await db.courierDeal.findUniqueOrThrow({ where: { id: dealId }, ...CONTRACT_ROW }), "COURIER")!.closes;

describe("o texto do contrato mudou com a proposta em pé", () => {
  const old = (dealId: string) => db.courierDeal.update({ where: { id: dealId }, data: { modelVersion: "minuta-1" } });

  it("ninguém fecha com assinatura do texto antigo: quem responde lê de novo, a loja lê também, e fecha", async () => {
    const p = await pair();
    const { dealId } = must(await invite(p));
    const shown = async () => contractView(await db.courierDeal.findUniqueOrThrow({ where: { id: dealId }, ...CONTRACT_ROW }), "COURIER")!.text;
    expect(await shown()).not.toContain("Aceite da loja: ainda não aceitou");
    await old(dealId);
    expect(await closes(dealId)).toBe(false);
    // o texto na tela já é o novo: a assinatura do antigo não aparece nele
    expect(await shown()).toContain("Aceite da loja: ainda não aceitou");
    said.length = 0;
    expect(refused(await accept(p, dealId, "COURIER"))).toEqual({ code: "STALE", message: "O texto do contrato mudou. Leia de novo antes de aceitar." });
    expect(await row(dealId)).toMatchObject({ status: "PROPOSED", version: 2, waitingFor: "COURIER", modelVersion: MODEL_VERSION, days: [] });
    expect(await closes(dealId)).toBe(false);
    expect(must(await accept(p, dealId, "COURIER"))).toMatchObject({ closed: false, message: expect.stringContaining("O texto do contrato mudou depois do convite") });
    expect(said).toEqual([{ kind: "CHANGED", dealId }]);
    expect(await row(dealId)).toMatchObject({ status: "PROPOSED", waitingFor: "STORE" });
    expect(must(await accept(p, dealId, "STORE")).closed).toBe(true);
    const d = await row(dealId);
    expect(d).toMatchObject({ status: "ACCEPTED", modelVersion: MODEL_VERSION });
    expect(d.signatures.filter((s) => s.version === d.version).map((s) => s.side).sort()).toEqual(["COURIER", "STORE"]);
  });

  it("candidatura: a loja lê de novo, e o motoboy confirma", async () => {
    const p = await pair();
    const { dealId } = await applied(p);
    await old(dealId);
    expect(refused(await accept(p, dealId, "STORE")).code).toBe("STALE");
    expect(must(await accept(p, dealId, "STORE")).closed).toBe(false);
    expect(must(await accept(p, dealId, "COURIER")).closed).toBe(true);
  });

  it("propor outro valor também pede para ler de novo", async () => {
    const p = await pair();
    const { dealId } = must(await invite(p));
    await old(dealId);
    const other = async () => counterDeal(p.profile.id, dealId, { version: (await row(dealId)).version, perCents: 800 }, signBy(p.user.id, after(MIN)), after(MIN));
    expect(refused(await other()).code).toBe("STALE");
    must(await other());
    expect(must(await accept(p, dealId, "STORE")).closed).toBe(true);
  });

  it("outra pessoa, ou quem não é da vez, não mexe na proposta; contrato fechado fica como está", async () => {
    const p = await pair(), x = await pair();
    const { dealId } = must(await invite(p));
    await old(dealId);
    refused(await accept(x, dealId, "COURIER"));
    refused(await accept(p, dealId, "STORE"));
    expect(await row(dealId)).toMatchObject({ version: 1, modelVersion: "minuta-1" });
    const b = must(await invite(p, { days: [dayKey(4)] }));
    must(await accept(p, b.dealId, "COURIER"));
    await old(b.dealId);
    const before = await row(b.dealId);
    await accept(p, b.dealId, "COURIER");
    expect(await row(b.dealId)).toEqual(before);
  });
});

describe("fechar", () => {
  it("convite aceito vira contrato: texto cifrado que confere, duas assinaturas da mesma versão, dias e avisos", async () => {
    const p = await pair();
    must(await saveSafety(p.profile.id, { contactName: "Ana", contactPhone: "(18) 90000-0009", insurance: "NO" }));
    const { dealId } = must(await invite(p, { days: [dayKey(2), dayKey(3)], note: "Entrar pelo portão dos fundos", needsBag: "on" }));
    said.length = 0;
    expect(must(await accept(p, dealId, "COURIER"))).toEqual({ ok: true, dealId, closed: true, notice: null });
    const d = await row(dealId);
    expect(d).toMatchObject({ status: "ACCEPTED", acceptedAt: after(MIN), modelVersion: MODEL_VERSION, lastDayAt: new Date(Date.parse(start(3)) + 5 * HOUR) });
    const text = open(d.contractSealed, "contract")!;
    expect(createHash("sha256").update(text, "utf8").digest("hex")).toBe(d.contractHash);
    for (const there of [
      `Nº ${d.number}`, "MOTOBOY: João Pereira, CPF 529.982.247-25", "por Maria Souza, CPF 111.444.777-35", "CNPJ 11.222.333/0001-81, Rua A, 1, Centro, Rinópolis/SP", "Honda CG 160, placa ABC1D23",
      "contato de emergência: Ana, (18) 90000-0009", "Seguro de acidentes: não tem. INSS: não informou.", 'Combinado a mais: "Entrar pelo portão dos fundos"', "O motoboy traz a própria bolsa térmica.",
      "Curso de motofrete: não tem", "às 10h00, horário de Brasília. Aceite do motoboy: João Pereira",
    ])
      expect(text, there).toContain(there);
    expect(d.signatures.map((s) => [s.side, s.version, s.termsHash])).toEqual([["STORE", 1, d.termsHash], ["COURIER", 1, d.termsHash]]);
    expect(JSON.parse(open(d.signatures[1].evidenceSealed, "evidence")!)).toEqual({ name: "João Pereira", cpf: "52998224725", ip: "203.0.113.7", userAgent: "Celular de teste" });
    // a linha crua não tem nada legível de ninguém
    expect(JSON.stringify(d)).not.toMatch(/52998224725|529\.982|11144477735|111\.444|11222333000181|João Pereira|Maria Souza|203\.0\.113|90000-0009/);
    expect(d.days.map((x) => [x.profileId, x.startsAt.toISOString(), x.cancelledAt])).toEqual([[p.profile.id, start(2), null], [p.profile.id, start(3), null]]);
    expect(said).toEqual([{ kind: "CLOSED", dealId }]);
    await vi.waitFor(() => expect(queued.sort()).toEqual(d.days.map((x) => x.id).sort()));
  });

  it("quem assinou a menos de 3 horas do começo já disse que vai; assinatura antiga ou começo longe, não", async () => {
    const begin = new Date(start(0)).getTime();
    const at = (h: number) => new Date(begin - h * HOUR);
    const going = async (signedAt: Date, closedAt: Date) => {
      const p = await pair();
      const job = must(await publishJob(p.store.id, form({ days: [dayKey(0)] }), key(), after(-DAY)));
      const { dealId } = must(await applyToJob(p.profile.id, job.code, { starts: [start(0)] }, signBy(p.user.id, signedAt), key(), signedAt));
      must(await accept(p, dealId, "STORE", { now: closedAt }));
      return (await row(dealId)).days[0].goingAt;
    };
    expect(await going(at(2.5), at(2))).toEqual(at(2));
    expect(await going(at(4), at(2))).toBeNull();
    expect(await going(at(5), at(4))).toBeNull();
    const p = await pair();
    const late = must(await invite(p, { days: [dayKey(0)] }, at(1)));
    must(await accept(p, late.dealId, "COURIER", { now: new Date(at(1).getTime() + MIN) }));
    expect((await row(late.dealId)).days[0].goingAt).toEqual(new Date(at(1).getTime() + MIN));
  });

  it("toque dobrado: um contrato, duas assinaturas, um aviso", async () => {
    const p = await pair();
    const { dealId } = await applied(p);
    said.length = 0;
    const [a, b] = await Promise.all([accept(p, dealId, "STORE"), accept(p, dealId, "STORE")]);
    expect([must(a).closed, must(b).closed]).toEqual([true, true]);
    must(await accept(p, dealId, "STORE", { now: after(HOUR) }));
    const d = await row(dealId);
    expect([d.signatures.length, d.days.length, d.acceptedAt]).toEqual([2, 1, after(MIN)]);
    expect(said).toEqual([{ kind: "CLOSED", dealId }]);
  });

  it("motoboy sem o curso fecha, e fica guardado o que a loja viu", async () => {
    const p = await pair();
    const { dealId } = await applied(p);
    for (const missingAck of [[], ["course"], ["course", "redPlate", "plate"]] as ItemKey[][])
      expect(refused(await accept(p, dealId, "STORE", { missingAck }))).toEqual({ code: "STALE", message: "A situação de João mudou. Confira de novo." });
    expect(must(await accept(p, dealId, "STORE")).closed).toBe(true);
    expect((await row(dealId)).missingAck).toEqual([...MISSING]);
  });

  it("depois do convite, o que falta não impede o motoboy de aceitar", async () => {
    const p = await pair();
    const { dealId } = must(await invite(p));
    await db.courierProfile.update({ where: { id: p.profile.id }, data: { items: {} } });
    expect(must(await accept(p, dealId, "COURIER")).closed).toBe(true);
  });

  it("trocou de moto ou passou a faltar um item depois do convite: ele aceita, e a loja confirma o que mudou antes de fechar", async () => {
    const good = { course: "SENT", redPlate: "DECLARED", inspection: "DECLARED" };
    const other = { bikeModel: "Titan Velha", plate: "XYZ1D34" };
    for (const [items, change, missing] of [[good, { ...other, items: {} }, [...MISSING]], [{}, other, [...MISSING]]] as const) {
      const p = await pair({ items });
      const { dealId } = must(await invite(p, { missingAck: items === good ? [] : [...MISSING] }));
      expect(await closes(dealId)).toBe(true);
      await db.courierProfile.update({ where: { id: p.profile.id }, data: change });
      expect(await closes(dealId)).toBe(false);
      said.length = 0;
      const tap = () => accept(p, dealId, "COURIER", { version: 1 });
      expect(must(await tap())).toMatchObject({ closed: false, message: expect.stringContaining("Falta a loja confirmar") });
      // o mesmo toque outra vez não vira erro
      expect(must(await tap()).closed).toBe(false);
      expect(await row(dealId)).toMatchObject({ status: "PROPOSED", waitingFor: "STORE", version: 2, countered: false, days: [] });
      expect(said).toEqual([{ kind: "CHANGED", dealId }]);
      expect(must(await accept(p, dealId, "STORE", { missingAck: [...missing], now: after(2 * MIN) })).closed).toBe(true);
      const d = await row(dealId);
      expect(d).toMatchObject({ missingAck: missing, days: [{}] });
      expect(open(d.contractSealed, "contract")).toContain("Titan Velha, placa XYZ1D34");
      expect(d.signatures.map((s) => [s.side, s.version])).toEqual([["STORE", 1], ["COURIER", 2], ["STORE", 2]]);
    }
  });

  it("o que melhorou depois do convite, ou a moto que não vai ser usada, não devolve a vez para a loja", async () => {
    const p = await pair();
    const { dealId } = must(await invite(p));
    await db.courierProfile.update({ where: { id: p.profile.id }, data: { items: { course: "SENT" } } });
    expect(await closes(dealId)).toBe(true);
    expect(must(await accept(p, dealId, "COURIER")).closed).toBe(true);
    const q = await pair();
    const shops = must(await invite(q, { ...storeBike, missingAck: ["course"] }));
    await db.courierProfile.update({ where: { id: q.profile.id }, data: { bikeModel: "Outra", plate: "XYZ1D34" } });
    expect(must(await accept(q, shops.dealId, "COURIER")).closed).toBe(true);
  });

  it("versão velha, código errado, vencida, vez do outro, conta errada: recusado e nada muda", async () => {
    const p = await pair();
    const { dealId } = await applied(p);
    const before = await row(dealId);
    const stranger = await pair();
    expect(refused(await accept(p, dealId, "STORE", { version: 2 })).code).toBe("STALE");
    expect(refused(await accept(p, dealId, "STORE", { termsHash: "0".repeat(64) })).code).toBe("STALE");
    expect(refused(await accept(p, dealId, "STORE", { now: before.expiresAt })).code).toBe("EXPIRED");
    expect(refused(await accept(p, dealId, "COURIER")).code).toBe("STALE");
    expect(refused(await accept(stranger, dealId, "STORE")).code).toBe("NOT_FOUND");
    expect(refused(await accept(stranger, dealId, "COURIER")).code).toBe("NOT_FOUND");
    const now = after(MIN);
    for (const sign of [{ ...signBy(p.owner.id, now), read: false as never }, signBy(p.owner.id, after(-25 * HOUR)), signBy(p.owner.id, after(HOUR))])
      expect((await acceptDeal({ dealId, side: "STORE", version: 1, termsHash: before.termsHash, missingAck: [...MISSING] }, sign, now)).ok).toBe(false);
    expect((await acceptDeal({ dealId: "nao-existe", side: "STORE", version: 1, termsHash: "x" }, signBy(p.owner.id), NOW)).ok).toBe(false);
    expect(await row(dealId)).toEqual(before);
  });

  it("loja sem liberação, suspensa, pausada, com trava ou rede desligada; motoboy pausado, CNH, bloqueio, atendente: nada muda", async () => {
    const p = await pair();
    const { dealId } = await applied(p, { days: [dayKey(2)] });
    const before = await row(dealId);
    const steps: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
      ["sem liberação", () => db.courierStore.update({ where: { storeId: p.store.id }, data: { allowedAt: null } }), () => db.courierStore.update({ where: { storeId: p.store.id }, data: { allowedAt: NOW } })],
      ["pausada", () => db.courierStore.update({ where: { storeId: p.store.id }, data: { pausedAt: NOW } }), () => db.courierStore.update({ where: { storeId: p.store.id }, data: { pausedAt: null } })],
      ["suspensa", () => db.store.update({ where: { id: p.store.id }, data: { status: "SUSPENDED" } }), () => db.store.update({ where: { id: p.store.id }, data: { status: "ACTIVE" } })],
      ["loja real", () => db.store.update({ where: { id: p.store.id }, data: { isTest: false } }), () => db.store.update({ where: { id: p.store.id }, data: { isTest: true } })],
      ["trava", async () => (lock = "Resolva o pagamento."), async () => (lock = null)],
      ["rede desligada", () => w.network("OFF"), () => w.network()],
      ["motoboy pausado", () => db.courierProfile.update({ where: { id: p.profile.id }, data: { status: "PAUSED" } }), () => db.courierProfile.update({ where: { id: p.profile.id }, data: { status: "APPROVED" } })],
      ["CNH", () => db.courierProfile.update({ where: { id: p.profile.id }, data: { cnhExpires: new Date(`${dayKey(1)}T00:00:00Z`) } }), () => db.courierProfile.update({ where: { id: p.profile.id }, data: { cnhExpires: new Date("2099-01-01") } })],
      ["bloqueio", () => db.courierMute.create({ data: { storeId: p.store.id, profileId: p.profile.id, by: "COURIER" } }), () => db.courierMute.deleteMany({ where: { storeId: p.store.id } })],
      ["atendente", () => db.storeStaff.create({ data: { storeId: p.store.id, userId: p.user.id, role: "ATTENDANT", name: "João", joinedAt: NOW } }), () => db.storeStaff.deleteMany({ where: { storeId: p.store.id } })],
      ["mesmo dono", () => db.store.update({ where: { id: p.store.id }, data: { ownerId: p.user.id } }), () => db.store.update({ where: { id: p.store.id }, data: { ownerId: p.owner.id } })],
      ["sem CPF", () => db.courierProfile.update({ where: { id: p.profile.id }, data: { cpfSealed: "v1.a.b.c" } }), async () => db.courierProfile.update({ where: { id: p.profile.id }, data: { cpfSealed: (await db.courierProfile.findUniqueOrThrow({ where: { id: (await w.rider()).profile.id } })).cpfSealed } })],
    ];
    for (const [name, put, undo] of steps) {
      await put();
      expect((await accept(p, dealId, "STORE")).ok, name).toBe(false);
      expect(await row(dealId), name).toEqual(before);
      await undo();
    }
    expect(said.filter((e) => e.kind === "CLOSED")).toEqual([]);
    must(await accept(p, dealId, "STORE"));
  });

  it("CNH que vence no meio dos dias não fecha; a que vale até o último dia, fecha", async () => {
    const p = await pair({ cnhExpires: new Date(`${dayKey(3)}T00:00:00Z`) });
    expect(refused(await invite(p, { days: [dayKey(2), dayKey(4)] })).message).toContain("CNH");
    must(await invite(p, { days: [dayKey(2), dayKey(3)] }));
    // passa da meia-noite do dia em que vence
    expect(refused(await invite(p, { days: [dayKey(3)], to: "01:00" })).message).toContain("CNH");
  });

  it("as outras propostas dele no mesmo horário saem sozinhas; as de outro horário ficam", async () => {
    const p = await pair();
    const other = await pair();
    const same = { ...other, user: p.user, profile: p.profile };
    const crossing = must(await invite(same, { from: "22:00", to: "02:00" }));
    const free = must(await invite(same, { days: [dayKey(3)] }));
    const { dealId } = await applied(p);
    must(await accept(p, dealId, "STORE"));
    expect(await row(crossing.dealId)).toMatchObject({ status: "WITHDRAWN", cancelledBy: null });
    expect((await row(free.dealId)).status).toBe("PROPOSED");
    expect(refused(await accept(same, crossing.dealId, "COURIER")).code).toBe("BUSY");
    // e ninguém consegue marcar por cima
    expect(refused(await invite(same))).toEqual({ code: "BUSY", message: "João não está mais livre nesse horário." });
  });

  it("vaga de dois dias com um lugar: cada dia é de um, e o terceiro ouve que já foi", async () => {
    const p = await pair();
    const [b, c, d] = [await w.rider(), await w.rider(), await w.rider()];
    const job = must(await publishJob(p.store.id, form({ days: [dayKey(2), dayKey(3)] }), key(), NOW));
    const apply = async (r: typeof b, starts: string[]) => must(await applyToJob(r.profile.id, job.code, { starts }, signBy(r.user.id), key(), NOW)).dealId;
    const first = await apply({ user: p.user as typeof b.user, profile: p.profile as typeof b.profile }, [start(2)]);
    const second = await apply(b, [start(3)]);
    const third = await apply(c, [start(2)]);
    must(await accept(p, first, "STORE"));
    expect((await row(second)).status).toBe("PROPOSED");
    expect((await row(third)).status).toBe("NOT_CHOSEN");
    expect(refused(await accept(p, third, "STORE")).code).toBe("FULL");
    expect(refused(await applyToJob(d.profile.id, job.code, { starts: [start(2), start(3)] }, signBy(d.user.id), key(), NOW)).code).toBe("FULL");
    must(await accept(p, second, "STORE"));
    // o substituto de quem saiu ocupa o mesmo lugar, e o substituto dele também
    const [old, e] = [await row(first), await w.rider()];
    const chain = async (from: string, r: typeof e, cancel: object = {}) =>
      (await db.courierDeal.create({ data: { idemKey: key(), replacesId: from, storeId: p.store.id, profileId: r.profile.id, waitingFor: "COURIER", status: "ACCEPTED", terms: old.terms!, termsHash: "h", expiresAt: NOW, modelVersion: "minuta-1", contractSealed: "x", contractHash: "h", acceptedAt: NOW, storeName: "L", courierName: "S", days: { create: { profileId: r.profile.id, startsAt: old.days[0].startsAt, endsAt: old.days[0].endsAt, ...cancel } } } })).id;
    const gone = { cancelledAt: NOW, cancelKind: "REPLACED" };
    await db.courierDay.updateMany({ where: { dealId: first }, data: gone });
    const sub = await chain(await chain(first, d, gone), e);
    expect(refused(await applyToJob(d.profile.id, job.code, { starts: [start(2)] }, signBy(d.user.id), key(), NOW)).code).toBe("FULL");
    await db.courierDay.updateMany({ where: { dealId: sub }, data: gone });
    await db.courierDay.updateMany({ where: { dealId: first }, data: { cancelledAt: null, cancelKind: null } });
    // desfeito, o lugar volta
    must(await undoDeal(first, "STORE", after(2 * MIN)));
    must(await accept(p, await apply(c, [start(2)]), "STORE", { now: after(3 * MIN) }));
  });

  it("com 8 dias em 30 da mesma dupla, vem o aviso de emprego, e o contrato fecha", async () => {
    const p = await pair();
    const seven = must(await invite(p, { days: [2, 3, 4, 5, 6, 7, 8].map(dayKey) }));
    expect(must(await accept(p, seven.dealId, "COURIER")).notice).toBeNull();
    const one = must(await invite(p, { days: [dayKey(9)] }));
    expect(must(await accept(p, one.dealId, "COURIER")).notice).toContain("Vocês combinaram 8 dias");
  });

  it("se a proposta foi criada sem assinatura de ninguém, o primeiro aceite só passa a vez", async () => {
    const p = await pair();
    const { dealId } = must(await invite(p));
    await db.courierSignature.deleteMany({ where: { dealId } });
    await db.courierDeal.update({ where: { id: dealId }, data: { waitingFor: "STORE" } });
    said.length = 0;
    expect(must(await accept(p, dealId, "STORE")).closed).toBe(false);
    expect(await row(dealId)).toMatchObject({ status: "PROPOSED", waitingFor: "COURIER", days: [] });
    expect(said).toEqual([{ kind: "INVITED", dealId }]);
    expect(must(await accept(p, dealId, "COURIER", { now: after(2 * MIN) })).closed).toBe(true);
    // assinatura de uma versão anterior também não conta
    const old = must(await invite(p, { days: [dayKey(4)] })).dealId;
    await db.courierDeal.update({ where: { id: old }, data: { version: 2 } });
    expect(must(await accept(p, old, "COURIER")).closed).toBe(false);
    expect(await row(old)).toMatchObject({ status: "PROPOSED", waitingFor: "STORE", days: [] });
  });

  it("um erro do banco no meio desfaz tudo e não leva CPF, nome nem contrato", async () => {
    const p = await pair();
    const { dealId } = await applied(p);
    const before = await row(dealId);
    const fn = `moto_teste_${randomUUID().slice(0, 8)}`;
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await db.$executeRawUnsafe(`CREATE FUNCTION ${fn}() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'falha de teste'; END $$ LANGUAGE plpgsql`);
    await db.$executeRawUnsafe(`CREATE TRIGGER ${fn} BEFORE INSERT ON "CourierDay" FOR EACH ROW EXECUTE FUNCTION ${fn}()`);
    try {
      const e = await accept(p, dealId, "STORE").then(() => null, (x: Error) => x);
      expect(e).toBeInstanceOf(Error);
      const all = `${e!.message} ${e!.stack} ${JSON.stringify(e)} ${JSON.stringify(logged.mock.calls)}`;
      // P0001 = a recusa de teste; o texto que o banco escreve não passa (db-log.ts)
      expect(all).toContain("P0001");
      expect(all).not.toMatch(/52998224725|529\.982|111\.444|João Pereira|Maria Souza|LOJA:|203\.0\.113/);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER ${fn} ON "CourierDay"`);
      await db.$executeRawUnsafe(`DROP FUNCTION ${fn}()`);
      logged.mockRestore();
    }
    expect(await row(dealId)).toEqual(before);
    must(await accept(p, dealId, "STORE"));
  });
});

describe("outro valor no convite", () => {
  it("sobe a versão, passa a vez e só vale uma vez; o primeiro aceite da loja não fecha mais", async () => {
    const p = await pair();
    const { dealId } = must(await invite(p));
    const old = await row(dealId);
    said.length = 0;
    const counter = (more: object = {}) => counterDeal(p.profile.id, dealId, { version: 1, perCents: 800, ...more }, signBy(p.user.id, after(MIN)), after(MIN));
    expect((await counter({ perCents: 600 })).ok).toBe(false);
    expect((await counter({ perCents: 9_999 })).ok).toBe(false);
    must(await counter());
    must(await counter());
    const d = await row(dealId);
    expect(d).toMatchObject({ version: 2, countered: true, waitingFor: "STORE", terms: { perCents: 800, dailyCents: 8000 }, expiresAt: after(DAY + MIN) });
    expect(d.termsHash).not.toBe(old.termsHash);
    expect(d.signatures.map((s) => [s.side, s.version, s.termsHash])).toEqual([["STORE", 1, old.termsHash], ["COURIER", 2, d.termsHash]]);
    expect(said).toEqual([{ kind: "COUNTERED", dealId }]);
    // a versão anterior fica no registro
    expect(await db.courierEvent.findMany({ where: { dealId }, select: { kind: true, data: true } })).toEqual([{ kind: "DEAL_COUNTERED", data: expect.objectContaining({ version: 1, termsHash: old.termsHash }) }]);
    expect((await counter({ version: 2, perCents: 900 })).ok).toBe(false);
    expect(refused(await accept(p, dealId, "COURIER", { version: 1, termsHash: old.termsHash })).code).toBe("STALE");
    expect(refused(await accept(p, dealId, "STORE", { version: 1, termsHash: old.termsHash })).code).toBe("STALE");
    expect(must(await accept(p, dealId, "STORE", { now: after(2 * MIN) })).closed).toBe(true);
    const text = open((await row(dealId)).contractSealed, "contract")!;
    expect(text).toContain("mais R$ 8 por entrega feita");
  });

  it("não vale na candidatura, depois de vencer, nem no convite de outra pessoa", async () => {
    const p = await pair();
    const other = await w.rider();
    const a = await applied(p);
    const c = (profileId: string, userId: string, dealId: string, now = NOW) => counterDeal(profileId, dealId, { version: 1, perCents: 900 }, signBy(userId, now), now);
    expect(refused(await c(p.profile.id, p.user.id, a.dealId)).code).toBe("STALE");
    const { dealId } = must(await invite(p, { days: [dayKey(4)] }));
    expect(refused(await c(other.profile.id, other.user.id, dealId)).code).toBe("NOT_FOUND");
    expect(refused(await c(p.profile.id, p.user.id, dealId, after(DAY))).code).toBe("EXPIRED");
    expect(await row(dealId)).toMatchObject({ version: 1, countered: false });
  });
});

describe("recusar, retirar e desfazer", () => {
  it("cada um só no seu lugar, com a rede desligada também, e nunca um contrato fechado", async () => {
    const p = await pair();
    const a = must(await invite(p)).dealId;
    await w.network("OFF");
    expect(refused(await declineDeal(a, "STORE", NOW)).code).toBe("STALE");
    expect(refused(await withdrawDeal(a, "COURIER", NOW)).code).toBe("STALE");
    must(await declineDeal(a, "COURIER", NOW));
    must(await declineDeal(a, "COURIER", NOW));
    expect(await row(a)).toMatchObject({ status: "DECLINED", cancelledBy: "COURIER" });
    await w.network();
    expect(refused(await accept(p, a, "COURIER")).code).toBe("EXPIRED");
    const b = must(await invite(p)).dealId;
    must(await accept(p, b, "COURIER"));
    expect(refused(await declineDeal(b, "COURIER", NOW)).message).toContain("Desmarcar");
    expect((await withdrawDeal(b, "STORE", NOW)).ok).toBe(false);
    expect((await row(b)).status).toBe("ACCEPTED");
    expect((await declineDeal("nada", "STORE", NOW)).ok).toBe(false);
  });

  it("uma proposta que já foi contrato nunca é reaproveitada", async () => {
    const p = await pair();
    const a = await applied(p);
    must(await accept(p, a.dealId, "STORE"));
    const again = () => applyToJob(p.profile.id, a.code, { starts: [start()] }, signBy(p.user.id, after(5 * MIN)), key(), after(5 * MIN));
    expect(refused(await again()).message).toContain("já tem um combinado");
    must(await undoDeal(a.dealId, "COURIER", after(5 * MIN)));
    const b = must(await again());
    expect(b.dealId).not.toBe(a.dealId);
    expect(refused(await accept(p, a.dealId, "STORE")).code).toBe("EXPIRED");
    expect(await row(a.dealId)).toMatchObject({ status: "CANCELLED", contractHash: expect.any(String) });
  });

  it("desfeito, o contrato com os dados do outro some, e fica anotado quem desfez; a loja desfaz 3 por dia", async () => {
    const p = await pair();
    const closed = async () => {
      const id = must(await invite(p)).dealId;
      must(await accept(p, id, "COURIER"));
      return id;
    };
    // os do motoboy não contam para a loja
    must(await undoDeal(await closed(), "COURIER", after(2 * MIN)));
    for (let n = 0; n < 3; n++) {
      const id = await closed();
      must(await undoDeal(id, "STORE", after(2 * MIN)));
      expect(await row(id)).toMatchObject({ status: "CANCELLED", contractSealed: null, contractHash: expect.any(String) });
      expect(await db.courierEvent.findMany({ where: { dealId: id } })).toMatchObject([{ kind: "UNDONE", storeId: p.store.id, profileId: p.profile.id, data: { by: "STORE" }, createdAt: after(2 * MIN) }]);
    }
    const last = await closed();
    expect(refused(await undoDeal(last, "STORE", after(2 * MIN))).message).toContain("Use Desmarcar");
    expect(await row(last)).toMatchObject({ status: "ACCEPTED", contractSealed: expect.any(String) });
    must(await undoDeal(last, "COURIER", after(2 * MIN)));
  });

  it("aos 14 minutos solta o dia sem registro; aos 16, não; depois de chegar, não", async () => {
    const p = await pair();
    const closed = async () => {
      const id = must(await invite(p)).dealId;
      must(await accept(p, id, "COURIER"));
      return id;
    };
    const a = await closed();
    said.length = 0;
    must(await undoDeal(a, "STORE", after(15 * MIN)));
    must(await undoDeal(a, "STORE", after(15 * MIN)));
    expect(said).toEqual([{ kind: "UNDONE", dealId: a }]);
    expect(await row(a)).toMatchObject({ status: "CANCELLED", cancelledBy: "STORE", days: [{ cancelledAt: after(15 * MIN), cancelledBy: "STORE", cancelKind: "FREE" }] });
    const b = await closed();
    expect(refused(await undoDeal(b, "COURIER", after(17 * MIN))).code).toBe("EXPIRED");
    await db.courierDay.updateMany({ where: { dealId: b }, data: { arrivedAt: after(2 * MIN) } });
    expect(refused(await undoDeal(b, "COURIER", after(3 * MIN))).message).toContain("já chegou");
    expect(await row(b)).toMatchObject({ status: "ACCEPTED", days: [{ cancelledAt: null }] });
  });
});

describe("contato de emergência, seguro e INSS", () => {
  it("guarda o contato cifrado; em branco também vale", async () => {
    const { profile } = await w.rider();
    expect((await saveSafety(profile.id, { contactName: "Ana" })).ok).toBe(false);
    expect((await saveSafety(profile.id, { contactPhone: "18900000009" })).ok).toBe(false);
    must(await saveSafety(profile.id, { contactName: "Ana", contactPhone: "18 90000 0009", insurance: "YES", inss: "NO" }));
    const p = await db.courierProfile.findUniqueOrThrow({ where: { id: profile.id } });
    expect([open(p.emergencySealed, "emergency"), p.insurance, p.inss]).toEqual(["Ana, (18) 90000-0009", "YES", "NO"]);
    must(await saveSafety(profile.id, {}));
    expect(await db.courierProfile.findUniqueOrThrow({ where: { id: profile.id }, select: { emergencySealed: true, insurance: true, inss: true } })).toEqual({ emergencySealed: null, insurance: "UNKNOWN", inss: "UNKNOWN" });
    expect(refused(await saveSafety("nao-existe", {})).code).toBe("NOT_FOUND");
  });

  const ANA = { contactName: "Ana", contactPhone: "(18) 90000-0009" };
  const contactOf = async (id: string) => {
    const p = await db.courierProfile.findUniqueOrThrow({ where: { id } });
    return [open(p.emergencySealed, "emergency"), p.insurance, p.inss];
  };

  it("no Perfil: troca só o contato, só de quem está na conta, e o primeiro aceite continua perguntando o resto", async () => {
    const [a, b] = [await w.rider(), await w.rider()];
    expect(await saveEmergency(a.user.id, { contactName: "Ana" })).toMatchObject({ ok: false, errors: { contactPhone: [expect.any(String)] } });
    expect(await saveEmergency(a.user.id, {})).toMatchObject({ ok: false, errors: { contactName: [expect.any(String)] } });
    must(await saveEmergency(a.user.id, { ...ANA, insurance: "YES", profileId: b.profile.id }));
    expect(await contactOf(a.profile.id)).toEqual(["Ana, (18) 90000-0009", null, null]);
    expect(await contactOf(b.profile.id)).toEqual([null, null, null]);
    expect(JSON.stringify(await db.courierProfile.findUniqueOrThrow({ where: { id: a.profile.id } }))).not.toContain("Ana, ");
    // no primeiro aceite, deixar o contato em branco não apaga o que já estava
    must(await saveSafety(a.profile.id, { insurance: "NO", inss: "YES" }));
    expect(await contactOf(a.profile.id)).toEqual(["Ana, (18) 90000-0009", "NO", "YES"]);
    must(await saveEmergency(a.user.id, null));
    expect(await contactOf(a.profile.id)).toEqual([null, "NO", "YES"]);
    expect(refused(await saveEmergency("nao-existe", ANA)).code).toBe("NOT_FOUND");
  });

  it("trocar o contato não mexe em contrato fechado; o próximo leva o novo", async () => {
    const p = await pair();
    must(await saveSafety(p.profile.id, { ...ANA, insurance: "NO" }));
    const a = must(await invite(p));
    must(await accept(p, a.dealId, "COURIER"));
    const before = await row(a.dealId);
    must(await saveEmergency(p.user.id, { contactName: "Bia", contactPhone: "18 90000 0010" }));
    expect(await row(a.dealId)).toEqual(before);
    expect(open(before.contractSealed, "contract")).toContain("Ana, (18) 90000-0009");
    const b = must(await invite(p, { days: [dayKey(4)] }));
    must(await accept(p, b.dealId, "COURIER"));
    expect(open((await row(b.dealId)).contractSealed, "contract")).toContain("Bia, (18) 90000-0010");
  });

  it("trocar muitas vezes no mesmo dia espera", async () => {
    const { user } = await w.rider();
    for (let i = 0; i < 10; i++) must(await saveEmergency(user.id, ANA));
    expect(refused(await saveEmergency(user.id, ANA)).code).toBe("LIMIT");
  });
});
