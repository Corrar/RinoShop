/** Minha moto: quando cada lembrete avisa e quanto a gasolina custa por km. */
import { describe, expect, it } from "vitest";
import { addMark, bikeAlert, careOf, careStatus, fuelPerKm, kmText, marksOf, nextYear, odoNow, parseKm } from "@/lib/courier/bike-text";
import { bannedIn } from "@/lib/courier/rules";

const today = "2027-02-10";
const plain = (s: string) => s.replace(/\u00a0/g, " ");

describe("lembrete por km", () => {
  const oil = (km: number | null) => {
    const s = careStatus("OIL", { every: 1_000, last: 18_000 }, km, today);
    return { ...s, text: plain(s.text) };
  };
  it("avisa perto, no ponto e depois", () => {
    expect(oil(18_100)).toEqual({ state: "ok", text: "Faltam 900 km" });
    expect(oil(18_899).state).toBe("ok");
    expect(oil(18_900)).toEqual({ state: "soon", text: "Faltam 100 km" });
    expect(oil(18_999)).toEqual({ state: "soon", text: "Falta 1 km" });
    expect(oil(19_000)).toEqual({ state: "late", text: "Está na hora" });
    expect(oil(20_250).text).toBe("Passou 1.250 km");
  });
  it("sem os km de agora, ou sem lembrete, não inventa", () => {
    expect(oil(null)).toEqual({ state: "none", text: "Anote os km da moto" });
    expect(careStatus("OIL", undefined, 18_000, today)).toEqual({ state: "none", text: "Sem lembrete" });
  });
});

describe("lembrete por data", () => {
  const doc = (due: string) => careStatus("LICENSE", { due }, null, today);
  it("30 dias antes, no dia e depois", () => {
    expect(doc("2027-03-13")).toEqual({ state: "ok", text: "Vence em 13/03/2027" });
    expect(doc("2027-03-12").state).toBe("soon");
    expect(doc(today)).toEqual({ state: "soon", text: "Vence hoje" });
    expect(doc("2027-02-09")).toEqual({ state: "late", text: "Venceu em 09/02/2027" });
  });
});

describe("o que está guardado", () => {
  it("só passa o que tem forma certa", () => {
    expect(careOf({ OIL: { every: 1000, last: 5 }, TIRES: { every: "x" }, LICENSE: { due: "2027-13-40" }, INSURANCE: { due: "2027-05-01" }, OUTRO: 1 })).toEqual({ OIL: { every: 1000, last: 5 }, INSURANCE: { due: "2027-05-01" } });
    expect([careOf(null), careOf("x"), careOf([])]).toEqual([{}, {}, {}]);
  });
});

describe("aviso do Início", () => {
  it("um só, o mais urgente; sem nada perto, nada", () => {
    expect(bikeAlert({ OIL: { every: 1000, last: 18_000 } }, 18_100, today)).toBeNull();
    expect(plain(bikeAlert({ OIL: { every: 1000, last: 18_000 } }, 18_950, today)!)).toBe("Troca de óleo: faltam 50 km");
    expect(bikeAlert({ OIL: { every: 1000, last: 18_000 }, LICENSE: { due: "2027-02-01" } }, 18_950, today)).toBe("Licenciamento: venceu em 01/02/2027. E mais 1");
  });
});

describe("gasolina por km", () => {
  const e = (day: string, cents: number, km: number | null) => ({ day, cents, km });
  it("divide o que abasteceu depois da primeira anotação pelos km rodados", () => {
    expect(fuelPerKm([e("2027-01-01", 9_999, 1_000), e("2027-01-05", 3_000, null), e("2027-01-10", 3_000, 1_300)])).toBe(20);
  });
  it("precisa de dois abastecimentos com km e pelo menos 50 km", () => {
    expect([fuelPerKm([]), fuelPerKm([e("2027-01-01", 3_000, 1_000)]), fuelPerKm([e("2027-01-01", 3_000, 1_000), e("2027-01-02", 3_000, 1_049)])]).toEqual([null, null, null]);
  });
  it("trocou de moto: conta só depois da troca", () => {
    expect(fuelPerKm([e("2027-01-01", 3_000, 50_000), e("2027-01-05", 3_000, 200), e("2027-01-10", 2_000, 300)])).toBe(20);
  });
});

