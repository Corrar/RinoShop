import { describe, expect, it } from "vitest";
import {
  BANNED_WORDS, COURIER_RULES, bannedIn, cnhValidOn, countProblem, courierView, dayTotal, dueAt, employmentNotice, fullYears, missingOf, missingText, openAsks, sawMissing,
  noteProblem, priceExample, screenOne, termsSummary,
} from "@/lib/courier/rules";
import * as rules from "@/lib/courier/rules";
import { jobFormSchema, jobTermsFrom, parseDealTerms, parseJobTerms, toDealTerms } from "@/lib/courier/terms";
import type { DealTerms, JobTerms } from "@/lib/courier/types";

const SP = "America/Sao_Paulo", MS = "America/Campo_Grande";
/** meio-dia em Rinópolis */
const NOW = new Date("2027-01-05T15:00:00Z");
const ok = { birth: "1995-03-10", catA: true, twoYears: true, ear: true, expires: "2029-08-01", citySlug: "rinopolis" };
const terms = (more: Partial<DealTerms> = {}): DealTerms => ({
  v: 1, tz: SP, days: [{ start: "2027-01-09T21:00:00.000Z", end: "2027-01-10T02:00:00.000Z" }], pay: "BOTH",
  dailyCents: 8000, perCents: 600, farCents: null, minCents: null, fuel: "COURIER", fuelCents: null, payWhen: "SAME_DAY", bike: "COURIER", storeBike: null,
  area: "Rinópolis", lateCents: null, needsBag: false, cardMachine: false, cash: false, cashMaxCents: null, snack: false, note: "", ...more,
});
const count = (deliveries: number, far = 0, extraCents = 0) => ({ deliveries, far, extraCents });

describe("tela 1: pode trabalhar?", () => {
  const LAW = "A lei pede 21 anos ou mais e CNH A há pelo menos 2 anos. Ainda não dá para continuar. Não guardamos seus dados.";

  it("21 anos no dia do aniversário passa; na véspera, não", () => {
    expect(screenOne({ ...ok, birth: "2006-01-05" }, NOW).ok).toBe(true);
    expect(screenOne({ ...ok, birth: "2006-01-06" }, NOW)).toMatchObject({ ok: false, message: LAW });
  });

  it("o dia é o da cidade: 23h30 em Três Lagoas ainda é a véspera", () => {
    const late = new Date("2027-01-06T03:30:00Z"); // 00h30 em Rinópolis, 23h30 do dia 5 em Três Lagoas
    expect(screenOne({ ...ok, birth: "2006-01-06" }, late).ok).toBe(true);
    expect(screenOne({ ...ok, birth: "2006-01-06", citySlug: "tres-lagoas" }, late).ok).toBe(false);
    expect(screenOne({ ...ok, expires: "2027-01-05", citySlug: "tres-lagoas" }, late).ok).toBe(true);
    expect(screenOne({ ...ok, expires: "2027-01-05" }, late).ok).toBe(false);
  });

  it("quem nasceu em 29/02 faz aniversário em 1º de março no ano sem o dia", () => {
    expect(fullYears("2004-02-29", "2025-02-28")).toBe(20);
    expect(fullYears("2004-02-29", "2025-03-01")).toBe(21);
    expect(fullYears("2004-02-29", "2028-02-29")).toBe(24);
  });

  it("curso, placa vermelha e vistoria nunca bloqueiam, em SP e em MS", () => {
    for (const citySlug of ["rinopolis", "piacatu", "tres-lagoas"]) expect(screenOne({ ...ok, citySlug }, NOW).ok).toBe(true);
    for (const uf of ["SP", "MS"] as const) expect(COURIER_RULES[uf]).toEqual({ minAge: 21, yearsA: 2, ear: "BLOCK", course: "SHOW", redPlate: "SHOW", inspection: "SHOW" });
  });

  it("sem categoria, sem tempo, sem EAR e CNH vencida param aqui", () => {
    expect(screenOne({ ...ok, catA: false }, NOW)).toMatchObject({ ok: false, message: LAW });
    expect(screenOne({ ...ok, twoYears: false }, NOW)).toMatchObject({ ok: false, message: LAW });
    expect(screenOne({ ...ok, ear: false }, NOW)).toMatchObject({ ok: false, message: "Falta a observação EAR na sua CNH. Peça a inclusão no Detran e volte aqui." });
    expect(screenOne({ ...ok, expires: "2027-01-04" }, NOW).ok).toBe(false);
    expect(screenOne({ ...ok, expires: "2027-01-05" }, NOW).ok).toBe(true);
  });

  it("data que não existe e cidade desconhecida mostram o campo", () => {
    for (const birth of ["", "2001-02-30", "1880-01-01", "2030-01-01", "10/03/1995"]) expect(screenOne({ ...ok, birth }, NOW)).toMatchObject({ ok: false, errors: { birth: [expect.any(String)] } });
    for (const expires of ["", "2029-13-01", "3029-01-01"]) expect(screenOne({ ...ok, expires }, NOW)).toMatchObject({ ok: false, errors: { expires: [expect.any(String)] } });
    expect(screenOne({ ...ok, citySlug: "tupa" }, NOW)).toMatchObject({ ok: false, errors: { citySlug: [expect.any(String)] } });
  });
});

