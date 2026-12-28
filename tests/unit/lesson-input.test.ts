import { describe, expect, it } from "vitest";
import { trialRequestSchema } from "@/lib/enrollment";
import { askInput, lessonChoicesInput, partialWish, weeklyInput } from "@/lib/lesson-input";

const error = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) => r.error?.issues.map((i) => [i.path.join("."), i.message]);
const evening = { day: 2, start: 1080, end: 1200 };

describe("aulas escolhidas", () => {
  it("em ordem, professor opcional, sem repetir nem passar do total", () => {
    const list = lessonChoicesInput(2);
    expect(list.parse([{ slot: "2027-01-05|19:00" }, { slot: "2026-12-29|19:00", professionalId: "bia" }])).toEqual([{ slot: "2026-12-29|19:00", professionalId: "bia" }, { slot: "2027-01-05|19:00", professionalId: null }]);
    expect(list.parse(undefined)).toEqual([]);
    expect(error(list.safeParse([{ slot: "2026-12-29|19:00" }, { slot: "2026-12-29|19:00", professionalId: "bia" }]))?.[0][1]).toBe("Há duas aulas no mesmo horário.");
    expect(error(list.safeParse(["29", "30", "31"].map((d) => ({ slot: `2026-12-${d}|19:00` }))))?.[0][1]).toBe("Escolha até 2 aulas.");
    expect(list.safeParse([{ slot: "2026-12-29|MORNING" }]).success).toBe(false);
  });
});

describe("pedido de experimentais", () => {
  const base = { storeId: "escola1", productId: "produto1", idemKey: "pedido-de-teste-1", studentName: "Ana Exemplo", phone: "(18) 99000-0000" };
  it("com aulas marcadas, ou só com os dias em que pode", () => {
    expect(error(trialRequestSchema.safeParse({ ...base, lessons: [{ slot: "2026-12-29|19:00" }] }))).toBeUndefined();
    const r = trialRequestSchema.safeParse({ ...base, availability: [evening, { day: 2, start: 1200, end: 1260 }], perWeek: 2 });
    expect(r.data).toMatchObject({ lessons: [], availability: [{ day: 2, start: 1080, end: 1260 }], perWeek: 2, professionalId: null });
  });
  it("sem nenhum dos dois, pede os dias", () => {
    expect(error(trialRequestSchema.safeParse(base))).toContainEqual(["availability", "Marque os dias em que você pode."]);
  });
});

it("dizer quando pode exige um dia; faixa sem duração não conta", () => {
  expect(askInput.parse({ availability: [evening], note: " depois das 18 " })).toEqual({ availability: [evening], perWeek: null, professionalId: null, note: "depois das 18" });
  expect(askInput.safeParse({ availability: [{ day: 2, start: 600, end: 600 }] }).success).toBe(false);
});

it("a escola muda só uma parte: o que não veio não vira padrão", () => {
  expect(partialWish.parse({})).toEqual({});
  expect(partialWish.parse({ professionalId: "bia" })).toEqual({ professionalId: "bia" });
  expect(partialWish.parse({ availability: [], perWeek: null })).toEqual({ availability: [], perWeek: null });
});

it("horário fixo: dias em ordem, fim depois do começo, até depois do primeiro dia", () => {
  const w = { days: [4, 2, 4], start: 840, end: 900 };
  expect(weeklyInput.parse({ ...w, note: "  aula   particular " })).toMatchObject({ days: [2, 4], proId: null, startsOn: null, endsOn: null, note: "aula particular" });
  expect(error(weeklyInput.safeParse({ ...w, days: [] }))).toEqual([["days", "Escolha pelo menos um dia."]]);
  expect(error(weeklyInput.safeParse({ ...w, end: 840 }))).toEqual([["end", "O fim precisa ser depois do começo."]]);
  expect(error(weeklyInput.safeParse({ ...w, startsOn: "2027-01-05", endsOn: "2027-01-04" }))?.[0][0]).toBe("endsOn");
});
