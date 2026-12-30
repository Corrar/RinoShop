import { describe, expect, it } from "vitest";
import { commonTopics, groupTopics, topicsOf } from "@/components/painel/guide/guide-topics";
import { askExamples, storyExamples } from "@/components/painel/guide/guide-examples";
import type { ChargeTrade } from "@/lib/charge-mode";
import { cleanPlan } from "@/lib/store-guide/clean";
import { localReply } from "@/lib/store-guide/local";
import { topicById } from "@/lib/store-guide/topics";
import type { GuideAnswer, GuidePlan, GuideReply, GuideStore, GuideTalk } from "@/lib/store-guide/types";

const store = (trade: ChargeTrade, category: string, more: Partial<GuideStore> = {}): GuideStore => ({ trade, service: false, health: false, sellsVehicles: false, category, sections: [], existing: [], existingIds: [], ...more });
const CLOTHES = store("fashion", "moda");
const SHOES = store("fashion", "calcados");
const GIFTS = store("retail", "presentes");
const FOOD = store("food", "restaurantes");

const say = (story: string, s: GuideStore = CLOTHES): GuideReply => localReply({ story, turns: [] }, s);
const isAnswer = (r: GuideReply): r is GuideAnswer => "answer" in r;
const isPlan = (r: GuideReply): r is GuidePlan => "items" in r;
/** o assunto principal da resposta; "" = não respondeu dúvida */
const topicOf = (r: GuideReply) => (isAnswer(r) && r.answer ? r.topics[0] : "");
const sizesOf = (r: GuideReply) => (isPlan(r) ? r.items.map((i) => [i.name, i.fix.flavors?.items.map((f) => f.name).join(" ") ?? ""]) : []);