describe("validade da CNH", () => {
  const expires = new Date("2027-01-10T00:00:00Z"); // coluna de data: meia-noite UTC
  it("vale até o fim do último dia, no relógio da cidade", () => {
    expect(cnhValidOn(expires, new Date("2027-01-11T02:59:00Z"), SP)).toBe(true); // 23h59 do dia 10
    expect(cnhValidOn(expires, new Date("2027-01-11T03:00:00Z"), SP)).toBe(false);
    expect(cnhValidOn(expires, new Date("2027-01-11T03:30:00Z"), MS)).toBe(true); // 23h30 em Três Lagoas
    expect(cnhValidOn(expires, new Date("2027-01-11T04:00:00Z"), MS)).toBe(false);
    expect(cnhValidOn(null, NOW, SP)).toBe(false);
  });
});

describe("o que falta", () => {
  it("valor nunca visto conta como não sabe", () => {
    expect(missingOf({}, { hasBike: true, bike: "COURIER" })).toEqual(["course", "redPlate", "inspection"]);
    expect(missingOf({ course: "DECLARED", redPlate: "NO", inspection: "CHECKED" }, { hasBike: true, bike: "COURIER" })).toEqual(["redPlate"]);
  });
  it("com a moto da loja, ou sem moto, placa vermelha e vistoria não são dele", () => {
    expect(missingOf({}, { hasBike: true, bike: "STORE" })).toEqual(["course"]);
    expect(missingOf({}, { hasBike: false, bike: "ANY" })).toEqual(["course"]);
    expect(missingOf({}, { hasBike: true, bike: "ANY" })).toEqual(["course", "redPlate", "inspection"]);
  });
  it("vira a lista da tela", () => {
    expect(missingText({ course: "NO", redPlate: "NO" }, ["course", "redPlate"])).toBe("Falta: curso de motofrete, placa vermelha.");
    // "não sei" não é "não tem": a frase separa, e a loja vê os dois
    expect(missingText({ course: "NO", redPlate: "UNKNOWN" }, ["course", "redPlate", "inspection"])).toBe("Falta: curso de motofrete. Não informou: placa vermelha, vistoria.");
    expect(missingText({}, ["course"])).toBe("Não informou: curso de motofrete.");
    expect(missingText({}, [])).toBe("");
    expect(sawMissing("Falta: vistoria. Não informou: placa vermelha.")).toBe("Vi que falta: vistoria. Não informou: placa vermelha.");
    expect(sawMissing("Não informou: vistoria.")).toBe("Vi que ele não informou: vistoria.");
  });
  it("correção: o arquivo mandado de novo sai do recado; o resto continua", () => {
    const [cnh, both, typed] = [{ text: "CNH escura.", files: ["CNH" as const] }, { text: "CNH vencida.", files: ["CNH" as const, "CNH_BACK" as const] }, { text: "O nome não bate.", files: [] }];
    expect(openAsks([cnh, typed], ["SELFIE"])).toEqual([cnh, typed]);
    expect(openAsks([cnh, typed], ["SELFIE", "CNH"])).toEqual([typed]);
    // a CNH nova basta: o verso não é obrigatório
    expect(openAsks([both], ["CNH"])).toEqual([]);
    expect(openAsks([both], ["CNH_BACK"])).toEqual([both]);
    expect(openAsks([{ text: "Mande as duas.", files: ["SELFIE", "PHOTO"] }], ["PHOTO"])).toHaveLength(1);
  });
});

