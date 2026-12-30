/** Assistente por profissão: o que muda quando se sabe o que a pessoa faz. Sem profissão, nada muda. */
import { describe, expect, it } from "vitest";
import type { ChargeTrade } from "@/lib/charge-mode";
import { centsToInput } from "@/lib/format";
import { guideText } from "@/lib/store-guide/agent";
import { readBefore } from "@/lib/store-guide/before";
import { cleanPlan } from "@/lib/store-guide/clean";
import { handleGuide, type GuideDeps } from "@/lib/store-guide/handle";
import { localPlan, localReply } from "@/lib/store-guide/local";
import { pickProduct, readPick } from "@/lib/store-guide/pick";
import { EFFECTS, byRules, craftScreen, craftFor } from "@/lib/store-guide/trade";
import { isAnswer, type GuideItem, type GuidePlan, type GuideReply, type GuideStore, type GuideTalk } from "@/lib/store-guide/types";
import { PACKS, type PackId } from "@/lib/trade-packs";

const KIND: Record<string, ChargeTrade> = { beauty: "beauty", pet: "pet", auto: "auto", install: "install", health: "health", project: "project", photo: "photo", other: "other" };
const store = (pack: PackId | null = null, over: Partial<GuideStore> = {}): GuideStore => {
  const trade = pack ? KIND[PACKS[pack].kind] : "other";
  return { trade, category: "Serviços", service: true, health: trade === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], pack, ...over };
};
const talk = (story: string, ...turns: [string, string][]): GuideTalk => ({ story, turns: turns.map(([question, answer]) => ({ question, answer })) });
const show = (i: GuideItem) => [i.name, i.fix.mode, i.fix.price ? centsToInput(i.fix.price) : "", i.minutes ?? "", i.returnDays ?? ""].join("|");
const prices = (p: GuidePlan) => p.items.flatMap((i) => [i.fix.price, ...(i.fix.packs ?? []).map((x) => x.price), ...i.asks.map((a) => a.value)]).filter((x) => x != null);
const text = (p: GuidePlan) => JSON.stringify([p.heard, p.advice, p.asks, p.items.map((i) => [i.name, i.why, i.description]), p.works, p.steps]);
const asPlan = (r: GuideReply | null): GuidePlan => {
  if (!r || !("items" in r)) throw new Error(JSON.stringify(r));
  return r;
};
/** a sugestão que está na tela, como volta do navegador */
const seen = (p: GuidePlan) => readBefore(JSON.parse(JSON.stringify({ lead: p.lead, items: p.items.map((i) => ({ ...i, on: !i.off })), works: p.works.map((w) => w.title), steps: p.steps.map((s) => s.id) })))!;
const answer = (p: GuidePlan, t: GuideTalk, s: GuideStore, said: string): GuidePlan => asPlan(localReply({ story: t.story, turns: [...t.turns, { question: p.asks[0].question, answer: said }], before: seen(p) }, s));

const NUTRI = ["Consulta nutricional|fixed||60|30", "Retorno|fixed||30|30", "Avaliação corporal|fixed||30|60"];

