/** Assistente: o que a tela guarda entre uma sugestão e outra, o que vai para a IA e o que vai para a loja. */
import { describe, expect, it } from "vitest";
import { CHARGE_MODES } from "@/lib/charge-mode";
import { askRounds } from "@/lib/store-guide/clean";
import { MAX_ASK_ROUNDS, MAX_STORY, MAX_TURNS, MIN_STORY } from "@/lib/store-guide/limits";
import { completeFix } from "@/lib/item-check/types";
import { STEP_INFO } from "@/lib/store-guide/steps";
import type { GuideItem, GuidePlan } from "@/lib/store-guide/types";
import { cleanServiceKind, SERVICE_KINDS } from "@/lib/service-kinds";
import { START, collectPicks, countOn, errorsById, fieldId, planSteps, lookOf, needsService, nextTalk, parseGuide, replyText, storyError, takePlan, talkFull, thinkingText, waitStep, wayText, type GuideState } from "@/components/painel/guide/guide-state";
import { storyExamples } from "@/components/painel/guide/guide-examples";

const flat = (s: string) => s.replaceAll("\u00a0", " ");
const item = (o: Partial<GuideItem> = {}): GuideItem => ({
  id: "a", name: "Fatia de bolo", description: "", section: "Bolos", why: "Tem um preço certo.", fix: { mode: "fixed" },
  asks: [{ key: "price", label: "Qual é o preço de uma fatia?", kind: "money", required: true }], minutes: null, leadDays: null, exists: false, existsId: null, ...o,
});
const cento = item({ id: "b", name: "Brigadeiro", fix: { mode: "qty", packs: [{ name: "Meio cento", units: 50 }, { name: "Cento", units: 100 }] }, asks: [{ key: "pack:50", label: "Qual é o preço de meio cento?", kind: "money", required: false }, { key: "pack:100", label: "Qual é o preço de um cento?", kind: "money", required: true }] });
const plan = (o: Partial<GuidePlan> = {}): GuidePlan => ({ heard: "Você faz bolos.", lead: "items", advice: "Comece pelas fatias.", asks: [], items: [item(), cento], works: [], steps: [], asService: null, source: "ai", ...o });
const talk = { story: "faço bolo e brigadeiro", turns: [] };
const open = (p = plan(), from: GuideState = START): GuideState => takePlan({ ...from, story: talk.story }, talk, p);
const type = (s: GuideState, id: string, patch: Partial<GuideState["edits"][string]>): GuideState => ({ ...s, edits: { ...s.edits, [id]: { ...s.edits[id], ...patch } } });

describe("sugestão nova na tela", () => {
  it("tudo marcado, menos o que já existe na loja", () => {
    const s = open(plan({ items: [item(), item({ id: "x", name: "Torta", exists: true })] }));
    expect(s.stage).toBe("plan");
    expect(s.edits.a).toEqual({ on: true, name: "Fatia de bolo", answers: {} });
    expect(s.edits.x.on).toBe(false);
    expect(countOn(s)).toBe(1);
  });

  it("mudou alguma coisa: o que a pessoa digitou continua no item de mesmo nome, com outro id", () => {
    let s = type(open(), "a", { answers: { price: "12" } });
    s = type(s, "b", { on: false, name: "Brigadeiro gourmet" });
    s = { ...s, change: "tira o recheio", replies: { q: { text: "Sim", own: false } } };
    const next = takePlan(s, { ...talk, turns: [{ question: "", answer: "x" }] }, plan({ items: [{ ...cento, id: "1" }, item({ id: "2", name: "fatia de  Bolo" }), item({ id: "3", name: "Pudim" })] }));
    expect(next.edits["2"]).toMatchObject({ on: true, answers: { price: "12" } });
    expect(next.edits["1"]).toMatchObject({ on: false, name: "Brigadeiro gourmet" });
    expect(next.edits["3"]).toEqual({ on: true, name: "Pudim", answers: {} });
    // as respostas e o pedido já foram: os campos voltam vazios
    expect([next.change, next.replies]).toEqual(["", {}]);
  });

  it("a IA devolveu o nome que a pessoa tinha escrito: também é o mesmo item", () => {
    const s = type(open(), "a", { name: "Fatia da casa", answers: { price: "9" } });
    expect(takePlan(s, talk, plan({ items: [item({ id: "z", name: "Fatia da casa" })] })).edits.z.answers).toEqual({ price: "9" });
  });

  it("preço de uma unidade não vira preço do quilo, e pergunta que sumiu não volta", () => {
    const s = type(open(), "a", { answers: { price: "12", flavors: "coco, leite" } });
    const kilo = item({ fix: { mode: "measure", unit: "kg" }, asks: [{ key: "price", label: "Qual é o preço do kg?", kind: "money", required: true }, { key: "flavors", label: "Quais?", kind: "names", required: false }] });
    expect(takePlan(s, talk, plan({ items: [kilo] })).edits.a.answers).toEqual({ flavors: "coco, leite" });
    expect(takePlan(s, talk, plan({ items: [item({ fix: { mode: "fixed", price: 1500 }, asks: [] })] })).edits.a.answers).toEqual({});
  });

  it("item que passou a existir na loja sai da marcação", () => {
    expect(takePlan(open(), talk, plan({ items: [item({ exists: true })] })).edits.a.on).toBe(false);
  });

  it("ligar serviço só continua ligado se a sugestão ainda for do mesmo ramo", () => {
    const s = { ...open(plan({ asService: "beauty" })), asService: true };
    expect(takePlan(s, talk, plan({ asService: "beauty" })).asService).toBe(true);
    expect(takePlan(s, talk, plan({ asService: "pet" })).asService).toBe(false);
    expect(takePlan(s, talk, plan()).asService).toBe(false);
  });
});

