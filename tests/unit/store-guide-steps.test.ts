import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanSection } from "@/lib/store-sections";
import { STEP_INFO, stepsFor, type StepsContext } from "@/lib/store-guide/steps";
import { GUIDE_STEPS, type GuidePlan, type GuideStepId } from "@/lib/store-guide/types";

const plan = (ids: GuideStepId[], over: Partial<GuidePlan> = {}): GuidePlan => ({ heard: "", lead: "items", advice: "", asks: [], items: [], works: [], steps: ids.map((id) => ({ id, why: "x" })), asService: null, source: "ai", ...over });
const ctx: StepsContext = { photoReading: true, vehicles: false, service: true };
const ids = (p: GuidePlan, c: Partial<StepsContext> = {}) => stepsFor(p, { ...ctx, ...c }).map((s) => s.id);

describe("passos do Assistente", () => {
  it.each([...GUIDE_STEPS])("%s abre uma tela que existe", (id) => {
    const { href, label, why } = STEP_INFO[id];
    const [path, query] = href.split("?");
    expect(existsSync(`src/app${path}/page.tsx`)).toBe(true);
    if (query) expect(cleanSection(new URLSearchParams(query).get("secao"))).not.toBeNull();
    expect(label.length).toBeGreaterThan(3);
    expect(label.length).toBeLessThanOrEqual(28);
    expect(`${label}${why}`).not.toMatch(/[—–]/);
  });
  it("tira o que não se aplica", () => {
    expect(ids(plan(["read-menu", "addons"]), { photoReading: false })).toEqual(["addons"]);
    expect(ids(plan(["agenda", "course", "works"]), { service: false })).toEqual(["works"]);
    expect(ids(plan(["agenda", "course"], { asService: "other" }), { service: false })).toEqual(["agenda", "course"]);
    expect(ids(plan(["on-request", "deals"]), { onRequest: true })).toEqual(["deals"]);
  });
  it("veículos só para quem vende ou é o caminho principal", () => {
    expect(ids(plan(["vehicles", "works"]))).toEqual(["works"]);
    expect(ids(plan(["vehicles", "works"], { lead: "vehicles" }))).toEqual(["vehicles", "works"]);
    expect(ids(plan(["vehicles", "works"]), { vehicles: true })).toEqual(["vehicles", "works"]);
  });
  it("traz endereço, texto do botão e motivo", () => {
    expect(stepsFor(plan(["agenda"]), ctx)).toEqual([{ ...STEP_INFO.agenda, id: "agenda", why: "x" }]);
    expect(stepsFor(plan([], { steps: [{ id: "agenda", why: "" }] }), ctx)[0].why).toBe(STEP_INFO.agenda.why);
  });
});
