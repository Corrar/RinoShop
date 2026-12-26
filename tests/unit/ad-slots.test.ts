import { describe, expect, it } from "vitest";
import { AD_MAX_DAYS, adBlocked, adCouponIssue, adPlaceName, adPlaces, firstAdOffer, fullestPlace, lastDay, nextFreeStart, parseDays, remainingSlots } from "@/lib/ad-slots";
import { date } from "@/lib/format";

const DAY = 86_400_000;
const d0 = new Date("2026-12-20T03:00:00Z"); // 00:00 em Rinópolis
const at = (day: number) => new Date(d0.getTime() + day * DAY);
const span = (from: number, to: number) => ({ startsAt: at(from), endsAt: at(to) });

describe("remainingSlots: vagas livres no pior dia do período", () => {
  it("sem nada marcado: todas as vagas", () => expect(remainingSlots([], 3, at(0), at(7))).toBe(3));
  it("conta o dia mais cheio do período", () => {
    const busy = [span(0, 3), span(2, 5), span(2, 4)];
    expect(remainingSlots(busy, 3, at(0), at(7))).toBe(0);
    expect(remainingSlots(busy, 3, at(5), at(7))).toBe(3);
    expect(remainingSlots(busy, 3, at(0), at(2))).toBe(2);
  });
  it("destaque que acaba quando o outro começa usa a mesma vaga, mesmo contando a partir das 11h", () => {
    const eleven = new Date(d0.getTime() + 11 * 3_600_000);
    expect(remainingSlots([span(0, 3), span(3, 6)], 2, eleven, at(6))).toBe(1);
    // os dois ao mesmo tempo por algumas horas contam, mesmo no meio do período
    expect(remainingSlots([span(0, 3), { startsAt: new Date(at(3).getTime() - 3_600_000), endsAt: at(6) }], 2, eleven, at(6))).toBe(0);
  });
  it("nunca fica negativo", () => expect(remainingSlots([span(0, 2), span(0, 2)], 1, at(0), at(1))).toBe(0));
});

describe("nextFreeStart: primeira data com vaga para todos os dias", () => {
  it("hoje livre: hoje", () => expect(nextFreeStart([], 1, at(0), 7, 90)).toEqual(at(0)));
  it("pula até o fim do destaque que ocupa a única vaga", () =>
    expect(nextFreeStart([span(0, 5)], 1, at(0), 3, 90)).toEqual(at(5)));
  it("acha a brecha que cabe o período inteiro", () =>
    // vaga livre nos dias 3-4, mas 3 dias só cabem a partir do dia 8
    expect(nextFreeStart([span(0, 3), span(5, 8)], 1, at(0), 3, 90)).toEqual(at(8)));
  it("brecha do tamanho certo serve", () => expect(nextFreeStart([span(0, 3), span(5, 8)], 1, at(0), 2, 90)).toEqual(at(3)));
  it("lotado até o limite de agendamento: nenhuma", () => expect(nextFreeStart([span(0, 200)], 1, at(0), 3, 90)).toBeNull());
});

describe("vagas à venda: nunca mais do que o app mostra", () => {
  it("o admin pôs 20, mas a página da categoria mostra 2 e o Início mostra 8", () => {
    expect(adPlaces({ type: "CATEGORY_TOP", maxActive: 20 })).toBe(2);
    expect(adPlaces({ type: "HOME_HERO", maxActive: 20 })).toBe(8);
    expect(adPlaces({ type: "HOME_FEATURED", maxActive: 20 })).toBe(8);
  });
  it("menos do que o app mostra: vale o número do admin; a busca mostra todos os vendidos", () => {
    expect(adPlaces({ type: "HOME_HERO", maxActive: 5 })).toBe(5);
    expect(adPlaces({ type: "SEARCH_TOP", maxActive: 12 })).toBe(12);
  });
});

describe("lugar mais cheio agora (admin)", () => {
  const store = (city: string, categoryId = "pizza") => ({ city, state: "SP", categoryId });
  it("soma por cidade, sem ligar para a caixa das letras", () => {
    const r = fullestPlace("HOME_HERO", [store("Piacatu"), store("Rinópolis"), store("rinópolis", "pet")]);
    expect(r).toMatchObject({ used: 2, store: { city: "Rinópolis" } });
  });
  it("no topo da categoria, cada categoria da cidade tem as vagas dela", () => {
    expect(fullestPlace("CATEGORY_TOP", [store("Rinópolis"), store("Rinópolis", "pet")])?.used).toBe(1);
    expect(fullestPlace("CATEGORY_TOP", [store("Rinópolis"), store("Rinópolis", "pet"), store("Rinópolis", "pet")])).toMatchObject({ used: 2, store: { categoryId: "pet" } });
  });
  it("nada no ar", () => expect(fullestPlace("HOME_HERO", [])).toBeNull());
  it("diz que lugar é", () => {
    const place = { city: "Rinópolis", category: { name: "Pizzarias" } };
    expect(adPlaceName("SEARCH_TOP", place)).toBe("Rinópolis");
    expect(adPlaceName("CATEGORY_TOP", place)).toBe("Pizzarias em Rinópolis");
  });
});

