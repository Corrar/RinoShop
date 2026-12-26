import { describe, expect, it } from "vitest";
import { PROMO_STATE_LABEL, promoCanRenew, promoState } from "@/lib/promo-state";

/* O banco só troca ACTIVE por EXPIRED quando o admin aperta um botão: a tela não pode esperar por isso */

const now = new Date("2026-12-26T15:00:00Z");
const DAY = 86_400_000;
const promo = (status: string, from: number, to: number) => ({ status, startsAt: new Date(now.getTime() + from * DAY), endsAt: new Date(now.getTime() + to * DAY) });
const seen = (status: string, from: number, to: number) => {
  const state = promoState(promo(status, from, to), now);
  return [PROMO_STATE_LABEL[state], promoCanRenew(state) ? "Renovar" : "Repetir"];
};

describe("situação do destaque", () => {
  it("aprovado e com o período já encerrado: Encerrado, com Repetir", () => {
    expect(seen("ACTIVE", -12, -5)).toEqual(["Encerrado", "Repetir"]);
    expect(seen("EXPIRED", -12, -5)).toEqual(["Encerrado", "Repetir"]);
  });

  it("no ar, agendado e em análise: Renovar a partir do fim", () => {
    expect(seen("ACTIVE", -1, 3)).toEqual(["No ar", "Renovar"]);
    expect(seen("ACTIVE", 2, 5)).toEqual(["Agendado", "Renovar"]);
    expect(seen("PENDING_REVIEW", 2, 5)).toEqual(["Em análise", "Renovar"]);
  });

  it("recusado e cancelado: Repetir", () => {
    expect(seen("REJECTED", 2, 5)).toEqual(["Recusado", "Repetir"]);
    expect(seen("CANCELLED", 2, 5)).toEqual(["Cancelado", "Repetir"]);
  });
});