describe("conta do dia", () => {
  it("as três formas de pagar", () => {
    expect(dayTotal(terms({ pay: "DELIVERY", dailyCents: null }), count(12))).toBe(7200);
    expect(dayTotal(terms({ pay: "DAILY", perCents: null }), count(12))).toBe(8000);
    expect(dayTotal(terms(), count(12))).toBe(15200); // 80 + 12 × 6 = 152
    expect(dayTotal(terms(), count(0))).toBe(8000);
  });
  it("o mínimo completa, mas não vale na diária simples", () => {
    expect(dayTotal(terms({ minCents: 10000 }), count(1))).toBe(10000);
    expect(dayTotal(terms({ minCents: 10000 }), count(12))).toBe(15200);
    expect(dayTotal(terms({ pay: "DAILY", perCents: null, minCents: 10000 }), count(1))).toBe(8000);
  });
  it("gasolina e extras entram depois do mínimo", () => {
    expect(dayTotal(terms({ minCents: 10000, fuel: "STORE", fuelCents: 1500 }), count(1, 0, 500))).toBe(12000);
    // a ajuda é para a moto dele: na da loja, a loja já paga a gasolina
    expect(dayTotal(terms({ bike: "STORE", fuel: "STORE", fuelCents: 1500 }), count(12))).toBe(15200);
  });
  it("a entrega de fora fica no lugar do valor normal", () => {
    // 12 no total, 2 delas fora da cidade
    expect(dayTotal(terms({ farCents: 1000 }), count(12, 2))).toBe(8000 + 10 * 600 + 2 * 1000);
    expect(dayTotal(terms(), count(12, 2))).toBe(15200); // sem valor de fora combinado, vale o normal
  });
  it("conta impossível é recusada, nunca paga errado", () => {
    expect(countProblem(count(12, 2, 500))).toBeNull();
    for (const wrong of [count(-1), count(1.5), count(2, 3), count(1, -1), count(1, 0, -1), count(1, 0, 50_001), count(1000), count(Number.NaN)]) {
      expect(countProblem(wrong)).toEqual(expect.any(String));
      expect(() => dayTotal(terms(), wrong)).toThrow();
    }
  });
});