describe("sem IA: a lista da profissão", () => {
  it.each([
    ["só a profissão, em loja que não disse a dela", "Sou nutricionista", null],
    ["a profissão já gravada e um pedido", "Montar minha lista de consultas.", "nutri"],
    ["pedido com as palavras da pessoa", "me ajuda a montar minha lista de serviços", "nutri"],
  ] as [string, string, PackId | null][])("%s", (_x, story, pack) => {
    const p = asPlan(localReply(talk(story), store(pack, { trade: "health", health: true })));
    expect(p.items.map(show)).toEqual(NUTRI);
    expect(p.items.map((i) => i.section)).toEqual(["Consultas", "Consultas", "Avaliações"]);
    expect(prices(p)).toEqual([]);
    expect(p.items.every((i) => i.common)).toBe(true);
    expect(p.items[0].asks).toMatchObject([{ key: "price", kind: "money", required: true }]);
  });

  it("consulta e retorno: ficam os nomes dela, com tempo, seção e volta", () => {
    const p = asPlan(localReply(talk("atendo consulta e retorno"), store("nutri")));
    expect(p.items.map(show)).toEqual(["Consulta|fixed||60|30", "Retorno|fixed||30|30"]);
    expect(p.items.map((i) => i.section)).toEqual(["Consultas", "Consultas"]);
  });

  it("faço unha: a lista da manicure, com os principais marcados", () => {
    for (const s of [store(null, { trade: "beauty" }), store("unhas"), store("cabelo")]) {
      const p = asPlan(localReply(talk("faço unha"), s));
      expect(p.items.map((i) => i.name)).toEqual(PACKS.unhas.services.map((x) => x.name));
      expect(p.items.map((i) => Boolean(i.off))).toEqual([false, false, false, true, true, true]);
      expect(p.items[0]).toMatchObject({ minutes: 45, returnDays: 15 });
      expect(p.items[3]).toMatchObject({ fix: { mode: "from" }, minutes: 120, returnDays: 20 });
    }
  });

  it("disse a profissão e nada que dê um item: ainda assim sai a lista", () => {
    for (const [story, id] of [["sou veterinária", "veterinaria"], ["sou advogada, cobro 300 a hora", "advogado"], ["quero uma lista de serviços", "eletricista"]] as [string, PackId][])
      expect(localPlan(talk(story), store(id)).items.map((i) => i.name), story).toEqual(PACKS[id].services.map((s) => s.name));
  });

  it("não entendeu: oferece a lista da profissão, sem exemplo de comida", () => {
    const [s, t] = [store("nutri"), talk("oi tudo bem com vocês")];
    const p = localPlan(t, s);
    expect(p.items).toEqual([]);
    expect(p.asks).toMatchObject([{ question: "Posso montar sua lista de consultas?" }]);
    expect(text(p)).not.toMatch(/bolo|comida|fatia/i);
    expect(localPlan(talk(t.story, [p.asks[0].question, p.asks[0].options[0]]), s).items.map(show)).toEqual(NUTRI);
  });

  it("profissão contada numa loja que vende outra coisa não muda os itens nem traz regra dela", () => {
    const p = asPlan(localReply(talk("Sou dentista mas aqui vendo bolo de pote 10"), store(null, { trade: "sweets", service: false })));
    expect(p.items.map((i) => i.name)).toEqual(["Bolo de pote"]);
    expect(p.advice).not.toContain("conselho");
    const ai = run(talk("Sou dentista mas aqui vendo bolo de pote 10"), store(null, { trade: "sweets", service: false }), raw({ service: "health", items: [item("Bolo de pote", { price: "10" })] }));
    expect(ai.items[0].fix.price).toBe(1000);
    expect(ai.advice).not.toContain("conselho");
  });

  it("consulta online e corte: o tempo de costume do serviço parecido", () => {
    expect(localPlan(talk("quero cadastrar consulta online"), store("nutri")).items[0]).toMatchObject({ name: "Consulta online", minutes: 60 });
    expect(localPlan(talk("corte 35 e barba 25"), store("barbeiro")).items[0]).toMatchObject({ name: "Corte", section: "Cabelo", fix: { price: 3500 } });
  });

  it("em loja de produto, quem conta a profissão recebe a lista e a oferta de atender como serviço", () => {
    const p = localPlan(talk("Sou dentista"), store(null, { trade: "retail", service: false }));
    expect(p.asService).toBe("health");
    expect(p.items).toHaveLength(PACKS.dentist.services.length);
  });

  it("quem já contou os itens e os preços fica com eles, só com o tempo de costume", () => {
    const p = localPlan(talk("Sou manicure. Faço pé e mão por 50, unha em gel 120 e leva 1h30"), store("unhas"));
    expect(p.items.map(show)).toEqual(["Pé e mão|fixed|50,00|90|15", "Unha em gel|fixed|120,00|90|20"]);
    expect(p.asks).toEqual([]);
  });

  it("item que não é da profissão continua como sempre foi", () => {
    const p = localPlan(talk("Sou nutricionista. Consulta 200 e palestra 500"), store("nutri"));
    expect(p.items[1]).toMatchObject({ name: "Palestra", minutes: null });
    expect(p.items[1].common).toBeUndefined();
  });

  it("profissão diferente da gravada: vale a que ela contou", () => {
    const s = store("nutri");
    expect(craftFor(talk("Sou psicóloga"), s)?.id).toBe("psico");
    expect(localPlan(talk("Sou psicóloga"), s).items.map((i) => i.name)).toEqual(PACKS.psico.services.map((x) => x.name));
    expect(s.pack).toBe("nutri");
    expect(craftFor(talk("sou nutricionista", ["", "na verdade sou fisioterapeuta"]), s)?.id).toBe("fisio");
  });

  it.each(["não sou nutricionista", "sou filha de dentista", "sou nova aqui", "tenho uma loja de roupas", "vendo bolo de pote", "vendo cadeira de barbeiro", "sou secretária de dentista"])("não é a profissão de quem escreve: %s", (story) => {
    expect(craftFor(talk(story), store(null))).toBeNull();
  });

  it.each(["Vendo marmita e suco", "Faço bolo de festa", "Vendo vestido do P ao GG", "Vendo carros usados", "Tenho escola de inglês com mensalidade"])("sem profissão, nada novo aparece: %s", (story) => {
    for (const s of [store(null, { trade: "food", service: false }), store(null)]) {
      const p = localPlan(talk(story), s);
      expect(p.items.some((i) => i.common || i.off || i.returnDays)).toBe(false);
      expect(p.asks.some((a) => a.id.startsWith("oficio"))).toBe(false);
    }
  });

  it.each(Object.keys(PACKS) as PackId[])("%s: a lista sai inteira, no jeito de cobrar certo e sem preço nenhum", (id) => {
    const pack = PACKS[id];
    const p = asPlan(localReply(talk(craftScreen(pack).taps[0].text), store(id)));
    expect(p.items.map((i) => i.name)).toEqual(pack.services.map((s) => s.name));
    pack.services.forEach((s, n) => {
      const i = p.items[n];
      const month = s.priceType === "FIXED" && / do mês$/.test(s.name);
      const mode = pack.careful.quoteOnly || s.priceType === "QUOTE" ? "quote" : month || s.packs ? "qty" : s.unit ? "measure" : s.priceType === "FROM" ? "from" : "fixed";
      expect([i.name, i.fix.mode, i.fix.unit ?? null, i.minutes, i.returnDays ?? null]).toEqual([s.name, mode, mode === "measure" ? s.unit : null, s.unit === "hora" || s.unit === "diaria" ? null : s.durationMin, s.returnDays ?? null]);
      expect(i.fix.packs?.map((x) => x.name) ?? null).toEqual(mode !== "qty" ? null : month ? ["1 mês", "3 meses", "6 meses"] : s.packs!.map(([name]) => name));
      expect(i.monthly ?? null).toEqual(month ? { visits: null } : null);
    });
    expect(prices(p)).toEqual([]);
    expect(text(p)).not.toMatch(/R\$|—|–/);
  });

  it.each(Object.keys(PACKS) as PackId[])("%s: todo toque pronto monta alguma coisa", (id) => {
    const { taps } = craftScreen(PACKS[id]);
    expect(taps.length).toBeGreaterThanOrEqual(1);
    for (const t of taps) {
      const r = localReply(talk(t.text), store(id));
      if (t.text.endsWith("?")) {
        expect(isAnswer(r) && r.answer, t.text).toMatch(/hor[aá]rio/);
        continue;
      }
      expect(isAnswer(r), t.text).toBe(false);
      expect(asPlan(r).items.length, t.text).toBeGreaterThan(0);
      expect(prices(asPlan(r))).toEqual([]);
    }
  });

  it("cobrar pacote: a sessão e o pacote, com o preço em branco", () => {
    const p = asPlan(localReply(talk("Cobrar pacote de sessões."), store("fisio")));
    expect(p.items.map((i) => i.name)).toEqual(["Sessão de fisioterapia", "Pacote de sessões"]);
    expect(p.items[1].fix).toMatchObject({ mode: "qty", packs: [{ units: 5 }, { units: 10 }] });
  });
});

