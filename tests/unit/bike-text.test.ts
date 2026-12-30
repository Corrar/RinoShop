/** Minha moto: quando cada lembrete avisa e quanto a gasolina custa por km. */
import { describe, expect, it } from "vitest";
import { bikeAlert, careOf, careStatus, fuelPerKm, kmText, parseKm } from "@/lib/courier/bike-text";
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

it("km digitado e escrito", () => {
  expect(["18.420", " 18420 km", "0", "", "abc", "1234567", "12,5", "-5"].map(parseKm)).toEqual([18_420, 18_420, 0, null, NaN, NaN, NaN, NaN]);
  expect(plain(kmText(18_420))).toBe("18.420 km");
});
it("sem palavra proibida", () => {
  expect(bannedIn([careStatus("OIL", undefined, 1, today).text, "Está na hora", "Anote os km da moto"].join(" "))).toEqual([]);
});