describe("o que vai para o assistente", () => {
  const asks = [{ id: "q1", question: "Você faz sob encomenda?", options: ["Sim", "Não"] }, { id: "q2", question: "Cobra por kg?", options: ["Sim"] }];
  it("a rodada inteira, com a pulada em branco, e o pedido de mudança por último", () => {
    const s = { ...open(plan({ asks })), replies: { q1: { text: "Sim", own: false }, q2: { text: "  ", own: true } }, change: " tira o cento " };
    expect(nextTalk(s)).toMatchObject({ story: talk.story, turns: [{ question: "Você faz sob encomenda?", answer: "Sim" }, { question: "Cobra por kg?", answer: "" }, { question: "", answer: "tira o cento" }] });
    expect(replyText(s.replies.q2)).toBe("");
  });
  it("seguiu sem responder e depois pediu uma mudança: as puladas vão junto", () => {
    const s = { ...open(plan({ asks })), skipAsks: true, change: "tira o cento" };
    expect(nextTalk(s).turns).toEqual([{ question: "Você faz sob encomenda?", answer: "" }, { question: "Cobra por kg?", answer: "" }, { question: "", answer: "tira o cento" }]);
    // sem resposta e sem pedido não há o que mandar de novo
    expect(nextTalk({ ...s, change: "" }).turns).toEqual([]);
  });
  it("responder uma de três por vez não passa de duas rodadas", () => {
    const three = (n: number) => ["a", "b", "c"].map((x) => ({ id: `${x}${n}`, question: `Pergunta ${x} da rodada ${n}?`, options: ["Sim", "Não"] }));
    let s = open(plan({ asks: three(1) }));
    let rounds = 0;
    while (askRounds(s.talk!.turns) < MAX_ASK_ROUNDS && rounds < 9) {
      rounds++;
      s = takePlan(s, nextTalk({ ...s, replies: { [s.plan!.asks[0].id]: { text: "Sim", own: false } } }), plan({ asks: three(rounds + 1) }));
    }
    expect(rounds).toBe(MAX_ASK_ROUNDS);
  });
  it("junta com as rodadas de antes e para no limite", () => {
    const many = { story: "abc", turns: Array.from({ length: MAX_TURNS - 1 }, () => ({ question: "", answer: "x" })) };
    const s = { ...takePlan(START, many, plan()), change: "mais uma" };
    expect(talkFull(s)).toBe(false);
    expect(nextTalk(s).turns).toHaveLength(MAX_TURNS);
    expect(talkFull(takePlan(START, nextTalk(s), plan()))).toBe(true);
    // sobrou um lugar: fica o que a pessoa escreveu
    const both = { ...takePlan(START, many, plan({ asks })), replies: { q1: { text: "Sim", own: false } }, change: "tira" };
    expect(nextTalk(both).turns.at(-1)).toEqual({ question: "", answer: "tira" });
    expect(nextTalk(both).turns).toHaveLength(MAX_TURNS);
  });
  it("história curta ou longa demais é dita antes de enviar", () => {
    expect(storyError("bolo")).toMatch(/pouco mais/);
    expect(storyError("  faço bolo de festa ")).toBeNull();
    expect(storyError("a".repeat(MAX_STORY + 1))).toMatch(/texto/i);
  });
  it("a espera diz em que pé está, sem percentual", () => {
    expect(waitStep(0)).toBe(0);
    expect(thinkingText(0)).toBe("Lendo o que você escreveu");
    expect(thinkingText(waitStep(5000))).toBe("Pensando no seu caso");
    expect(thinkingText(waitStep(60_000))).not.toMatch(/%|\d/);
  });
});