describe("dias digitados no assistente", () => {
  it("campo vazio, zero ou texto ainda não é um número de dias (dá tempo de digitar outro)", () => {
    for (const text of ["", "0", "-3", "abc"]) expect(parseDays(text)).toBeNull();
  });
  it("10 são 10 dias", () => {
    expect(parseDays("1")).toBe(1);
    expect(parseDays("10")).toBe(10);
    expect(parseDays("7.5")).toBe(7);
  });
  it("acima do máximo por compra vale o máximo", () => {
    expect(AD_MAX_DAYS).toBe(60);
    expect(parseDays("110")).toBe(60);
  });
});

describe("último dia do anúncio", () => {
  it("3 dias a partir de 10 de dezembro terminam no dia 12 (endsAt é a meia-noite seguinte)", () => {
    const endsAt = new Date("2026-12-13T03:00:00Z");
    expect(date(lastDay(endsAt), { day: "2-digit", month: "2-digit" })).toBe("12/12");
  });
  it("encerrado à mão no meio do dia: é aquele dia mesmo", () => {
    expect(date(lastDay(new Date("2026-12-11T18:30:00Z")), { day: "2-digit", month: "2-digit" })).toBe("11/12");
  });
});

describe("cupom ligado ao anúncio: precisa valer do primeiro ao último dia", () => {
  const coupon = (from: string, until: string | null) => ({ code: "VOLTA5", from, until });
  it("vale o período todo, mesmo começando e acabando nos mesmos dias", () => {
    expect(adCouponIssue(coupon("2027-01-01", null), "2027-01-10", "2027-01-12")).toBeNull();
    expect(adCouponIssue(coupon("2027-01-10", "2027-01-12"), "2027-01-10", "2027-01-12")).toBeNull();
  });
  it("acaba antes do anúncio: diz o dia", () => {
    expect(adCouponIssue(coupon("2027-01-01", "2027-01-11"), "2027-01-10", "2027-01-12")).toMatch(/VOLTA5 vale até 11 de jan.*12 de jan/);
  });
  it("começa depois do anúncio", () => {
    expect(adCouponIssue(coupon("2027-01-11", null), "2027-01-10", "2027-01-12")).toMatch(/VOLTA5 só começa em 11 de jan.*10 de jan/);
  });
  it("a data curta termina com ponto: a frase não fica com dois", () => {
    expect(adCouponIssue(coupon("2026-12-01", "2026-12-31"), "2026-12-26", "2027-01-01")).toContain("vale até 31 de dez, e o anúncio vai até 01 de jan. Escolha");
    expect(adCouponIssue(coupon("2027-01-11", null), "2027-01-10", "2027-01-12")).toContain("só começa em 11 de jan, e o anúncio começa em 10 de jan. Mude");
  });
});

describe("convite do primeiro destaque", () => {
  const ads = [
    { type: "HOME_FEATURED", pricePerDay: 800 },
    { type: "HOME_HERO", pricePerDay: 1500 },
    { type: "CATEGORY_TOP", pricePerDay: 500 },
  ];
  it("fala do banner da página inicial, então o preço é o do banner, não o do lugar mais barato", () => {
    expect(firstAdOffer(ads)).toEqual({ hero: true, price: 1500 });
  });
  it("sem o banner à venda: fala dos lugares em geral, a partir do mais barato", () => {
    expect(firstAdOffer(ads.filter((a) => a.type !== "HOME_HERO"))).toEqual({ hero: false, price: 500 });
    expect(firstAdOffer([])).toEqual({ hero: false, price: null });
  });
});

describe("loja que ainda não pode comprar destaque", () => {
  it("diz o motivo certo para cada situação, e nada para a loja no ar", () => {
    expect(adBlocked("ACTIVE")).toBeNull();
    expect(adBlocked("PENDING")).toEqual({ title: "Sua loja ainda está em análise", text: "Assim que for aprovada, você pode comprar destaques." });
    expect(adBlocked("SUSPENDED")).toEqual({ title: "Lojas suspensas não podem comprar destaques", text: "Fale com o suporte do Vitraa." });
    // cadastro recusado não é loja suspensa (o aviso no topo do painel já diz isso)
    expect(adBlocked("REJECTED")).toEqual({ title: "O cadastro da sua loja não foi aprovado", text: "Sem isso não dá para comprar destaques. Fale com o suporte do Vitraa." });
  });
});
