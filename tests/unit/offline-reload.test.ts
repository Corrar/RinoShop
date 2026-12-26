import { describe, expect, it } from "vitest";
import { RELOAD_MAX, RELOAD_WINDOW_MS, reloadPlan } from "@/app/offline/reload-plan";

const NOW = 1_800_000_000_000;

describe("tela “sem internet”: recarregar sozinha quando o servidor responde", () => {
  it("sem resposta, espera", () => {
    expect(reloadPlan(false, null, NOW)).toEqual({ reload: false });
  });

  it("respondeu: recarrega e conta a vez", () => {
    expect(reloadPlan(true, null, NOW)).toEqual({ reload: true, save: `1:${NOW}` });
    expect(reloadPlan(true, `1:${NOW - 20_000}`, NOW)).toEqual({ reload: true, save: `2:${NOW - 20_000}` });
  });

  it("o servidor responde mas a página não abre: para depois de algumas vezes", () => {
    let saved: string | null = null;
    let times = 0;
    for (let i = 0; i < 10; i++) {
      const p = reloadPlan(true, saved, NOW + i * 10_000);
      if (!p.reload) continue;
      saved = p.save;
      times++;
    }
    expect(times).toBe(RELOAD_MAX);
  });

  it("outra queda, mais tarde, começa a contar de novo; valor estranho não trava", () => {
    expect(reloadPlan(true, `${RELOAD_MAX}:${NOW - RELOAD_WINDOW_MS}`, NOW)).toEqual({ reload: true, save: `1:${NOW}` });
    expect(reloadPlan(true, "lixo", NOW)).toEqual({ reload: true, save: `1:${NOW}` });
    expect(reloadPlan(true, `${RELOAD_MAX}:${NOW + 60_000}`, NOW)).toEqual({ reload: true, save: `1:${NOW}` });
  });
});