describe("colocar na loja", () => {
  it("manda só os marcados, com o nome editado e o que foi digitado", () => {
    let s = type(open(), "a", { name: "  Fatia  do dia ", answers: { price: "12,50" } });
    s = type(s, "b", { on: false });
    const got = collectPicks(s);
    expect(got.ok && got.ids).toEqual(["a"]);
    expect(got.ok && got.picks[0]).toMatchObject({ name: "Fatia do dia", section: "Bolos", answers: { price: "12,50" }, fix: { mode: "fixed" } });
  });
  it("falta preço: o erro de cada campo e o primeiro na ordem da tela", () => {
    const got = collectPicks(open());
    expect(got).toMatchObject({ ok: false, first: fieldId("a", "price"), errors: { a: { price: "Coloque o preço." }, b: { "pack:100": "Coloque o preço." } } });
    const nameless = collectPicks(type(open(), "a", { name: " " }));
    expect(nameless).toMatchObject({ ok: false, first: fieldId("a", "name") });
  });
  it("dois itens com o mesmo nome", () => {
    let s = type(open(), "a", { answers: { price: "5" } });
    s = type(s, "b", { name: "fatia de bôlo", answers: { "pack:100": "100" } });
    expect(collectPicks(s)).toMatchObject({ ok: false, errors: { b: { name: expect.stringMatching(/mesmo nome/) } } });
  });
  it("erro do servidor vem por posição e volta para o item certo", () => {
    expect(errorsById(["b", "a"], { 1: { price: "Coloque o preço." } })).toEqual({ a: { price: "Coloque o preço." } });
    expect(errorsById(["b"], { 7: { price: "x" } })).toEqual({});
  });
});

describe("preço que já veio escrito também se corrige", () => {
  const told = item({ fix: { mode: "fixed", price: 1200 }, asks: [] });
  it("o campo aparece preenchido, e o que a pessoa digitar vale", () => {
    const s = open(plan({ items: [told] }));
    expect(s.plan!.items[0].asks).toMatchObject([{ key: "price", kind: "money", value: 1200, required: true }]);
    const same = collectPicks(s);
    expect(same.ok && completeFix(same.picks[0].fix, same.picks[0].asks, same.picks[0].answers)).toMatchObject({ ok: true, fix: { price: 1200 } });
    const got = collectPicks(type(s, "a", { answers: { price: "15" } }));
    expect(got.ok && completeFix(got.picks[0].fix, got.picks[0].asks, got.picks[0].answers)).toMatchObject({ ok: true, fix: { price: 1500 } });
    expect(collectPicks(type(s, "a", { answers: { price: "" } }))).toMatchObject({ ok: false, errors: { a: { price: "Coloque o preço." } } });
  });
  it("cada quantidade tem o seu campo, com o rótulo do jeito de cobrar", () => {
    const asks = (i: GuideItem) => open(plan({ items: [i] })).plan!.items[0].asks;
    expect(asks({ ...cento, fix: { mode: "qty", packs: [{ name: "Meio cento", units: 50, price: 7000 }, { name: "Cento", units: 100 }] }, asks: [cento.asks[1]] }).map((a) => [a.key, a.value])).toEqual([["pack:50", 7000], ["pack:100", undefined]]);
    expect(asks(item({ fix: { mode: "measure", unit: "kg", price: 6000 }, asks: [] }))[0].label).toBe("Preço de 1 kg");
    expect(asks(item({ fix: { mode: "from", price: 6000 }, asks: [] }))[0].label).toBe("Menor preço");
    expect(asks(item({ fix: { mode: "quote", price: 6000 }, asks: [] }))).toEqual([]);
    expect(asks(item({ fix: { mode: "fixed", flavors: { title: "Tamanho", items: [{ name: "P", price: 1 }, { name: "G", price: 2 }], max: 1 } }, asks: [] })).map((a) => [a.label, a.value])).toEqual([["Preço de P", 1], ["Preço de G", 2]]);
  });
  it("a correção continua quando a sugestão nova repete o preço, e sai quando ela traz outro", () => {
    const s = type(open(plan({ items: [told] })), "a", { answers: { price: "14" } });
    expect(takePlan(s, talk, plan({ items: [told] })).edits.a.answers).toEqual({ price: "14" });
    expect(takePlan(s, talk, plan({ items: [{ ...told, fix: { mode: "fixed", price: 1500 } }] })).edits.a.answers).toEqual({});
  });
});