describe("dúvida de quem vende roupa, sem IA", () => {
  const SAID: [string, string][] = [
    // as frases do dono do app
    ["como cadastro roupa rápido", "roupa-rapido"],
    ["tenho muita roupa dobrada", "roupa-dobrada"],
    ["chegou mercadoria nova", "roupa-rapido"],
    ["vendi na loja, como tiro do app", "vendi-na-loja"],
    ["acabou o M", "acabou-tamanho"],
    ["peça única", "peca-unica"],
    ["conjunto", "conjunto"],
    ["como coloco tamanho e cor", "tamanho-e-cor"],
    ["quero mostrar só as novidades", "so-novidades"],
    // as mesmas dúvidas, ditas de outro jeito
    ["Como cadastro várias peças de uma vez?", "roupa-rapido"],
    ["dá pra colocar várias fotos de uma vez?", "roupa-rapido"],
    ["chegou roupa nova", "roupa-rapido"],
    ["Chegou coleção nova hoje!", "roupa-rapido"],
    ["chegaram novidades na loja", "roupa-rapido"],
    ["chegou mercadoria", "roupa-rapido"],
    ["preciso tirar foto de todas as roupas dobradas?", "roupa-dobrada"],
    ["minhas roupas ficam dobradas na prateleira, como faço?", "roupa-dobrada"],
    ["tenho muita peça parecida", "roupa-dobrada"],
    ["Vendi uma blusa na loja", "vendi-na-loja"],
    ["vendi no balcão", "vendi-na-loja"],
    ["vendi um vestido aqui na loja, como dou baixa?", "vendi-na-loja"],
    ["como dou baixa na peça?", "vendi-na-loja"],
    ["vendi sem querer a peça errada, como volto?", "vendi-na-loja"],
    ["acabou o tamanho M", "acabou-tamanho"],
    ["acabou o 38", "acabou-tamanho"],
    ["nao tenho mais o GG", "acabou-tamanho"],
    ["Vendi o último P", "acabou-tamanho"],
    ["acabou a peça, o que eu faço?", "acabou-tamanho"],
    ["chegou de novo o M, como volto?", "acabou-tamanho"],
    ["como coloco peça única?", "peca-unica"],
    ["só tenho uma de cada, como faço?", "peca-unica"],
    ["como cadastro um conjunto?", "conjunto"],
    ["vendo o conjunto junto e separado, como faço?", "conjunto"],
    ["onde coloco os tamanhos da roupa", "tamanho-e-cor"],
    ["como coloco as cores?", "tamanho-e-cor"],
    ["como coloco tamanho P M e G com preço diferente", "tamanho-e-cor"],
    ["como coloco a numeração", "tamanho-e-cor"],
    ["como controlo o estoque?", "tamanho-e-cor"],
    ["como coloco quantos tenho de cada tamanho?", "tamanho-e-cor"],
    ["onde aparecem as novidades?", "so-novidades"],
    ["como deixo a peça nova em primeiro", "so-novidades"],
  ];
  it.each(SAID)("%s", (text, id) => {
    const r = say(text);
    expect(topicOf(r)).toBe(id);
    expect((r as GuideAnswer).answer).toBe(topicById(id)!.answer);
  });

  it("vale também para a loja de calçados", () => {
    expect(topicOf(say("acabou o 38", SHOES))).toBe("acabou-tamanho");
    expect(topicOf(say("chegou mercadoria nova", SHOES))).toBe("roupa-rapido");
  });

  it("no meio da sugestão, a dúvida também é respondida", () => {
    const plan = say("Vendo vestido, blusa e calça do P ao GG");
    if (!isPlan(plan)) throw new Error("sem sugestão");
    const before = { lead: plan.lead, items: plan.items.map((i) => ({ ...i, on: true, answers: {} })), works: [], steps: [] } as unknown as GuideTalk["before"];
    const r = localReply({ story: "Vendo vestido, blusa e calça do P ao GG", turns: [{ question: "", answer: "vendi na loja, como tiro do app" }], before }, CLOTHES);
    expect(topicOf(r)).toBe("vendi-na-loja");
  });

  it("cada resposta leva à tela certa", () => {
    const href = (id: string) => topicById(id)!.href;
    expect(href("roupa-rapido")).toBe("/painel/produtos/pecas");
    expect(href("roupa-dobrada")).toBe("/painel/produtos/pecas");
    for (const id of ["vendi-na-loja", "acabou-tamanho", "tamanho-e-cor", "so-novidades"]) expect(href(id), id).toBe("/painel/produtos");
  });

  it("a orientação é a combinada: novidade uma a uma, dobrada por modelo, o resto sob consulta", () => {
    const t = topicById("roupa-dobrada")!.answer;
    expect(t).toMatch(/novidade/i);
    expect(t).toMatch(/um cadastro por modelo/i);
    expect(t).toContain("“Produtos sob consulta”");
    // roupa com quantidade por tamanho não entra em combo
    expect(topicById("conjunto")!.answer).toMatch(/uma peça só/);
    expect(topicById("conjunto")!.answer).not.toMatch(/ligue .*combo/i);
  });
});

describe("as outras dúvidas da loja de roupa continuam certas", () => {
  it.each([
    ["como cadastro um produto?", "cadastrar-item"],
    ["a foto não vai", "foto-nao-vai"],
    ["quanto vendi hoje?", "ver-vendas"],
    ["como faço promoção?", "promocao"],
    ["como coloco minha chave pix?", "pix"],
    ["como coloco taxa de entrega", "entrega"],
    ["como organizo as seções", "secoes"],
    ["como monto um combo", "combo"],
    ["como apago um item?", "apagar-item"],
    ["qual o tamanho da foto?", "foto-ajustar"],
  ])("%s", (text, id) => expect(topicOf(say(text))).toBe(id));
});

