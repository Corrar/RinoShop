import { afterEach, describe, expect, it, vi } from "vitest";
import { aiBudgetRules } from "@/lib/ai-budget";
import { guideRules } from "@/lib/store-guide/budget";
import { guideAiEnabled } from "@/lib/store-guide/enabled";
import { handleGuide, readTalk, type GuideDeps } from "@/lib/store-guide/handle";
import { MAX_ANSWER, MAX_GUIDE_BODY, MAX_QUESTION, MAX_STORY, MAX_TURNS } from "@/lib/store-guide/limits";
import type { GuidePlan, GuideReply, GuideStore } from "@/lib/store-guide/types";

const store: GuideStore = { trade: "sweets", category: "Doces", service: false, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [] };
const plan = (source: GuidePlan["source"]): GuidePlan => ({ heard: "Você faz bolos.", lead: "items", advice: "Comece pela fatia.", asks: [], items: [], works: [], steps: [], asService: null, source });
const STORY = "Faço bolo de festa e vendo fatia na sexta";
const RAW = { possible: true };
const merchant = { id: "u1", role: "MERCHANT" };

const deps = (over: Partial<GuideDeps> = {}) => ({
  enabled: vi.fn(() => true),
  active: vi.fn(async () => true),
  tries: vi.fn(async () => true),
  shop: vi.fn(async (): Promise<GuideStore | null> => store),
  deeds: vi.fn(async () => null),
  limit: vi.fn(async () => true),
  back: vi.fn(async () => {}),
  ask: vi.fn(async (): Promise<unknown> => RAW),
  clean: vi.fn((): GuideReply | null => plan("ai")),
  local: vi.fn(() => plan("rules")),
  ...over,
});
const req = (body: unknown, length = 1000, signal?: AbortSignal) => ({ length, read: vi.fn(async () => body), signal });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("handleGuide", () => {
  it("a IA responde, o código confere e a tela recebe o plano", async () => {
    const d = deps();
    const ctrl = new AbortController();
    const r = await handleGuide(merchant, req({ story: `  ${STORY} `, turns: [{ question: " Sai por kg? ", answer: " Sim " }], storeId: "outra" }, 1000, ctrl.signal), d);
    expect(r).toEqual({ status: 200, json: plan("ai") });
    const talk = { story: STORY, turns: [{ question: "Sai por kg?", answer: "Sim" }] };
    expect(d.shop).toHaveBeenCalledWith("u1");
    expect(d.ask).toHaveBeenCalledWith(talk, store, ctrl.signal);
    expect(d.clean).toHaveBeenCalledWith(talk, store, RAW);
    expect(d.back).not.toHaveBeenCalled();
    expect(d.local).not.toHaveBeenCalled();
  });

  it("caso que não dá para sugerir: 200 com a mensagem", async () => {
    const nothing = { nothing: true as const, message: "Isso não pode ser vendido no Vitraa." };
    expect(await handleGuide(merchant, req({ story: STORY }), deps({ clean: () => nothing }))).toEqual({ status: 200, json: nothing });
  });

  it("confere tudo antes de ler o corpo", async () => {
    const cases: [Parameters<typeof handleGuide>[0], number, Partial<GuideDeps>, number][] = [
      [null, 1000, {}, 401],
      [{ id: "c", role: "CUSTOMER" }, 1000, {}, 403],
      [merchant, NaN, {}, 411],
      [merchant, 0, {}, 411],
      [merchant, MAX_GUIDE_BODY + 1, {}, 413],
      [merchant, 1000, { active: async () => false }, 403],
      [merchant, 1000, { tries: async () => false }, 429],
    ];
    for (const [user, length, over, status] of cases) {
      const d = deps(over);
      const q = req({ story: STORY }, length);
      const r = await handleGuide(user, q, d);
      expect(r.status).toBe(status);
      expect(r.json).toEqual({ error: expect.any(String) });
      expect(q.read).not.toHaveBeenCalled();
      expect(d.limit).not.toHaveBeenCalled();
      expect(d.ask).not.toHaveBeenCalled();
    }
  });

  it("história curta, longa ou estragada: 400 sem gastar a cota", async () => {
    const turn = { question: "", answer: "tira a fatia" };
    const bad: unknown[] = [null, "texto", {}, { story: 5 }, { story: "bolo" }, { story: "........................" }, { story: "a".repeat(MAX_STORY + 1) }, { story: STORY, turns: "x" }, { story: STORY, turns: [null] }, { story: STORY, turns: [{ question: 1, answer: "a" }] }, { story: STORY, turns: [{ question: "", answer: "a".repeat(MAX_ANSWER + 1) }] }, { story: STORY, turns: [{ question: "a".repeat(MAX_QUESTION + 1), answer: "a" }] }, { story: STORY, turns: Array(MAX_TURNS + 1).fill(turn) }];
    for (const body of bad) {
      const d = deps();
      const r = await handleGuide(merchant, req(body), d);
      expect(r).toEqual({ status: 400, json: { error: expect.any(String) } });
      expect(d.limit).not.toHaveBeenCalled();
    }
    const broken = { length: 10, read: async () => { throw new Error("json"); } };
    expect((await handleGuide(merchant, broken, deps())).status).toBe(400);
  });

  it("sem loja: 403", async () => {
    expect((await handleGuide({ id: "a", role: "ADMIN" }, req({ story: STORY }), deps({ shop: async () => null }))).status).toBe(403);
  });

  it("sem chave ou sem cota: regras locais, sem chamar a IA", async () => {
    for (const over of [{ enabled: () => false }, { limit: vi.fn(async () => false) }]) {
      const d = deps(over);
      expect(await handleGuide(merchant, req({ story: STORY }), d)).toEqual({ status: 200, json: plan("rules") });
      expect(d.ask).not.toHaveBeenCalled();
      expect(d.back).not.toHaveBeenCalled();
    }
    // desligada nem conta na cota
    const off = deps({ enabled: () => false });
    await handleGuide(merchant, req({ story: STORY }), off);
    expect(off.limit).not.toHaveBeenCalled();
  });

  it("IA sem resposta ou resposta que não serve: regras locais e a vez volta", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const boom = () => { throw new Error(STORY); };
    for (const over of [{ ask: vi.fn(async () => null) }, { clean: () => null }, { clean: boom }, { ask: vi.fn(async () => boom()) }]) {
      const d = deps(over);
      expect(await handleGuide(merchant, req({ story: STORY }), d)).toEqual({ status: 200, json: plan("rules") });
      expect(d.back).toHaveBeenCalledWith("u1");
    }
    // o que a pessoa escreveu nunca vai para o registro
    expect(JSON.stringify(error.mock.calls)).not.toContain("bolo de festa");
  });

  it("devolver a vez falhou: a sugestão sai do mesmo jeito", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ ask: async () => null, back: async () => { throw new Error("banco"); } });
    expect((await handleGuide(merchant, req({ story: STORY }), d)).status).toBe(200);
  });

  it("quem cancelou no meio não recebe a vez de volta", async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const d = deps({ ask: async () => null });
    await handleGuide(merchant, req({ story: STORY }, 1000, ctrl.signal), d);
    expect(d.back).not.toHaveBeenCalled();
  });
});

