/** Lançamento por etapas do Financeiro: cada toque anda uma etapa, e só entra no caixa um dia que já chegou. */
import { describe, expect, it } from "vitest";
import { dayLabel, nextFrom, stepsToUndo } from "@/components/admin/launch-flow";
import { isPostingDay } from "@/lib/finance";
import { toDateInput } from "@/lib/format";

describe("dia que pode ser lançado", () => {
  // 25/12 às 22h30 em Rinópolis: em UTC já é dia 26
  const now = new Date("2026-12-26T01:30:00Z");

  it("vai até hoje, no dia da plataforma e não no do servidor", () => {
    expect(isPostingDay("2026-12-25", now)).toBe(true);
    expect(isPostingDay("2026-12-26", now)).toBe(false);
    expect(isPostingDay("2027-02-04", now)).toBe(false);
  });

  it("recusa ano digitado pela metade e texto que não é data", () => {
    expect(isPostingDay("0026-02-06", now)).toBe(false);
    expect(isPostingDay("2019-12-31", now)).toBe(false);
    expect(isPostingDay("", now)).toBe(false);
    expect(isPostingDay("10/12/2026", now)).toBe(false);
    expect(isPostingDay("2020-01-01", now)).toBe(true);
  });
});

describe("dia por extenso na revisão", () => {
  it("mostra o ano quando não é o de hoje", () => {
    expect(dayLabel("2021-03-10")).toMatch(/10 de mar.*2021/);
    const today = toDateInput(new Date());
    expect(dayLabel(today)).not.toContain(today.slice(0, 4));
  });
});

describe("toque num cartão", () => {
  const steps = ["category", "amount", "description", "date", "repeat", "review"] as const;

  it("anda uma etapa, mesmo com dois toques seguidos no mesmo cartão", () => {
    const first = nextFrom([...steps], "category", "category", false);
    expect(first).toBe("amount");
    // o segundo toque também saiu da categoria, mas a tela já andou
    expect(nextFrom([...steps], "category", first, false)).toBe("amount");
  });

  it("vindo da revisão, volta para ela", () => {
    expect(nextFrom([...steps], "date", "date", true)).toBe("review");
    expect(nextFrom([...steps], "date", "review", true)).toBe("review");
  });
});

describe("Voltar do celular no lançamento", () => {
  const steps: Parameters<typeof stepsToUndo>[0] = ["category", "amount", "description", "date", "repeat", "review"];
  const fresh = { editing: false, fromReview: false };

  it("desfaz uma etapa por vez e só sai na primeira", () => {
    expect(steps.map((s) => stepsToUndo(steps, s, fresh))).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("alterando a primeira etapa a partir da revisão: volta para a revisão, não sai", () => {
    expect(stepsToUndo(steps, "category", { editing: false, fromReview: true })).toBeGreaterThan(1);
    // de volta à revisão, continua o caminho normal
    expect(stepsToUndo(steps, "review", { editing: false, fromReview: true })).toBe(5);
  });

  it("despesa já lançada abre na revisão: de lá sai, e de um item volta para ela", () => {
    expect(stepsToUndo(steps, "review", { editing: true, fromReview: true })).toBe(0);
    expect(stepsToUndo(steps, "amount", { editing: true, fromReview: true })).toBe(1);
  });

  it("depois de lançar não há o que desfazer", () => {
    expect(stepsToUndo(steps, "done", fresh)).toBe(0);
  });
});
