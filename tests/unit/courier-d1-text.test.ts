/** Telas do motoboy: frases montadas e nenhuma palavra proibida no código das telas. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { accountText, asksHim, DEAL_OVER, DEAL_TAG, dealOver, dealTag, hourText, momentText, noDayText, openOrdersText, stageTag, trailOf, untilHour } from "@/components/motoboy/text";
import type { DayView } from "@/lib/courier/deal-view";
import { bannedIn, reais } from "@/lib/courier/rules";
import type { DealTerms } from "@/lib/courier/types";

const SP = "America/Sao_Paulo" as const;
const MS = "America/Campo_Grande" as const;
const NOW = "2027-01-09T18:00:00.000Z"; // 15h em SP, 14h em MS
const t = (more: Partial<DealTerms> = {}): DealTerms => ({
  days: [{ start: "2027-01-09T21:00:00.000Z", end: "2027-01-10T02:00:00.000Z" }], tz: SP, pay: "BOTH", dailyCents: 8_000, perCents: 600, minCents: null, farCents: null, bike: "COURIER", fuel: "COURIER", fuelCents: null,
  payWhen: "SAME_DAY", storeBike: null, area: "Rinópolis", lateCents: null, needsBag: false, cardMachine: false, cash: false, cashMaxCents: null, snack: false, note: "", ...more,
}) as DealTerms;

describe("datas no relógio da loja", () => {
  it("hoje, amanhã, ontem e outra data", () => {
    expect(momentText("2027-01-09T21:00:00.000Z", NOW, SP)).toBe("hoje às 18h");
    expect(momentText("2027-01-09T21:30:00.000Z", NOW, MS)).toBe("hoje às 17h30");
    // 1h da manhã seguinte
    expect(momentText("2027-01-10T04:00:00.000Z", NOW, SP)).toBe("amanhã à 1h");
    expect(momentText("2027-01-08T21:00:00.000Z", NOW, SP)).toBe("ontem às 18h");
    expect(momentText("2027-01-20T21:00:00.000Z", NOW, SP)).toBe("20/01 às 18h");
    expect(hourText("2027-01-10T03:00:00.000Z", SP)).toBe("0h");
    expect(["2027-01-10T07:00:00.000Z", "2027-01-10T04:30:00.000Z"].map((x) => untilHour(x, SP))).toEqual(["Até as 4h", "Até a 1h30"]);
  });
});

describe("a conta do dia", () => {
  it("diz de onde veio o número e soma as partes", () => {
    const a = accountText(t(), { app: 9, deliveries: 12, far: 0, extraCents: 0 });
    expect(`${a.count} ${a.sum} = ${reais(a.total)}`).toBe("Pelo app foram 9. Com 3 por fora, são 12. Diária R$ 80 + 12 entregas R$ 72 = R$ 152");
  });
  it("mínimo do dia, gasolina, fora da cidade e extras entram na soma", () => {
    expect(accountText(t({ minCents: 15_000 }), { app: 5, deliveries: 5, far: 0, extraCents: 0 })).toEqual({ count: "5 entregas, todas pelo app.", sum: "Diária R$ 80 + 5 entregas R$ 30 + até o mínimo do dia R$ 40", total: 15_000 });
    expect(accountText(t({ farCents: 1_500, fuel: "STORE", fuelCents: 1_000 }), { app: 1, deliveries: 2, far: 1, extraCents: 500 })).toEqual({
      count: "Pelo app foi 1. Com 1 por fora, são 2.", sum: "Diária R$ 80 + 1 entrega R$ 6 + 1 fora da cidade R$ 15 + gasolina R$ 10 + extras R$ 5", total: 11_600,
    });
    // só entregas fora da cidade: nada de "0 entregas"
    expect(accountText(t({ pay: "DELIVERY", dailyCents: null, farCents: 1_000 }), { app: 2, deliveries: 2, far: 2, extraCents: 500 }).sum).toBe("2 fora da cidade R$ 20 + extras R$ 5");
  });
  it("menos que o app, nada pelo app e diária simples", () => {
    expect(accountText(t(), { app: 9, deliveries: 7, far: 0, extraCents: 0 }).count).toBe("7 entregas. Pelo app foram 9.");
    expect(accountText(t(), { app: 0, deliveries: 1, far: 0, extraCents: 0 }).count).toBe("1 entrega por fora do app.");
    expect(accountText(t({ pay: "DAILY", perCents: null }), { app: 0, deliveries: 0, far: 0, extraCents: 0 })).toEqual({ count: "Nenhuma entrega pelo app.", sum: "", total: 8_000 });
  });
});

const EMPTY: DayView = {
  id: "d", start: "2027-01-09T21:00:00.000Z", end: "2027-01-10T02:00:00.000Z", when: "", stage: "DONE", open: false, goingAt: null, arrivedAt: null, doorOkAt: null, endedAt: null, openOrders: 0, courierGone: false, bike: null, settle: null, pay: null, unpaid: null, noShow: null, cancelled: null,
  replaceAsked: null, can: {} as DayView["can"],
};

describe("o que cada lado fez", () => {
  it("em ordem, com quem fez", () => {
    const rows = trailOf(
      { ...EMPTY, arrivedAt: "2027-01-09T20:50:00.000Z", goingAt: "2027-01-09T15:00:00.000Z", cancelled: { at: "2027-01-09T20:55:00.000Z", by: "STORE", kind: "LATE", reason: "Chuva forte" } as DayView["cancelled"] },
      "Pizzaria X", NOW, SP,
    );
    expect(rows).toEqual([
      { text: "Você disse que vai", at: "hoje às 12h" },
      { text: "Você avisou que chegou", at: "hoje às 17h50" },
      { text: "Pizzaria X desmarcou: chuva forte", at: "hoje às 17h55" },
    ]);
  });
  it("desmarcado com dinheiro a receber não parece encerrado", () => {
    const pay = { cents: 2_000, late: true, dueAt: NOW, paidAt: null, receivedAt: null };
    const day = (o: Partial<DayView>) => ({ ...EMPTY, stage: "CANCELLED" as const, ...o });
    expect(stageTag(day({ pay })).label).toBe("Falta receber");
    expect(stageTag(day({ pay, unpaid: { at: NOW, reply: null } })).label).toBe("Não recebeu");
    expect(stageTag(day({ pay: { ...pay, receivedAt: NOW } })).label).toBe("Desmarcado");
    const deal = { state: "CANCELLED" as const, endedBy: "STORE" as const, kind: "OPEN" as const };
    expect(dealOver(deal, [day({ pay })])).toBe("Este combinado foi desmarcado. Ainda falta receber.");
    expect(dealOver(deal, [day({})])).toBe(DEAL_OVER.CANCELLED);
    expect(dealOver(deal, [day({ cancelled: { at: NOW, by: "STORE", kind: "NOT_SAME_PERSON", reason: "" } as DayView["cancelled"] })])).toBe("A loja disse que quem chegou não era você, e o dia acabou ali. Conte o que houve.");
  });
  it("loja que saiu do Vitraa não 'fechou com outra pessoa'", () => {
    expect(dealOver({ state: "NOT_CHOSEN", endedBy: "STORE", kind: "OPEN" }, [])).toBe("Esta loja saiu do Vitraa. A proposta não vale mais.");
    expect(dealOver({ state: "NOT_CHOSEN", endedBy: null, kind: "OPEN" }, [])).toBe("A loja fechou com outra pessoa desta vez.");
    expect(dealOver({ state: "WITHDRAWN", endedBy: "STORE", kind: "INVITE" }, [])).toBe("A loja retirou o convite.");
    expect(dealOver({ state: "WITHDRAWN", endedBy: "COURIER", kind: "OPEN" }, [])).toBe("Você retirou a proposta.");
    expect(dealOver({ state: "CLOSED", endedBy: null, kind: "OPEN" }, [])).toBeNull();
  });
  it("vaga sem dia para ele diz por quê; entrega aberta aparece com número", () => {
    const d = (free: boolean, busy: boolean) => ({ free, busy });
    expect(noDayText([d(true, true)])).toBe("Você já tem trabalho nesse horário.");
    expect(noDayText([d(false, true)])).toBe("Você já tem trabalho nesse horário.");
    expect(noDayText([d(false, false)])).toBe("Esta vaga já foi preenchida.");
    expect(noDayText([d(false, false), d(true, true)])).toBe("Nenhum destes dias está livre para você.");
    expect(noDayText([d(true, false), d(false, false)])).toBeNull();
    expect([0, 1, 3].map(openOrdersText)).toEqual([null, "Ainda tem 1 entrega aberta. Ela só entra na conta depois de entregue.", "Ainda tem 3 entregas abertas. Elas só entram na conta depois de entregues."]);
  });
  it("não recebido aparece no lugar de falta receber", () => {
    expect(stageTag({ ...EMPTY, stage: "PAY" }).label).toBe("Falta receber");
    expect(stageTag({ ...EMPTY, stage: "PAY", unpaid: { at: NOW, reply: null } }).label).toBe("Não recebeu");
  });
});

/** todo o código das telas do motoboy, sem os comentários (que nunca chegam a ninguém) */
function sources(dir: string): [string, string][] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    if (!/\.tsx?$/.test(name)) return [];
    const code = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    return [[path, code] as [string, string]];
  });
}