describe("sem IA: uma pergunta por vez, e a resposta muda a lista", () => {
  it("vem uma só, com botões, e a próxima depois da resposta", () => {
    const [s, t] = [store("fisio"), talk("Montar minha lista de sessões.")];
    const p = asPlan(localReply(t, s));
    expect(p.asks).toHaveLength(1);
    expect(p.asks[0]).toMatchObject({ question: "Como você atende?", options: ["No consultório", "Em casa", "Online", "Mais de um jeito"] });
    const next = answer(p, t, s, "No consultório");
    expect(next.items.map((i) => i.name)).not.toContain("Atendimento em casa");
    expect(next.asks.map((a) => a.question)).toEqual(["Você faz pacote de sessões?"]);
  });

  it("pacote: sim coloca o pacote; aula de pilates: não tira a aula. O que ela digitou fica", () => {
    const s = store("fisio");
    const t = talk("Montar minha lista de sessões.", ["Como você atende?", "Online"]);
    const p = localPlan(t, s);
    const b = seen(p);
    b.items[1] = { ...b.items[1], fix: { ...b.items[1].fix, price: 9000 } };
    const got = asPlan(localReply({ story: t.story, turns: [...t.turns, { question: "Você faz pacote de sessões?", answer: "Sim" }], before: b }, s));
    expect(got.items.at(-1)).toMatchObject({ name: "Pacote de sessões", fix: { mode: "qty" }, common: true });
    expect(got.items.find((i) => i.name === "Sessão de fisioterapia")?.fix.price).toBe(9000);
    const no = asPlan(localReply({ story: t.story, turns: [...t.turns, { question: "Dá aula de pilates?", answer: "Não" }], before: b }, s));
    expect(no.items.map((i) => i.name)).not.toContain("Aula de pilates");
  });

  it("retorno incluso na consulta: some da lista e aparece na descrição", () => {
    const [s, t] = [store("nutri"), talk("Montar minha lista de consultas.")];
    const p = localPlan(talk(t.story, ["O retorno está incluso na consulta?", "Sim"]), s);
    expect(p.items.map((i) => i.name)).toEqual(["Consulta nutricional", "Avaliação corporal"]);
    expect(p.items[0].description).toContain("Retorno incluso.");
  });

  it("não pergunta o que já foi contado, nem a mesma coisa duas vezes", () => {
    const p = localPlan(talk("Sou nutricionista e atendo online"), store("nutri"));
    expect(p.asks.map((a) => a.question)).not.toContain("Como você atende?");
    const all = localPlan(talk("Montar minha lista de consultas.", ["Como você atende?", ""]), store("nutri"));
    expect(all.asks.map((a) => a.question)).not.toContain("Como você atende?");
  });

  it("toda pergunta e resposta que muda a lista existe no pacote, e todo item citado também", () => {
    for (const [id, asks] of Object.entries(EFFECTS)) {
      const pack = PACKS[id as PackId];
      for (const [ask, choices] of Object.entries(asks)) {
        const found = pack.asks.find((a) => a.id === ask);
        expect(found, `${id}.${ask}`).toBeDefined();
        for (const [choice, effect] of Object.entries(choices)) {
          expect(found!.choices, `${id}.${ask}`).toContain(choice);
          for (const name of effect.drop ?? []) expect(pack.services.map((s) => s.name), `${id}.${ask}`).toContain(name);
        }
      }
    }
  });

  it("para sozinho: nunca passa de quatro perguntas", () => {
    for (const id of Object.keys(PACKS) as PackId[]) {
      const s = store(id);
      let t = talk(craftScreen(PACKS[id]).taps[0].text);
      let n = 0;
      for (let p = localPlan(t, s); p.asks.length; p = localPlan(t, s)) {
        expect(p.asks).toHaveLength(1);
        expect(p.asks[0].options.length).toBeGreaterThanOrEqual(2);
        t = { ...t, turns: [...t.turns, { question: p.asks[0].question, answer: p.asks[0].options[0] }] };
        expect(++n, id).toBeLessThanOrEqual(4);
      }
    }
  });
});