describe("textos do combinado", () => {
  const job = (more: Partial<JobTerms> = {}) => ({ ...terms(), ...more }) as JobTerms;
  it("exemplo da conta", () => {
    expect(priceExample(job())).toBe("Com 12 entregas, o motoboy recebe R$ 152 (R$ 80 da diária + R$ 72 das entregas).");
    expect(priceExample(job({ pay: "DELIVERY", dailyCents: null, perCents: 650 }))).toBe("Com 12 entregas, o motoboy recebe R$ 78.");
    expect(priceExample(job({ pay: "DELIVERY", dailyCents: null, perCents: 650 }), 1)).toBe("Com 1 entrega, o motoboy recebe R$ 6,50.");
    expect(priceExample(job({ pay: "DAILY", perCents: null }))).toBe("O motoboy recebe R$ 80 no dia, com qualquer número de entregas.");
    expect(priceExample(job({ pay: "DELIVERY", dailyCents: null, minCents: 10000, fuel: "STORE", fuelCents: 1000 }))).toBe(
      "Com 12 entregas, o motoboy recebe R$ 110 (R$ 72 das entregas + R$ 28 para chegar ao mínimo do dia + R$ 10 de gasolina).",
    );
    // valores ainda vazios: nada para mostrar
    expect(priceExample(job({ dailyCents: null }))).toBe("");
  });
  it("resumo", () => {
    expect(termsSummary(job())).toEqual({ when: "sábado, 09/01, das 18h às 23h", pay: "R$ 80 a diária + R$ 6 por entrega", bike: "do motoboy", fuel: "por conta do motoboy", payWhen: "no fim do dia" });
    const two = job({
      tz: MS, bike: "ANY", payWhen: "WEEK", minCents: 10000, farCents: 1250, fuel: "STORE", fuelCents: 1000,
      days: [{ start: "2027-01-08T22:30:00.000Z", end: "2027-01-09T05:00:00.000Z" }, { start: "2027-01-09T22:30:00.000Z", end: "2027-01-10T05:00:00.000Z" }],
    });
    expect(termsSummary(two)).toEqual({
      when: "sexta, 08/01, e sábado, 09/01, das 18h30 à 1h", pay: "R$ 80 a diária + R$ 6 por entrega (R$ 12,50 fora da cidade), mínimo de R$ 100 no dia",
      bike: "do motoboy ou da loja", fuel: "por conta do motoboy, com ajuda de R$ 10 por dia", payWhen: "em até 7 dias",
    });
    const mixed = job({ days: [...job().days, { start: "2027-01-10T15:00:00.000Z", end: "2027-01-10T18:00:00.000Z" }] });
    expect(termsSummary(mixed).when).toBe("sábado, 09/01, das 18h às 23h; domingo, 10/01, das 12h às 15h");
    expect(termsSummary(job({ bike: "STORE" }))).toMatchObject({ bike: "da loja", fuel: "por conta da loja" });
  });
  it("prazo de pagamento, no dia da cidade", () => {
    const end = new Date("2027-01-10T02:00:00Z"); // 23h do dia 9 em SP, 22h em MS
    expect(dueAt(end, "SAME_DAY", SP).toISOString()).toBe("2027-01-10T02:59:59.999Z");
    expect(dueAt(end, "SAME_DAY", MS).toISOString()).toBe("2027-01-10T03:59:59.999Z");
    expect(dueAt(end, "NEXT_DAY", SP).toISOString()).toBe("2027-01-11T02:59:59.999Z");
    expect(dueAt(end, "WEEK", SP).toISOString()).toBe("2027-01-17T02:59:59.999Z");
  });
});

describe("observação", () => {
  it("meta, prêmio e bônus por entrega são recusados, com ou sem acento", () => {
    for (const note of ["Meta de 20 entregas", "pago BÔNUS POR ENTREGA", "bonus a cada 10 entregas", "tem prêmio no fim", "PREMIO para o melhor", "premiação", "metas da casa"])
      expect(noteProblem(note), note).toContain("lei");
  });
  it("texto comum passa", () => {
    for (const note of ["", "metade do pedido é para fora", "Levar troco", "Entrar pelos fundos", "metal pesado não"]) expect(noteProblem(note), note).toBeNull();
    expect(noteProblem("a".repeat(200))).toBeNull();
    expect(noteProblem("a".repeat(201))).toContain("200");
  });
});