describe("readTalk", () => {
  it("guarda pergunta pulada, tira linha vazia e letra quebrada", () => {
    expect(readTalk({ story: `${STORY}\r\ne torta\u0000 \ud83c`, turns: [{ question: "Tem sabores?", answer: " " }, { question: "", answer: "" }, { question: "", answer: "tira a torta" }] })).toEqual({
      story: `${STORY}\ne torta`,
      turns: [{ question: "Tem sabores?", answer: "" }, { question: "", answer: "tira a torta" }],
    });
  });
});

describe("ligada e cota", () => {
  it("só com a chave; GUIDE_AI=0 desliga", () => {
    expect(guideAiEnabled({})).toBe(false);
    expect(guideAiEnabled({ ANTHROPIC_API_KEY: " " })).toBe(false);
    expect(guideAiEnabled({ ANTHROPIC_API_KEY: "k" })).toBe(true);
    expect(guideAiEnabled({ ANTHROPIC_API_KEY: "k", GUIDE_AI: "0" })).toBe(false);
  });

  it("10 por hora e 20 por dia de cada pessoa, 100 por dia no total", () => {
    vi.stubEnv("GUIDE_DAILY_LIMIT", "");
    expect(guideRules("u1", "ACTIVE").map((r) => [r.key, r.max, r.windowSec])).toEqual([["store-guide-dia:u1", 20, 86_400], ["store-guide:u1", 10, 3600], ["store-guide:day", 100, 86_400]]);
    for (const [text, max] of [["7", 7], ["0", 0], ["abc", 100], ["-1", 100]] as const) {
      vi.stubEnv("GUIDE_DAILY_LIMIT", text);
      expect(guideRules("u1", "ACTIVE").at(-1)?.max).toBe(max);
    }
    vi.unstubAllEnvs();
  });

  it("loja em análise tem cota própria e pequena", () => {
    expect(aiBudgetRules("store-guide", "u1", "PENDING", { perHour: 10, perDay: 100 }).map((r) => [r.key, r.max])).toEqual([["store-guide:u1", 10], ["store-guide:pending:u1", 8], ["store-guide:day:pending", 25]]);
  });
});