describe("como aparece", () => {
  it("o cliente vê: preço que falta não vira grátis, e acompanha o que se digita", () => {
    expect(lookOf(item(), "sweets", "Fatia", {}).price).toBe("");
    expect(flat(lookOf(item(), "sweets", "Fatia", { price: "12" }).price)).toBe("R$ 12,00");
    expect(lookOf(cento, "sweets", "Brigadeiro", { "pack:100": "130" }).packs.map((p) => `${p.name} ${flat(p.price)}`)).toEqual(["Cento R$ 130,00"]);
    expect(lookOf(item({ fix: { mode: "quote" }, asks: [] }), "sweets", "Mesa de festa", {}).questions.length).toBeGreaterThan(0);
  });
  it("jeito de cobrar em palavras simples", () => {
    expect(wayText(item({ fix: { mode: "measure", unit: "m2" } }), "install")).toBe("Por m²");
    for (const mode of CHARGE_MODES) expect(wayText(item({ fix: { mode } }), "food").length).toBeGreaterThan(3);
  });
  it("o caminho principal vem primeiro e não se repete nos passos", () => {
    const steps = [{ id: "hours" as const, why: "h" }, { id: "course" as const, why: "c" }, { id: "works" as const, why: "w" }];
    const place = { photoReading: true, vehicles: false, service: true };
    const ids = (p: GuidePlan, at: object = {}) => planSteps(p, { ...place, ...at }).rest.map((s) => s.id);
    expect(planSteps(plan({ lead: "items" }), place).lead).toBeNull();
    expect(planSteps(plan({ lead: "course", steps }), place).lead).toMatchObject({ id: "course", why: "c", href: STEP_INFO.course.href });
    // a sugestão não trouxe o passo: vai com o motivo padrão
    expect(planSteps(plan({ lead: "vehicles", steps }), place).lead).toMatchObject({ id: "vehicles", why: STEP_INFO.vehicles.why });
    // o principal aparece mesmo quando a loja ainda não atende como serviço, com o motivo da sugestão
    expect(planSteps(plan({ lead: "course", steps }), { ...place, service: false }).lead?.why).toBe("c");
    // a loja já trabalha sob consulta: não manda ligar de novo
    expect(planSteps(plan({ lead: "on-request" }), { ...place, onRequest: true }).lead).toBeNull();
    expect(ids(plan({ lead: "course", steps }))).toEqual(["hours", "works"]);
    // agenda e curso só abrem algo que serve depois de ligar o serviço
    expect(ids(plan({ asService: "other", steps: [{ id: "agenda", why: "" }, ...steps] }), { service: false })).toEqual(["hours", "works"]);
    // passo que não serve para esta loja não vira botão
    expect(ids(plan({ steps: [{ id: "read-menu", why: "" }, { id: "hours", why: "" }] }), { photoReading: false })).toEqual(["hours"]);
    // com ideias de trabalho, o cartão delas já tem o botão
    expect(ids(plan({ steps, works: [{ title: "Bolo de 3 andares", kind: "GALLERY", tip: "Perto da janela", shots: [], text: "" }] }))).toEqual(["hours", "course"]);
  });
});

