/** Assistente, segunda parte: a resposta a uma dúvida, a memória da sugestão e o preço de cada opção. */
import { describe, expect, it } from "vitest";
import { completeFix } from "@/lib/item-check/types";
import { MAX_QUESTION, MAX_TURNS } from "@/lib/store-guide/limits";
import { pickProduct, readPick } from "@/lib/store-guide/pick";
import type { GuideAnswer, GuideItem, GuidePlan } from "@/lib/store-guide/types";
import { askExamples } from "@/components/painel/guide/guide-examples";
import { START, backFrom, beforeOf, collectPicks, fieldId, lookOf, moreTalk, nextTalk, optionAsks, parseGuide, stepOf, takeAnswer, takePlan, type GuideState } from "@/components/painel/guide/guide-state";
import { SERVICE_KINDS, cleanServiceKind } from "@/lib/service-kinds";

const flat = (s: string) => s.replaceAll("\u00a0", " ");
const item = (o: Partial<GuideItem> = {}): GuideItem => ({
  id: "a", name: "Fatia de bolo", description: "Fatia do dia", section: "Bolos", why: "Tem um preço certo.", fix: { mode: "fixed" },
  asks: [{ key: "price", label: "Qual é o preço de uma fatia?", kind: "money", required: true }], minutes: null, leadDays: 2, exists: false, existsId: null, ...o,
});
const cento = item({ id: "b", name: "Brigadeiro", description: "", leadDays: null, fix: { mode: "qty", packs: [{ name: "Meio cento", units: 50 }, { name: "Cento", units: 100 }], flavors: { title: "Sabor", items: [], max: 2 } }, asks: [{ key: "pack:50", label: "Meio cento?", kind: "money", required: false }, { key: "pack:100", label: "Cento?", kind: "money", required: true }, { key: "flavors", label: "Quais?", kind: "names", required: true }] });
const sizes = item({ id: "m", name: "Marmita", fix: { mode: "fixed", flavors: { title: "Tamanho", items: [{ name: "P", price: 1500 }, { name: "M", price: 1800 }, { name: "Média família", price: 3000 }], max: 1 } }, asks: [] });
const plan = (o: Partial<GuidePlan> = {}): GuidePlan => ({ heard: "Você faz bolos.", lead: "items", advice: "Comece pelas fatias.", asks: [], items: [item(), cento], works: [], steps: [], asService: null, source: "ai", ...o });
const talk = { story: "faço bolo e brigadeiro", turns: [] };
const open = (p = plan(), from: GuideState = START): GuideState => takePlan({ ...from, story: talk.story }, talk, p);
const type = (s: GuideState, id: string, patch: Partial<GuideState["edits"][string]>): GuideState => ({ ...s, edits: { ...s.edits, [id]: { ...s.edits[id], ...patch } } });
const answer = (o: Partial<GuideAnswer> = {}): GuideAnswer => ({ answer: "Abra o item e toque em Foto.", topics: ["foto"], support: false, source: "ai", ...o });

describe("a sugestão que está na tela vai junto com o pedido", () => {
  it("nome editado, valor digitado, lista escrita e o que foi desmarcado", () => {
    let s = type(open(plan({ steps: [{ id: "hours", why: "h" }], works: [{ title: "Bolo de festa", kind: "GALLERY", tip: "t", shots: [], text: "" }] })), "a", { name: " Fatia  da casa ", answers: { price: "12,50" } });
    s = type(s, "b", { on: false, answers: { "pack:100": "130", flavors: "coco, leite" } });
    expect(nextTalk({ ...s, change: "tira o recheio" }).before).toEqual({
      lead: "items",
      items: [
        { name: "Fatia da casa", description: "Fatia do dia", section: "Bolos", fix: { mode: "fixed", price: 1250 }, minutes: null, leadDays: 2, on: true },
        { name: "Brigadeiro", description: "", section: "Bolos", fix: { mode: "qty", packs: [{ name: "Meio cento", units: 50 }, { name: "Cento", units: 100, price: 13000 }], flavors: { title: "Sabor", items: [{ name: "coco" }, { name: "leite" }], max: 2 } }, minutes: null, leadDays: null, on: false },
      ],
      works: ["Bolo de festa"],
      steps: ["hours"],
    });
  });
  it("valor que não dá para ler, ou apagado, não vai; nome apagado volta a ser o da sugestão", () => {
    const told = item({ fix: { mode: "fixed", price: 1200 }, asks: [] });
    const at = (answers: Record<string, string>, name = "x y") => beforeOf(type(open(plan({ items: [told] })), "a", { answers, name }))!.items[0];
    expect(at({}).fix).toEqual({ mode: "fixed", price: 1200 });
    expect(at({ price: "" }).fix).toEqual({ mode: "fixed" });
    expect(at({ price: "abc" }).fix).toEqual({ mode: "fixed" });
    expect(at({}, "  ").name).toBe("Fatia de bolo");
  });
  it("item que já está na loja não foi desmarcado pela pessoa", () => {
    expect(beforeOf(open(plan({ items: [item({ exists: true, existsId: "p1" })] })))!.items[0].on).toBe(true);
  });
  it("sem sugestão de verdade na tela, não vai nada", () => {
    expect(beforeOf(START)).toBeNull();
    // só a pergunta, sem item, trabalho ou passo: não há o que manter
    expect(beforeOf(open(plan({ items: [], source: "rules" })))).toBeNull();
  });
  it("ida e volta: pedir uma mudança não perde o que foi digitado", () => {
    let s = type(open(plan({ items: [item(), cento, sizes] })), "a", { name: "Fatia da casa", answers: { price: "12,50" } });
    s = type(s, "b", { on: false, answers: { "pack:100": "130" } });
    s = type(s, "m", { answers: { "opt:p": "16" } });
    const sent = nextTalk({ ...s, change: "também entrego" });
    // o assistente devolve a sugestão que recebeu, já com os valores, e ids novos
    const back = plan({ items: sent.before!.items.map((i, n) => item({ ...i, id: `n${n}`, asks: i.name === "Brigadeiro" ? cento.asks.filter((a) => a.key !== "pack:100") : [] })) });
    const next = takePlan(s, sent, back);
    expect(beforeOf(next)).toEqual(sent.before);
    // e devolvendo sem os valores, o que estava na tela continua
    const poor = takePlan(s, sent, plan({ items: [item({ id: "z", name: "Fatia da casa" }), { ...cento, id: "y" }, { ...sizes, id: "w" }] }));
    expect(beforeOf(poor)).toEqual(sent.before);
  });
  it("a pessoa pediu outro preço: vale o que voltou, e não o digitado antes", () => {
    const s = type(open(plan({ items: [sizes] })), "m", { answers: { "opt:p": "16", "opt:m": "19" } });
    const got = plan({ items: [{ ...sizes, fix: { ...sizes.fix, flavors: { ...sizes.fix.flavors!, items: [{ name: "P", price: 2000 }, { name: "M", price: 1900 }, { name: "Média família", price: 3000 }] } } }] });
    expect(beforeOf(takePlan(s, talk, got))!.items[0].fix.flavors!.items.map((i) => i.price)).toEqual([2000, 1900, 3000]);
  });
});