describe("situação do cadastro", () => {
  const p = { status: "APPROVED" as const, statusReason: "", statusUntil: null, cnhExpires: new Date("2029-08-01T00:00:00Z"), checkedAt: new Date("2027-01-12T15:00:00Z"), citySlug: "rinopolis" };
  const later = new Date("2027-01-20T15:00:00Z");
  it("só quem está na rede com CNH válida aceita trabalho", () => {
    expect(courierView(p, later)).toEqual({ key: "APPROVED", title: "Na rede", text: "Pronto. Documentos conferidos em 12/01/2027.", canAccept: true });
    expect(courierView({ ...p, status: "DRAFT" }, later)).toMatchObject({ text: "Falta terminar seu cadastro. Continue de onde parou.", canAccept: false });
    expect(courierView({ ...p, status: "PENDING" }, later)).toMatchObject({ text: "Uma pessoa do Vitraa vai conferir. A resposta sai em até 3 dias.", canAccept: false });
    expect(courierView({ ...p, status: "FIX", statusReason: "Não deu para ler a validade da CNH. Mande outra, sem reflexo." }, later)).toMatchObject({ text: "Não deu para ler a validade da CNH. Mande outra, sem reflexo.", canAccept: false });
    expect(courierView({ ...p, status: "REJECTED", statusReason: "documento ilegível" }, later)).toMatchObject({ text: "Não deu para aprovar agora. Motivo: documento ilegível. Peça nova análise em até 15 dias.", canAccept: false });
    expect(courierView({ ...p, status: "REMOVED", statusReason: "fraude" }, later)).toMatchObject({ key: "REMOVED", canAccept: false });
  });
  it("CNH vencida aparece pela data, sem rotina", () => {
    expect(courierView({ ...p, cnhExpires: new Date("2027-01-20T00:00:00Z") }, later).canAccept).toBe(true);
    expect(courierView({ ...p, cnhExpires: new Date("2027-01-19T00:00:00Z") }, later)).toMatchObject({ key: "CNH_EXPIRED", text: "Sua CNH venceu. Mande a nova para voltar.", canAccept: false });
    expect(courierView({ ...p, cnhExpires: null }, later).canAccept).toBe(false);
  });
  it("a pausa automática acaba sozinha na hora marcada", () => {
    const paused = { ...p, status: "PAUSED" as const, statusReason: "furto", statusUntil: new Date("2027-01-21T15:00:00Z") };
    expect(courierView(paused, later)).toMatchObject({ key: "PAUSED", text: "Recebemos um relato grave: furto. Isso não é decisão final. Conte o seu lado.", canAccept: false });
    expect(courierView(paused, new Date("2027-01-21T14:59:00Z")).canAccept).toBe(false);
    expect(courierView(paused, new Date("2027-01-21T15:00:00Z"))).toMatchObject({ key: "APPROVED", canAccept: true });
    // sem data, só o dono do Vitraa encerra
    expect(courierView({ ...paused, statusUntil: null }, new Date("2028-01-01T00:00:00Z")).canAccept).toBe(false);
  });
});

describe("aviso de emprego", () => {
  const day = (n: number, h = 21) => new Date(Date.UTC(2027, 0, n, h));
  const TEXT = "Vocês combinaram 8 dias no último mês. Trabalho frequente, com horário fixo e ordens, pode ser emprego, mesmo com contrato. Fale com seu contador sobre registro.";
  it("8 dias em 30, sim; 7, ou 8 em 31, não", () => {
    const now = day(31, 23);
    expect(employmentNotice([2, 5, 8, 11, 14, 17, 20].map((n) => day(n)), now)).toBeNull();
    expect(employmentNotice([2, 5, 8, 11, 14, 17, 20, 31].map((n) => day(n)), now)).toBe(TEXT); // 2 a 31 = 30 dias
    expect(employmentNotice([1, 5, 8, 11, 14, 17, 20, 31].map((n) => day(n)), now)).toBeNull(); // 1 a 31 = 31 dias
  });
  it("dois horários no mesmo dia contam um dia, a ordem não importa e dias futuros contam", () => {
    const now = day(1, 12);
    expect(employmentNotice([2, 2, 3, 4, 5, 6, 7, 8].map((n, i) => day(n, 12 + i)), now)).toBeNull();
    expect(employmentNotice([9, 2, 3, 4, 5, 6, 7, 8].map((n) => day(n)), now)).toBe(TEXT);
    expect(employmentNotice([10, 9, 2, 3, 4, 5, 6, 7, 8].map((n) => day(n)), now)).toContain("9 dias");
  });
  it("o que passou há mais de 30 dias não avisa de novo", () => {
    expect(employmentNotice([2, 3, 4, 5, 6, 7, 8, 9].map((n) => day(n)), new Date("2027-06-01T12:00:00Z"))).toBeNull();
  });
});