describe("cuidados da profissão", () => {
  it("advogado: nem o preço que ela escreveu vai para a página", () => {
    const p = asPlan(localReply(talk("Sou advogada. Consulta 300 reais e análise de contrato 500"), store("advogado")));
    expect(p.items.map((i) => i.fix)).toEqual([{ mode: "quote" }, { mode: "quote" }]);
    expect(prices(p)).toEqual([]);
    expect(p.advice).toContain(PACKS.advogado.careful.note);
    expect(p.works).toEqual([]);
    expect(p.steps.map((s) => s.id)).not.toContain("works");
  });

  it("dentista: o assistente não pede preço; o que ela escreveu fica, com o aviso", () => {
    const p = localPlan(talk("Sou dentista. Consulta 150, clareamento"), store("dentist"));
    expect(p.items.map((i) => [i.name, i.fix.mode, i.fix.price ?? 0])).toEqual([["Consulta", "fixed", 15000], ["Clareamento", "quote", 0]]);
    expect(p.advice).toContain(PACKS.dentist.careful.note);
  });

  it("continua sob orçamento depois de outra pergunta", () => {
    const [s, t] = [store("advogado"), talk("Montar minha lista de consultas.")];
    const next = answer(localPlan(t, s), t, s, "Online");
    expect(next.items.length).toBeGreaterThan(0);
    expect(next.items.every((i) => i.fix.mode === "quote" && !i.asks.length)).toBe(true);
  });

  it("promoção pedida por quem não pode: o passo some e o motivo aparece", () => {
    const p = localPlan(talk("Sou nutricionista. Consulta 200, quero fazer promoção com desconto"), store("nutri"));
    expect(p.steps.map((s) => s.id)).not.toContain("deals");
    expect(p.advice).toContain(PACKS.nutri.careful.note);
    // quem pode continua vendo
    expect(localPlan(talk("Sou barbeiro. Corte 35, quero fazer promoção"), store("barbeiro")).steps.map((s) => s.id)).toContain("deals");
  });

  it("dúvida de promoção também leva o aviso", () => {
    const r = localReply(talk("como faço uma promoção?"), store("nutri"));
    expect(isAnswer(r) && r.answer).toContain(PACKS.nutri.careful.note);
    const other = localReply(talk("como faço uma promoção?"), store("barbeiro"));
    expect(isAnswer(other) && other.answer).not.toContain("conselho");
  });
});