describe("história de roupa continua virando sugestão", () => {
  it.each([
    ["Vendo vestido, blusa e calça do P ao GG", ["Vestido", "Blusa", "Calça"]],
    ["vestido, blusa e calça do P ao GG", ["Vestido", "Blusa", "Calça"]],
    ["chegou roupa nova: vestido 89,90 e blusa 49,90", ["Vestido", "Blusa"]],
    ["Chegou mercadoria nova. Vendo vestido 89,90 e saia 59,90", ["Vestido", "Saia"]],
    ["Vendo conjunto de moletom e pijama", ["Conjunto de moletom", "Pijama"]],
    ["vendo saia peça única por 60", ["Saia"]],
  ])("%s", (text, names) => {
    const r = say(text);
    expect(isPlan(r)).toBe(true);
    for (const n of names) expect((r as GuidePlan).items.map((i) => i.name.toLowerCase()).join(" | ")).toContain(n.toLowerCase());
  });

  it("do P ao GG vira a lista de tamanhos em cada peça", () => {
    expect(sizesOf(say("vestido, blusa e calça do P ao GG"))).toEqual([["Vestido", "P M G GG"], ["Blusa", "P M G GG"], ["Calça", "P M G GG"]]);
  });
});

describe("as mesmas frases em outro ramo", () => {
  it.each([GIFTS, FOOD])("não falam de roupa", (s) => {
    const fashion = new Set(["roupa-rapido", "roupa-dobrada", "vendi-na-loja", "acabou-tamanho", "peca-unica", "conjunto", "tamanho-e-cor", "so-novidades"]);
    for (const text of ["chegou mercadoria nova", "acabou o M", "peça única", "conjunto", "vendi na loja, como tiro do app", "como coloco tamanho e cor", "tenho muita roupa dobrada"]) {
      const r = say(text, s);
      expect(isAnswer(r) ? r.topics.filter((id) => fashion.has(id)) : [], text).toEqual([]);
    }
    expect(topicOf(say("como coloco os tamanhos?", s))).toBe("tamanhos");
    expect(topicOf(say("como controlo o estoque?", s))).toBe("estoque");
    expect(topicOf(say("acabou o produto, o que eu faço?", s))).toBe("esgotado");
  });
});

describe("os assuntos na tela", () => {
  const place = { service: false, vehicles: false };
  it("a loja de roupa vê os dela primeiro, e não os genéricos que responderiam errado", () => {
    expect(commonTopics("fashion", place).map((t) => t.id)).toEqual(["roupa-rapido", "vendi-na-loja", "tamanho-e-cor", "roupa-dobrada", "foto-nao-vai"]);
    const all = topicsOf("fashion", place).map((t) => t.id);
    for (const id of ["tamanhos", "sabores", "estoque", "esgotado", "meio-a-meio"]) expect(all, id).not.toContain(id);
    expect(topicsOf("retail", place).map((t) => t.id)).not.toContain("vendi-na-loja");
  });
  it("ficam juntos, no próprio grupo", () => {
    const groups = groupTopics(topicsOf("fashion", place));
    expect(groups[0].title).toBe("Roupas");
    expect(groups[0].topics).toHaveLength(8);
    expect(groups.map((g) => g.title)).not.toContain("Mais assuntos");
    expect(groupTopics(topicsOf("food", place)).map((g) => g.title)).not.toContain("Roupas");
  });
  it("os exemplos de tocar são respondidos", () => {
    for (const e of askExamples("fashion")) expect(topicOf(say(e.text)), e.text).not.toBe("");
    expect(askExamples("fashion").map((e) => topicOf(say(e.text)))).toContain("vendi-na-loja");
    for (const e of storyExamples("fashion").slice(0, 2)) expect(isPlan(say(e.text)), e.text).toBe(true);
  });
});

describe("a resposta da IA", () => {
  const raw = (more: object) => ({ kind: "duvida", possible: true, reply: "", topics: [], support: false, heard: "", advice: "", lead: "items", service: "", asks: [], items: [], works: [], steps: [], message: "", ...more });
  const ask = (story: string, more: object, s = CLOTHES) => cleanPlan({ story, turns: [] }, s, raw(more)) as GuideAnswer;

  it("assunto de roupa vale na loja de roupa e cai nas outras", () => {
    const reply = "Toque em “Vendi” na peça e escolha o tamanho que saiu.";
    expect(ask("vendi na loja, como tiro do app", { topics: ["vendi-na-loja"], reply })).toMatchObject({ answer: reply, topics: ["vendi-na-loja"] });
    expect(ask("vendi na loja, como tiro do app", { topics: ["vendi-na-loja"], reply }, GIFTS).topics).not.toContain("vendi-na-loja");
  });
  it("botão inventado dá lugar à resposta do assunto", () => {
    expect(ask("acabou o M", { topics: ["acabou-tamanho"], reply: "Toque em “Zerar tamanho” e pronto." }).answer).toBe(topicById("acabou-tamanho")!.answer);
  });
  it("citou o assunto genérico na loja de roupa: vale o de roupa", () => {
    expect(ask("como coloco tamanho e cor", { topics: ["tamanhos"], reply: "Use Adicionais." }).topics[0]).toBe("tamanho-e-cor");
  });
});