describe("formulário da vaga", () => {
  const store = { city: "Três Lagoas", state: "MS" };
  const form = { days: ["2027-01-09"], from: "18:00", to: "01:00", pay: "BOTH", daily: "80", per: "6,50", bike: "COURIER", fuel: "COURIER", payWhen: "SAME_DAY" };
  const make = (more: Record<string, unknown> = {}, now = NOW) => {
    const f = jobFormSchema.safeParse({ ...form, ...more });
    return f.success ? jobTermsFrom(f.data, store, now) : { ok: false as const, message: "", errors: f.error.flatten().fieldErrors as Record<string, string[]> };
  };
  const good = (more: Record<string, unknown> = {}) => {
    const r = make(more);
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.terms;
  };
  const wrong = (more: Record<string, unknown>, now?: Date) => {
    const r = make(more, now);
    return r.ok ? null : Object.keys(r.errors ?? {});
  };

  it("vira termos com horas do relógio da loja, e a leitura devolve o mesmo", () => {
    const t = good();
    expect(t).toMatchObject({ v: 1, tz: MS, dailyCents: 8000, perCents: 650, area: "Três Lagoas", days: [{ start: "2027-01-09T22:00:00.000Z", end: "2027-01-10T05:00:00.000Z" }] });
    expect(parseJobTerms(JSON.parse(JSON.stringify(t)))).toEqual(t);
  });
  it("limites de valor", () => {
    expect(wrong({ daily: "19,99" })).toEqual(["daily"]);
    expect(wrong({ daily: "500,01" })).toEqual(["daily"]);
    expect(wrong({ per: "1,99" })).toEqual(["per"]);
    expect(wrong({ per: "50,01" })).toEqual(["per"]);
    expect(wrong({ min: "500,01" })).toEqual(["min"]);
    expect(wrong({ daily: "abc" })).toEqual(["daily"]);
    expect(wrong({ daily: "" })).toEqual(["daily"]);
    expect(good({ daily: "20", per: "50", min: "500", late: "0" })).toMatchObject({ dailyCents: 2000, perCents: 5000, minCents: 50000, lateCents: null });
  });
  it("campo que não vale para a forma escolhida some", () => {
    expect(good({ pay: "DAILY", min: "100", far: "10" })).toMatchObject({ perCents: null, minCents: null, farCents: null });
    expect(good({ pay: "DELIVERY" })).toMatchObject({ dailyCents: null, perCents: 650 });
    expect(good({ cashMax: "50" })).toMatchObject({ cash: false, cashMaxCents: null });
    expect(good({ fuelHelp: "10" })).toMatchObject({ fuel: "COURIER", fuelCents: null });
  });
  it("o que depende de outra resposta é cobrado", () => {
    expect(wrong({ cash: "on" })).toEqual(["cashMax"]);
    expect(wrong({ fuel: "STORE" })).toEqual(["fuelHelp"]);
    expect(wrong({ bike: "STORE" })).toEqual(["storeModel", "storePlate"]);
    expect(wrong({ note: "meta de 20" })).toEqual(["note"]);
  });
  it("datas e horário", () => {
    expect(wrong({ days: [] })).toEqual(["days"]);
    expect(wrong({ days: Array.from({ length: 15 }, (_, i) => `2027-01-${10 + i}`) })).toEqual(["days"]);
    expect(wrong({ days: ["2027-01-04"] })).toEqual(["days"]);
    expect(wrong({ days: ["2027-02-05"] })).toEqual(["days"]); // 31 dias à frente
    expect(wrong({ days: ["2027-02-04"] })).toBeNull();
    expect(wrong({ days: ["2027-02-30"] })).toEqual(["days"]);
    expect(wrong({ from: "18:00", to: "19:59" })).toEqual(["to"]);
    expect(wrong({ from: "10:00", to: "22:01" })).toEqual(["to"]);
    expect(wrong({ from: "10:00", to: "22:00" })).toBeNull();
    expect(wrong({ days: ["2027-01-05"], from: "10:59", to: "14:00" })).toEqual(["from"]); // agora são 11h em Três Lagoas
    expect(good({ days: ["2027-01-10", "2027-01-09", "2027-01-09"] }).days.map((d) => d.start.slice(0, 10))).toEqual(["2027-01-09", "2027-01-10"]);
    // 18h às 6h de um dia e 5h às 9h do outro se cruzariam: com o mesmo horário para todos, 12 h é o teto e nunca se cruza
    expect(good({ days: ["2027-01-09", "2027-01-10"], from: "18:00", to: "06:00" }).days).toHaveLength(2);
  });
  it("moto da loja e tanto faz", () => {
    const bike = { storeModel: "Honda CG 160", storePlate: "abc-1d23", storeDocOk: "YES", storeRedPlate: "NO", storeInspection: "UNKNOWN", storeInsurance: "NO" };
    const any = good({ bike: "ANY", fuel: "STORE", fuelHelp: "10", ...bike });
    expect(any.storeBike).toEqual({ model: "Honda CG 160", plate: "ABC1D23", docOk: "YES", redPlate: "NO", inspection: "UNKNOWN", insurance: "NO" });
    // sem resposta não vira "não" no contrato
    expect(good({ bike: "ANY", ...bike, storeDocOk: undefined }).storeBike!.docOk).toBe("UNKNOWN");
    expect(toDealTerms(any, "COURIER")).toMatchObject({ bike: "COURIER", storeBike: null, fuel: "STORE", fuelCents: 1000 });
    expect(toDealTerms(any, "STORE")).toMatchObject({ bike: "STORE", fuel: "STORE", fuelCents: null, storeBike: { plate: "ABC1D23" } });
    expect(parseDealTerms(toDealTerms(any, "STORE"))).toEqual(toDealTerms(any, "STORE"));
    expect(toDealTerms(any, "STORE", [any.days[0]]).days).toEqual([any.days[0]]);
    expect(() => toDealTerms(good(), "STORE")).toThrow();
  });
  it("termos guardados que não fecham são recusados, sem repetir o conteúdo", () => {
    const t = good();
    const bad: unknown[] = [null, {}, { ...t, v: 2 }, { ...t, perCents: 6.5 }, { ...t, perCents: null }, { ...t, extra: 1 }, { ...t, days: [] }, { ...t, days: [{ start: t.days[0].end, end: t.days[0].start }] }, { ...t, note: "segredo", tz: "UTC" }];
    for (const b of bad) {
      expect(() => parseJobTerms(b)).toThrow(/Termos/);
      try { parseJobTerms(b); } catch (e) { expect((e as Error).message).not.toContain("segredo"); }
    }
    expect(() => parseDealTerms({ ...t, bike: "ANY" })).toThrow(/Termos/);
  });
});

