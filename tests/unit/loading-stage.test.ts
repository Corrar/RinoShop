import { describe, expect, it } from "vitest";
import { LOADING_SCREEN_AFTER_MS, LOADING_SCREEN_OVER_SKELETON_MS, LOADING_SLOW_AFTER_MS, loadingStage } from "@/lib/loading-stage";

describe("loadingStage (tela de carregamento)", () => {
  it("navegação rápida: nada na tela (só o link tocado apagado)", () => {
    expect(loadingStage(0)).toBe("none");
    expect(loadingStage(LOADING_SCREEN_AFTER_MS - 1)).toBe("none");
  });

  it("página que demora: mostra a tela de carregamento", () => {
    expect(LOADING_SCREEN_AFTER_MS).toBe(900);
    expect(loadingStage(LOADING_SCREEN_AFTER_MS)).toBe("screen");
    expect(loadingStage(5_000)).toBe("screen");
  });

  it("demora muito: avisa e oferece tentar de novo", () => {
    expect(LOADING_SLOW_AFTER_MS).toBe(10_000);
    expect(loadingStage(LOADING_SLOW_AFTER_MS - 1)).toBe("screen");
    expect(loadingStage(LOADING_SLOW_AFTER_MS)).toBe("slow");
    expect(loadingStage(60_000)).toBe("slow");
  });

  it("com o esqueleto da página já na tela, a tela de carregamento espera mais", () => {
    expect(LOADING_SCREEN_OVER_SKELETON_MS).toBe(2_000);
    expect(loadingStage(1_500, { skeleton: true })).toBe("none");
    expect(loadingStage(LOADING_SCREEN_OVER_SKELETON_MS, { skeleton: true })).toBe("screen");
    expect(loadingStage(LOADING_SLOW_AFTER_MS, { skeleton: true })).toBe("slow");
  });

  it("tempo inválido conta como início", () => {
    expect(loadingStage(-50)).toBe("none");
    expect(loadingStage(Number.NaN)).toBe("none");
  });
});