/* ------------------------------ com IA ------------------------------ */

const item = (name: string, over: Record<string, unknown> = {}) => ({ name, description: "", section: "", why: "", mode: "fixed", unit: "", price: "", packs: [], choices: null, minutes: 0, leadDays: 0, ...over });
const raw = (over: Record<string, unknown> = {}) => ({ possible: true, message: "", heard: "Você atende.", lead: "items", advice: "Confira e coloque na loja.", service: "", asks: [], items: [], works: [], steps: [], ...over });
const run = (t: GuideTalk, s: GuideStore, r: unknown) => asPlan(cleanPlan(t, s, r));
const dataOf = (t: string) => JSON.parse(t.slice(t.indexOf("<caso>") + 6, t.indexOf("</caso>")));

describe("com IA: o que vai no caso", () => {
  it("profissão, serviços de costume sem preço, perguntas e cuidados; só no caso", () => {
    const { profissao } = dataOf(guideText(talk("quero cadastrar meus serviços"), store("nutri")));
    expect(profissao.nome).toBe("Nutricionista");
    expect(profissao.costuma_oferecer[0]).toEqual({ name: "Consulta nutricional", section: "Consultas", mode: "fixed", minutes: 60, volta_em_dias: 30 });
    expect(profissao.perguntas_que_valem).toContain("Como você atende?");
    expect(profissao.cuidados.join(" ")).toMatch(/promoção/);
    expect(JSON.stringify(profissao)).not.toMatch(/18000|180,00|R\$/);
    expect(dataOf(guideText(talk("Sou advogada"), store("nutri"))).profissao.nome).toBe("Advogado(a)");
  });
  it("sem profissão, o texto é o mesmo de antes", () => {
    const t = talk("Faço bolo de festa");
    const [a, b] = [store(null), store(null)];
    delete b.pack;
    expect(guideText(t, a)).toBe(guideText(t, b));
    expect(guideText(t, a)).not.toMatch(/profissao/);
  });
});