describe("guardado na aba", () => {
  it("vai e volta igual", () => {
    const s = type(open(), "a", { answers: { price: "7" } });
    expect(parseGuide(JSON.stringify(s))).toEqual(s);
  });
  it("gravou há pouco: volta nos próximos passos; passado um tempo, no começo", () => {
    const at = 1_800_000_000_000;
    const raw = JSON.stringify({ ...open(), stage: "done", saved: { added: 2, skipped: [], at } });
    expect(parseGuide(raw, at + 5 * 60_000)).toMatchObject({ stage: "done", saved: { added: 2 } });
    expect(parseGuide(raw, at + 60 * 60_000)).toEqual(START);
    // de antes de guardar a hora
    expect(parseGuide(JSON.stringify({ ...open(), stage: "done", saved: { added: 2, skipped: [] } }), at)).toEqual(START);
  });
  it("texto quebrado ou de outra versão não derruba a tela", () => {
    for (const raw of [null, "", "{", "[]", "3", '{"stage":"plan"}', '{"stage":"done","story":"oi"}']) expect(parseGuide(raw).stage).toBe("tell");
    expect(parseGuide('{"stage":"plan","story":"faço bolo","plan":{"items":[{}]}}')).toEqual({ ...START, story: "faço bolo" });
    const bad = { ...open(), plan: plan({ items: [{ ...item(), fix: { mode: "outro" } as never }] }) };
    expect(parseGuide(JSON.stringify(bad))).toMatchObject({ stage: "tell", plan: null, story: talk.story });
    const unit = { ...open(), plan: plan({ items: [{ ...item(), fix: { mode: "measure", unit: "metro" } as never }] }) };
    expect(parseGuide(JSON.stringify(unit)).plan).toBeNull();
    // item sem o que foi digitado: volta marcado
    expect(parseGuide(JSON.stringify({ ...open(), edits: {} })).edits.a.on).toBe(true);
  });
});

describe("item por hora ou diária em loja sem atendimento de serviço", () => {
  const day = item({ id: "d", name: "Diária de pintor", fix: { mode: "measure", unit: "diaria" }, asks: [] });
  const at = (asService: "install" | null, on = false) => ({ ...takePlan(START, talk, plan({ asService, items: [item(), day] })), asService: on });
  it("pede a chave antes de mandar, e só quando ela existe, está desligada e o item está marcado", () => {
    expect(needsService(at("install"), false)).toBe(true);
    expect(needsService(at("install", true), false)).toBe(false);
    expect(needsService(at("install"), true)).toBe(false);
    expect(needsService(at(null), false)).toBe(false);
    const s = at("install");
    expect(needsService({ ...s, edits: { ...s.edits, d: { ...s.edits.d, on: false } } }, false)).toBe(false);
  });
});

describe("exemplos", () => {
  const trades = ["sweets", "food", "fashion", "retail", ...SERVICE_KINDS.map((k) => cleanServiceKind(k.id)!)] as const;
  it("todo ramo tem de 3 a 4, prontos para enviar, sem preço e sem travessão", () => {
    for (const t of trades) {
      const list = storyExamples(t);
      expect(list.length, t).toBeGreaterThanOrEqual(3);
      expect(list.length, t).toBeLessThanOrEqual(4);
      expect(new Set(list.map((e) => e.label)).size).toBe(list.length);
      for (const e of list) {
        expect(e.text.length).toBeGreaterThan(MIN_STORY);
        expect(e.label.length, e.label).toBeLessThanOrEqual(26);
        expect(`${e.label} ${e.text}`).not.toMatch(/—|R\$|\breais\b/);
      }
    }
    expect(storyExamples("health").map((e) => e.text).join(" ")).not.toMatch(/antes e depois|cura|garant/i);
  });
  it("quem vende veículo vê um exemplo de veículo primeiro", () => {
    expect(storyExamples("auto", { vehicles: true })[0].text).toMatch(/carros/);
    expect(storyExamples("auto", { vehicles: true })).toHaveLength(4);
  });
});