describe("km de hoje, calculado pelas anotações", () => {
  const m = (day: string, km: number) => ({ day, km });
  const two = [m("2027-01-28", 1_000), m("2027-02-07", 1_500)]; // 50 km por dia
  it("soma o ritmo aos dias que passaram", () => {
    expect(odoNow(two, today)).toEqual({ km: 1_650, guess: true, pace: 50 });
    expect(odoNow(two, "2027-02-07")).toEqual({ km: 1_500, guess: false, pace: 50 });
  });
  it("sem base não calcula", () => {
    expect(odoNow([], today)).toEqual({ km: null, guess: false, pace: null });
    expect(odoNow([m("2027-02-01", 900)], today)).toEqual({ km: 900, guess: false, pace: null });
    expect(odoNow([m("2027-02-06", 900), m("2027-02-08", 1_000)], today).pace).toBeNull();
    // mil km por dia: foi erro de digitação ou outra moto
    expect(odoNow([m("2027-01-28", 1_000), m("2027-02-07", 11_000)], today)).toEqual({ km: 11_000, guess: false, pace: null });
  });
  it("anotação velha: para de somar depois de 30 dias", () => {
    expect(odoNow(two, "2027-06-01").km).toBe(3_000);
  });
  it("não olha o que foi anotado depois do dia pedido", () => {
    expect(odoNow(two, "2027-01-30")).toEqual({ km: 1_000, guess: false, pace: null });
  });
  it("lembrete e aviso dizem que é cálculo, e para quando", () => {
    const odo = odoNow(two, today);
    expect(plain(careStatus("OIL", { every: 1_000, last: 1_000 }, odo.km, today, odo).text)).toBe("Faltam cerca de 350 km, lá por 17/02");
    expect(careStatus("OIL", { every: 600, last: 1_000 }, odo.km, today, odo)).toEqual({ state: "late", text: "Já deve estar na hora" });
    expect(bikeAlert({ OIL: { every: 600, last: 1_000 } }, odo.km, today, odo)).toBe("Troca de óleo: já deve estar na hora");
  });
});

describe("anotações de km guardadas", () => {
  const m = (day: string, km: number) => ({ day, km });
  const base = [m("2027-02-01", 1_000), m("2027-02-05", 1_200)];
  it("a pessoa corrige: o que passava do número novo sai", () => {
    expect(addMark(base, m("2027-02-06", 1_100), true)).toEqual([m("2027-02-01", 1_000), m("2027-02-06", 1_100)]);
  });
  it("gasto: anda para a frente, entra no meio se couber, e fora de ordem não entra", () => {
    expect(addMark(base, m("2027-02-05", 1_250))).toEqual([base[0], m("2027-02-05", 1_250)]);
    expect(addMark(base, m("2027-02-03", 1_100))).toEqual([base[0], m("2027-02-03", 1_100), base[1]]);
    expect(addMark(base, m("2027-02-03", 900))).toEqual(base);
    expect(addMark(base, m("2027-02-08", 900))).toEqual(base);
  });
  it("guarda só as 12 últimas, e lê só o que tem forma certa", () => {
    let list: ReturnType<typeof marksOf> = [];
    for (let i = 1; i <= 20; i++) list = addMark(list, m(`2027-01-${String(i).padStart(2, "0")}`, i * 10));
    expect([list.length, list[0].km]).toEqual([12, 90]);
    expect(marksOf([m("2027-02-01", 5), { day: "x", km: 1 }, null, { day: "2027-02-02" }])).toEqual([m("2027-02-01", 5)]);
    expect([marksOf(null), marksOf("x")]).toEqual([[], []]);
  });
});

it("renovou: um ano depois, também em 29 de fevereiro", () => {
  expect([nextYear("2027-09-30"), nextYear("2028-02-29")]).toEqual(["2028-09-30", "2029-02-28"]);
});

it("km digitado e escrito", () => {
  expect(["18.420", " 18420 km", "0", "", "abc", "1234567", "12,5", "-5"].map(parseKm)).toEqual([18_420, 18_420, 0, null, NaN, NaN, NaN, NaN]);
  expect(plain(kmText(18_420))).toBe("18.420 km");
});
it("sem palavra proibida", () => {
  expect(bannedIn([careStatus("OIL", undefined, 1, today).text, "Está na hora", "Anote os km da moto"].join(" "))).toEqual([]);
});