describe("preço de cada opção", () => {
  it("cada opção vira um campo preenchido, separado das outras perguntas", () => {
    const [i] = open(plan({ items: [sizes] })).plan!.items;
    expect(optionAsks(i).map((a) => [a.key, a.label, a.value, a.required])).toEqual([["opt:p", "Preço de P", 1500, true], ["opt:m", "Preço de M", 1800, true], ["opt:media-familia", "Preço de Média família", 3000, true]]);
    // nomes que ficam iguais sem acento não dividem o mesmo campo
    const twins = open(plan({ items: [{ ...sizes, fix: { mode: "fixed", flavors: { title: "Sabor", max: 1, items: [{ name: "Côco", price: 1 }, { name: "Coco", price: 2 }] } } }] })).plan!.items[0];
    expect(new Set(optionAsks(twins).map((a) => a.key)).size).toBe(2);
  });
  it("corrigir muda só aquela opção, no que o cliente vê e no que vai para a loja", () => {
    const s = type(open(plan({ items: [sizes] })), "m", { answers: { "opt:m": "20,50" } });
    const [i] = s.plan!.items;
    expect(lookOf(i, "food", "Marmita", s.edits.m.answers).choices[0].names.map(flat)).toEqual(["P · R$ 15,00", "M · R$ 20,50", "Média família · R$ 30,00"]);
    const got = collectPicks(s);
    if (!got.ok) throw new Error("faltou algo");
    expect(got.picks[0].fix.flavors!.items.map((x) => x.price)).toEqual([1500, 2050, 3000]);
    // quem grava só conhece as perguntas do conferente: o campo da opção não vai
    expect(got.picks[0]).toMatchObject({ asks: [], answers: {} });
    expect(completeFix(got.picks[0].fix, got.picks[0].asks, got.picks[0].answers).ok).toBe(true);
    const saved = pickProduct(readPick(JSON.parse(JSON.stringify(got.picks[0])), "food")!, "food");
    expect(saved).toMatchObject({ ok: true, data: { price: 1500 } });
  });
  it("em branco ou zero: o erro fica na opção certa, e a tira diz que falta", () => {
    const s = type(open(plan({ items: [sizes] })), "m", { answers: { "opt:p": "", "opt:m": "0" } });
    expect(collectPicks(s)).toMatchObject({ ok: false, first: fieldId("m", "opt:p"), errors: { m: { "opt:p": "Coloque o preço.", "opt:m": expect.stringMatching(/maior que zero/) } } });
    expect(lookOf(s.plan!.items[0], "food", "Marmita", s.edits.m.answers).price).toBe("");
  });
});