describe("tamanhos: cada peça com os dela", () => {
  it.each([
    ["blusa P M G por 50", [["Blusa", "P M G", 5000]]],
    ["Blusa P, M, G e GG 49,90, calça 38 ao 46 por 120", [["Blusa", "P M G GG", 4990], ["Calça", "38 40 42 44 46", 12000]]],
    ["short do 36 ao 44, vestido P ao GG, bolsa 90", [["Short", "36 38 40 42 44", undefined], ["Vestido", "P M G GG", undefined], ["Bolsa", "", 9000]]],
    ["bolsa 90 e vestido do P ao GG", [["Bolsa", "", 9000], ["Vestido", "P M G GG", undefined]]],
    ["vendo camisa, só tenho M e G", [["Camisa", "M G", undefined]]],
    ["Vendo conjunto infantil do 2 ao 10", [["Conjunto infantil", "2 4 6 8 10", undefined]]],
    ["roupa infantil do 4 ao 12: vestido e short", [["Vestido", "4 6 8 10 12", undefined], ["Short", "4 6 8 10 12", undefined]]],
    // um tamanho só não é escolha
    ["vestido tamanho único 80", [["Vestido", "", 8000]]],
    ["calça 36, 38 e 40 a 99", [["Calça", "36 38 40", 9900]]],
    ["saia P 1, M 2, G 1", [["Saia", "P M G", undefined]]],
    ["Vendo tênis e sandália do 34 ao 39", [["Tênis", "34 35 36 37 38 39", undefined], ["Sandália", "34 35 36 37 38 39", undefined]]],
    ["Vestido 89,90, blusa 49,90 e calça 120, tudo do P ao GG", [["Vestido", "P M G GG", 8990], ["Blusa", "P M G GG", 4990], ["Calça", "P M G GG", 12000]]],
    ["Vendo bolsa e cinto. Vestido do P ao M", [["Bolsa", "", undefined], ["Cinto", "", undefined], ["Vestido", "P M", undefined]]],
    ["vendo peças únicas de brechó: vestido 40, saia 30", [["Vestido", "", 4000], ["Saia", "", 3000]]],
  ] as [string, [string, string, number | undefined][]][])("%s", (text, want) => {
    const r = say(text);
    if (!isPlan(r)) throw new Error("sem sugestão");
    expect(r.items.map((i) => [i.name, i.fix.flavors?.items.map((f) => f.name).join(" ") ?? "", i.fix.price])).toEqual(want);
  });
  it("número perto de infantil só é tamanho em loja de roupa", () => {
    const names = (r: GuideReply) => sizesOf(r).map(([, s]) => s).join("");
    expect(names(say("Vendo bolo infantil de 10 a 15 fatias por R$ 80", store("sweets", "confeitaria")))).toBe("");
    expect(names(say("Vendo bolo infantil de 10 a 15 fatias por R$ 80", FOOD))).toBe("");
  });
  it("cada tamanho com o seu preço continua com o preço de cada um", () => {
    const r = say("camiseta P 40, M 45 e G 50");
    expect(isPlan(r) && r.items.map((i) => i.fix.flavors?.items.map((f) => `${f.name} ${f.price}`))).toEqual([["P 4000", "M 4500", "G 5000"]]);
  });
  it("loja que não é de roupa lê como antes", () => {
    const r = say("marmita P 18, M 22 e G 25", FOOD);
    expect(isPlan(r) && r.items[0].fix.flavors?.items.map((f) => f.price)).toEqual([1800, 2200, 2500]);
  });
});