describe("com IA: a resposta passa pelos cuidados", () => {
  const S = store("nutri");
  it("promoção, resultado e antes e depois saem dos textos, das perguntas e dos passos", () => {
    const p = run(talk("Sou nutricionista, faço consulta"), S, raw({
      advice: "Comece pela consulta. Faça uma promoção de abertura. Mostre o antes e depois dos pacientes. Ofereça um brinde.",
      items: [item("Consulta", { description: "Consulta com plano alimentar. Resultado garantido. Desconto na primeira." })],
      asks: [{ question: "Quer dar desconto na primeira consulta?", options: ["Sim", "Não"] }, { question: "Você atende online?", options: ["Sim", "Não"] }],
      works: [{ title: "Antes e depois de paciente", before_after: true, tip: "", shots: [], text: "" }],
      steps: [{ id: "deals", why: "Atrai gente." }, { id: "agenda", why: "O cliente marca." }],
    }));
    expect(text(p)).not.toMatch(/promoç|brinde|desconto|antes e depois|garanti/i);
    expect(p.asks.map((a) => a.question)).toEqual(["Você atende online?"]);
    expect(p.steps.map((s) => s.id)).toEqual(["agenda"]);
    expect(p.works).toEqual([]);
  });
  it("veterinária: sem antes e depois, mesmo fora da saúde", () => {
    const p = run(talk("Sou veterinária, faço consulta e castração"), store("veterinaria"), raw({ items: [item("Consulta")], works: [{ title: "Cirurgia", before_after: true, tip: "", shots: [], text: "" }] }));
    expect(p.works.every((w) => w.kind === "GALLERY")).toBe(true);
    expect(p.items[0].fix).toEqual({ mode: "quote" });
  });
  it("advogado: preço vira pedido de orçamento, e a pergunta de valor sai", () => {
    const p = run(talk("Sou advogada. Consulta 300 reais"), store("advogado"), raw({ advice: "A consulta de 300 reais é um bom começo. Marque um horário.", items: [item("Consulta", { price: "300" })], asks: [{ question: "Quanto custa a consulta online?", options: ["Até 200", "Mais de 200"] }], works: [{ title: "Causa ganha", before_after: false, tip: "", shots: [], text: "" }] }));
    expect(p.items[0]).toMatchObject({ fix: { mode: "quote" }, asks: [], minutes: 60 });
    expect(p.asks).toEqual([]);
    expect(p.works).toEqual([]);
    expect(p.advice).not.toMatch(/300/);
    expect(p.advice).toContain(PACKS.advogado.careful.note);
  });
  it("tempo, seção e volta que faltam vêm do pacote; o preço, nunca", () => {
    const p = run(talk("Sou nutricionista, faço consulta e retorno"), S, raw({ items: [item("Consulta", { price: "180" }), item("Retorno", { price: "90,00", minutes: 45 })] }));
    expect(p.items.map(show)).toEqual(["Consulta|fixed||60|30", "Retorno|fixed||30|30"]);
    expect(prices(p)).toEqual([]);
  });
  it("o que a loja disse vale mais que o costume", () => {
    const p = run(talk("Sou nutricionista, faço consulta de 45 minutos por 200"), S, raw({ items: [item("Consulta", { price: "200", minutes: 45, section: "Atendimento" })] }));
    expect(p.items[0]).toMatchObject({ minutes: 45, section: "Atendimento", fix: { price: 20_000 } });
  });
  it("a IA não montou nada para quem só disse a profissão: entra a lista", () => {
    expect(run(talk("Sou nutricionista"), S, raw({ lead: "items", steps: [{ id: "agenda", why: "" }] })).items.map(show)).toEqual(NUTRI);
  });
  it("sem profissão, os mesmos textos passam", () => {
    const p = run(talk("Faço corte por 35 e quero promoção"), store(null, { trade: "beauty" }), raw({ advice: "Faça uma promoção na terça.", items: [item("Corte", { price: "35" })], steps: [{ id: "deals", why: "" }] }));
    expect(p.advice).toContain("promoção");
    expect(p.steps.map((s) => s.id)).toContain("deals");
  });
});