describe("resposta a uma dúvida", () => {
  it("no começo: guarda a pergunta, e a caixa fica livre para a próxima", () => {
    const s = takeAnswer({ ...START, story: "a foto não vai" }, "a foto não vai", answer(), "tell");
    expect(s).toMatchObject({ stage: "answer", answer: { question: "a foto não vai", from: "tell", reply: { topics: ["foto"] } }, story: "", more: "" });
    expect([stepOf(s), backFrom(s)]).toEqual([1, "tell"]);
    // um texto comprido pode ser uma história que não foi entendida: não some
    const long = "faço bolo ".repeat(40).trim();
    expect(long.length).toBeGreaterThan(MAX_QUESTION);
    expect(takeAnswer({ ...START, story: long }, long, answer(), "tell").story).toBe(long);
  });
  it("no meio de um plano: a sugestão e o que foi digitado continuam, e voltar leva a ela", () => {
    const was = { ...type(open(), "a", { answers: { price: "12" } }), change: "como coloco foto?", replies: { q: { text: "Sim", own: false } } };
    const s = takeAnswer(was, "como coloco foto?", answer(), "plan");
    expect(s).toMatchObject({ stage: "answer", change: "", story: talk.story, talk, replies: was.replies });
    expect([s.plan, s.edits]).toEqual([was.plan, was.edits]);
    expect([stepOf(s), backFrom(s)]).toEqual([2, "plan"]);
    expect(stepOf(open())).toBe(1);
    expect(stepOf({ ...START, stage: "topics" })).toBe(1);
  });
  it("perguntou no começo tendo uma sugestão: a história dela volta para a caixa", () => {
    const s = takeAnswer({ ...open(), stage: "tell", story: "e a entrega?" }, "e a entrega?", answer(), "tell");
    expect([s.story, s.plan !== null, backFrom(s)]).toEqual([talk.story, true, "tell"]);
  });
  it("a próxima mensagem: do plano, é pedido sobre a sugestão; do começo, é conversa nova", () => {
    const fromPlan = { ...takeAnswer(open(), "x", answer(), "plan"), more: " também vendo por quilo " };
    expect(moreTalk(fromPlan)).toMatchObject({ story: talk.story, turns: [{ question: "", answer: "também vendo por quilo" }], before: { lead: "items" } });
    const fresh = { ...takeAnswer({ ...START, story: "x" }, "x", answer(), "tell"), more: " vendo  bolo " };
    expect(moreTalk(fresh)).toEqual({ story: "vendo bolo", turns: [] });
    // sem lugar para mais um pedido, começa outra conversa em vez de ser recusada
    const full = { ...fromPlan, talk: { story: "abc", turns: Array.from({ length: MAX_TURNS }, () => ({ question: "", answer: "x" })) } };
    expect(moreTalk(full)).toEqual({ story: "também vendo por quilo", turns: [] });
  });
  it("veio uma sugestão: a resposta sai da frente, e a caixa fica com a história que valeu", () => {
    const s = takePlan(takeAnswer({ ...START, story: "x" }, "x", answer(), "tell"), { story: "vendo bolo", turns: [] }, plan());
    expect([s.stage, s.answer, s.more, s.story]).toEqual(["plan", null, "", "vendo bolo"]);
  });
  it("guardada na aba: volta igual, com ou sem plano; quebrada, não derruba a tela", () => {
    const alone = takeAnswer({ ...START, story: "x" }, "a foto não vai", answer(), "tell");
    expect(parseGuide(JSON.stringify(alone))).toEqual(alone);
    const mid = takeAnswer(open(), "como coloco foto?", answer({ answer: "" }), "plan");
    expect(parseGuide(JSON.stringify(mid))).toEqual(mid);
    expect(parseGuide(JSON.stringify({ ...mid, answer: { question: 3 } }))).toMatchObject({ stage: "plan", answer: null });
    expect(parseGuide(JSON.stringify({ ...alone, answer: null })).stage).toBe("tell");
    // dizia voltar para um plano que não existe mais
    expect(parseGuide(JSON.stringify({ ...alone, answer: { ...alone.answer, from: "plan" } })).answer?.from).toBe("tell");
    expect(parseGuide(JSON.stringify({ ...START, stage: "topics" })).stage).toBe("topics");
  });
  it("sugestão guardada antes desta versão ganha o que faltava", () => {
    const old = JSON.parse(JSON.stringify(open(plan({ works: [{ title: "Bolo", kind: "GALLERY", tip: "t", shots: [], text: "" }] }))));
    delete old.plan.works[0].shots;
    delete old.plan.works[0].text;
    delete old.plan.items[0].existsId;
    old.talk.before = "estranho";
    const s = parseGuide(JSON.stringify(old));
    expect(s.plan!.works[0]).toMatchObject({ shots: [], text: "" });
    expect(s.plan!.items[0].existsId).toBeNull();
    expect(s.talk).toEqual(talk);
  });
});

describe("exemplos de dúvida", () => {
  it("todo ramo tem dois, que servem para ele", () => {
    for (const t of ["sweets", "food", "fashion", "retail", ...SERVICE_KINDS.map((k) => cleanServiceKind(k.id)!)] as const) {
      const list = askExamples(t);
      expect(list, t).toHaveLength(2);
      for (const e of list) expect(e.label.length, e.label).toBeLessThanOrEqual(30);
    }
    expect(askExamples("food")[0].text).toMatch(/meio a meio/);
    expect(askExamples("health").map((e) => e.text).join(" ")).not.toMatch(/antes e depois|meio a meio/i);
  });
});
