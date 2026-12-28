import { describe, expect, it } from "vitest";
import { choicesOf, refill, type Board } from "@/components/site/enrollment/use-planner";
import type { PlannedLesson } from "@/lib/lesson-plan";

const at = (slot: string): PlannedLesson => ({ slot, minutes: 60, professionalId: null, professionalName: "Bia" });
const wish = { availability: [], perWeek: null, professionalId: null };
const ALL = ["2027-01-06|13:30", "2027-01-13|13:30", "2027-01-20|13:30", "2027-01-27|13:30", "2027-02-03|13:30"];

/** A escola com estes horários livres: sugere o que falta para chegar a 5 */
const school = (free: string[]) => async (_w: unknown, keep: { slot: string }[]) => {
  const taken = new Set(keep.map((k) => k.slot));
  const days = free.filter((s) => !taken.has(s)).map((s) => ({ day: s.slice(0, 10), times: [s.slice(11)] }));
  const lessons = free.filter((s) => !taken.has(s)).slice(0, 5 - keep.length).map(at);
  return { ok: true as const, board: { plan: { lessons, short: null, missing: 0 }, days, pros: [], count: 5, minutes: 60 } as unknown as Board };
};

describe("horário ocupado no meio do envio", () => {
  it("nada foi ocupado: a escolha fica igual, sem devolver a aula que a pessoa tirou", async () => {
    const mine = ALL.slice(1, 4).map(at);
    expect(choicesOf((await refill(school(ALL), wish, mine))!)).toEqual(choicesOf(mine));
  });
  it("um foi ocupado: entra outro no lugar, com o mesmo tanto de aulas", async () => {
    const mine = ALL.slice(0, 3).map(at);
    const fresh = (await refill(school(ALL.filter((s) => s !== ALL[1])), wish, mine))!;
    expect(fresh.map((l) => l.slot)).toEqual([ALL[0], ALL[2], ALL[3]]);
  });
  it("não cabe mais nada: ficam as que ainda valem", async () => {
    expect((await refill(school([ALL[0]]), wish, [at(ALL[0]), at(ALL[1])]))!.map((l) => l.slot)).toEqual([ALL[0]]);
  });
});