describe("palavras proibidas", () => {
  it("acha com acento, maiúscula, feminino e plural", () => {
    expect(bannedIn("Motoboy VERIFICADO e sem vinculo")).toEqual(["verificado", "sem vínculo"]);
    expect(bannedIn("entregas garantidas")).toEqual(["garantido"]);
    expect(bannedIn("Documentos conferidos. Isso não garante. A escalada.")).toEqual([]);
  });
  it("nenhum texto que sai de rules.ts usa uma delas", () => {
    const texts: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") texts.push(v);
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    for (const [name, value] of Object.entries(rules)) if (name !== "BANNED_WORDS") walk(value);
    const p = { statusReason: "motivo", statusUntil: NOW, cnhExpires: NOW, checkedAt: NOW };
    for (const status of ["DRAFT", "PENDING", "FIX", "APPROVED", "REJECTED", "PAUSED", "REMOVED"] as const)
      for (const now of [new Date(0), NOW, new Date("2030-01-01")]) for (const statusReason of ["", "motivo"]) walk(courierView({ ...p, status, statusReason }, now));
    for (const more of [{ birth: "x" }, { birth: "2020-01-01" }, { ear: false }, { expires: "x" }, { expires: "2020-01-01" }, { citySlug: "x" }]) walk(screenOne({ ...ok, ...more }, NOW));
    for (const c of [count(-1), count(1, 2), count(1, 0, 60_000)]) walk(countProblem(c));
    walk([noteProblem("meta"), noteProblem("a".repeat(300)), employmentNotice(Array.from({ length: 9 }, (_, i) => new Date(NOW.getTime() + i * 86_400_000)), NOW)]);
    for (const bike of ["COURIER", "STORE", "ANY"] as const) for (const pay of ["DELIVERY", "DAILY", "BOTH"] as const) walk([termsSummary({ ...terms(), bike, pay }), priceExample({ ...terms(), bike, pay })]);
    expect(texts.length).toBeGreaterThan(60);
    for (const t of texts) expect(bannedIn(t), t).toEqual([]);
    expect(BANNED_WORDS).toHaveLength(11);
  });
});