describe("as mesmas palavras e cores dos dois lados", () => {
  const settle = (o: object) => ({ version: 1, by: null, sentAt: NOW, agreed: false, ...o }) as DayView["settle"];
  const tag = (o: Partial<DayView>) => { const { label, tone } = stageTag({ ...EMPTY, ...o }); return `${label}, ${tone}`; };
  it("acerto: a etiqueta diz de quem é a vez", () => {
    expect(tag({ stage: "SETTLE", settle: settle({ version: 0 }) })).toBe("Falta o acerto, wait");
    expect(tag({ stage: "SETTLE", settle: settle({ by: "STORE" }), can: { agree: true } as DayView["can"] })).toBe("Confira o acerto, wait");
    expect(tag({ stage: "SETTLE", settle: settle({ by: "COURIER" }) })).toBe("Acerto enviado, plain");
    // entrou entrega depois do envio: ninguém confere, alguém corrige
    expect(tag({ stage: "SETTLE", settle: settle({ by: "COURIER", grew: true }) })).toBe("Corrija o acerto, wait");
    expect(tag({ stage: "SETTLE", settle: settle({ by: "STORE", grew: true }) })).toBe("Corrija o acerto, wait");
  });
  it("não recebeu: vermelho só enquanto a loja não responde", () => {
    expect(tag({ stage: "PAY", unpaid: { at: NOW, reply: null } })).toBe("Não recebeu, bad");
    expect(tag({ stage: "PAY", unpaid: { at: NOW, reply: "PAID" } as DayView["unpaid"] })).toBe("Não recebeu, wait");
  });
  it("chegou, falta marcada e as demais etapas", () => {
    expect(tag({ stage: "ARRIVED" })).toBe("Chegou, wait");
    expect(tag({ stage: "NO_SHOW", noShow: { at: NOW, reply: null, answerUntil: NOW }, can: { answerNoShow: true } as DayView["can"] })).toBe("Falta marcada, wait");
    expect(tag({ stage: "NO_SHOW", noShow: { at: NOW, reply: "CAME", answerUntil: NOW } })).toBe("Falta marcada, plain");
  });
  it("combinado na lista: a etiqueta é a do dia; falta marcada nunca aparece como 'Fechado'", () => {
    const row = (o: object) => dealTag({ state: "CLOSED", next: null, last: null, ...o } as Parameters<typeof dealTag>[0]);
    const day = (o: Partial<DayView>) => ({ ...EMPTY, ...o });
    expect(row({ next: day({ stage: "BOOKED", goingAt: NOW }) }).label).toBe("Você confirmou");
    expect(row({ last: day({ stage: "NO_SHOW" }) })).toEqual({ label: "Falta marcada", tone: "plain" });
    expect(row({ last: day({ stage: "MISSED" }) }).label).toBe("Sem registro");
    expect(row({ state: "DONE", last: day({ stage: "DONE" }) })).toEqual(DEAL_TAG.DONE);
    expect(row({ state: "ANSWER" })).toEqual(DEAL_TAG.ANSWER);
    expect(row({ state: "CANCELLED", next: day({ stage: "CANCELLED", pay: { cents: 1, late: true, dueAt: NOW, paidAt: null, receivedAt: null } }) }).label).toBe("Falta receber");
  });
  it("o que espera um toque dele conta na aba", () => {
    const day = (o: Partial<DayView>) => ({ ...EMPTY, ...o });
    const can = (o: object) => ({ ...o }) as DayView["can"];
    expect(asksHim(null)).toBe(false);
    expect(asksHim(day({ stage: "BOOKED", can: can({ cancel: true }) }))).toBe(false);
    expect(asksHim(day({ stage: "SETTLE", can: can({ agree: true }) }))).toBe(true);
    expect(asksHim(day({ stage: "NO_SHOW", can: can({ answerNoShow: true }) }))).toBe(true);
    const pay = { cents: 1, late: false, dueAt: NOW, paidAt: null, receivedAt: null };
    expect(asksHim(day({ stage: "PAY", pay, can: can({ received: true }) }))).toBe(false);
    expect(asksHim(day({ stage: "PAY", pay: { ...pay, paidAt: NOW }, can: can({ received: true }) }))).toBe(true);
  });
  it("a loja mostra prazo como o motoboy: 'hoje às 18h'", async () => {
    const { dayCard } = await import("@/components/painel/courier/day-data");
    const who = { dealId: "x", profileId: "p", name: "João", photo: null, phone: null };
    const d = { ...EMPTY, stage: "NO_SHOW" as const, pay: { cents: 1, late: false, dueAt: "2027-01-10T02:59:59.999Z", paidAt: null, receivedAt: null }, noShow: { at: NOW, reply: null, answerUntil: "2027-01-11T18:30:00.000Z" } } as DayView;
    expect(dayCard(d, who, new Date(NOW), SP).dates).toEqual({ due: "hoje", noShowUntil: "11/01 às 15h30" });
  });
  it("o app é 'o Vitraa' em toda tela da rede", () => {
    const all = ["src/app/(site)/motoboys", "src/app/(site)/m", "src/components/motoboy", "src/app/painel/motoboys", "src/components/painel/courier", "src/app/admin/motoboys", "src/components/admin/courier", "src/lib/courier"].flatMap(sources);
    expect(all.filter(([, code]) => /\b(A|a|da|na|pela|Da|Na|Pela) Vitraa/.test(code)).map(([p]) => p)).toEqual([]);
  });
});

describe("palavras", () => {
  const files = ["src/app/(site)/motoboys", "src/app/(site)/m", "src/components/motoboy"].flatMap(sources);
  it("nenhuma palavra proibida nas telas", () => {
    expect(files.length).toBeGreaterThan(10);
    expect(files.map(([path, code]) => [path, bannedIn(code)]).filter(([, bad]) => bad.length)).toEqual([]);
    expect(bannedIn([...Object.values(DEAL_TAG).map((x) => x.label), ...Object.values(DEAL_OVER)].join(" "))).toEqual([]);
  });
  it("nenhum emoji: os ícones são os do app", () => {
    expect(files.filter(([, code]) => /\p{Extended_Pictographic}/u.test(code)).map(([p]) => p)).toEqual([]);
  });
});