describe("toque pronto e resposta de botão não gastam a IA", () => {
  const deps = (s: GuideStore, calls: string[]): GuideDeps => ({
    enabled: () => true, active: async () => true, tries: async () => true, shop: async () => s, deeds: async () => null,
    limit: async () => (calls.push("limit"), true), back: async () => {}, ask: async () => (calls.push("ask"), raw()),
    clean: (t, x, r) => cleanPlan(t, x, r), local: localReply,
  });
  const send = (body: unknown, s: GuideStore, calls: string[]) => handleGuide({ id: "u", role: "MERCHANT" }, { length: 500, read: async () => body }, deps(s, calls));
  it("a lista sai na hora; história de verdade vai para a IA", async () => {
    const calls: string[] = [];
    const s = store("nutri");
    const r = await send({ story: "Montar minha lista de consultas.", turns: [] }, s, calls);
    expect(calls).toEqual([]);
    expect(r).toMatchObject({ status: 200, json: { source: "rules" } });
    const p = asPlan(r.json as GuideReply);
    await send({ story: "Montar minha lista de consultas.", turns: [{ question: p.asks[0].question, answer: "Online" }], before: seen(p) }, s, calls);
    expect(calls).toEqual([]);
    // escreveu do próprio jeito: a IA entende melhor
    await send({ story: "Montar minha lista de consultas.", turns: [{ question: p.asks[0].question, answer: "depende do dia da semana" }], before: seen(p) }, s, calls);
    await send({ story: "Atendo consulta e retorno", turns: [] }, s, calls);
    expect(calls).toEqual(["limit", "ask", "limit", "ask"]);
  });
  it("sem profissão gravada, o mesmo texto vai para a IA", () => {
    expect(byRules(talk("Montar minha lista de consultas."), store(null))).toBe(false);
  });
});

describe("da tela para a loja", () => {
  const base = { name: "Consulta", description: "", section: "Consultas", fix: { mode: "fixed", price: 18_000 }, asks: [], answers: {}, minutes: 60, leadDays: null };
  it("a volta do cliente vai junto, só com valor que o cadastro aceita", () => {
    const made = (days: unknown, trade: ChargeTrade = "health") => {
      const r = pickProduct(readPick({ ...base, returnDays: days }, trade)!, trade);
      if (!r.ok) throw new Error("erro");
      return r.data.returnDays;
    };
    expect(made(30)).toBe(30);
    expect(made(31)).toBeNull();
    expect(made(undefined)).toBeNull();
    expect(made("30")).toBeNull();
    expect(made(30, "retail")).toBeNull();
  });
  it("e não se perde quando a pessoa pede outra mudança", () => {
    const s = store("nutri");
    const p = localPlan(talk("Montar minha lista de consultas."), s);
    const got = asPlan(localReply({ story: "Montar minha lista de consultas.", turns: [{ question: "", answer: "tira a avaliação corporal" }], before: seen(p) }, s));
    expect(got.items.map(show)).toEqual(NUTRI.slice(0, 2));
    expect(got.items[0].common).toBe(true);
  });
});
