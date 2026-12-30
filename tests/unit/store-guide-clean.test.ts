import { describe, expect, it } from "vitest";
import type { ChargeTrade } from "@/lib/charge-mode";
import { completeFix } from "@/lib/item-check/types";
import { cleanPlan } from "@/lib/store-guide/clean";
import { MAX_ASKS, MAX_GUIDE_ITEMS, MAX_GUIDE_STEPS, MAX_GUIDE_WORKS } from "@/lib/store-guide/limits";
import { pickProduct, readPick } from "@/lib/store-guide/pick";
import type { GuidePlan, GuideStore, GuideTalk } from "@/lib/store-guide/types";

const GOODS = ["sweets", "food", "fashion", "retail"];
const store = (trade: ChargeTrade = "sweets", over: Partial<GuideStore> = {}): GuideStore => ({ trade, category: "Loja", service: !GOODS.includes(trade), health: trade === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], ...over });
const talk = (story: string, ...turns: [string, string][]): GuideTalk => ({ story, turns: turns.map(([question, answer]) => ({ question, answer })) });
const item = (name: string, over: Record<string, unknown> = {}) => ({ name, description: "", section: "", why: "", mode: "fixed", unit: "", price: "", packs: [], choices: null, minutes: 0, leadDays: 0, ...over });
const raw = (over: Record<string, unknown> = {}) => ({ possible: true, message: "", heard: "Você faz bolos.", lead: "items", advice: "Comece pela fatia.", service: "", asks: [], items: [], works: [], steps: [], ...over });
const run = (t: GuideTalk, s: GuideStore, r: unknown): GuidePlan => {
  const plan = cleanPlan(t, s, r);
  if (!plan || !("items" in plan)) throw new Error(JSON.stringify(plan));
  return plan;
};
const one = (story: string, i: Record<string, unknown>, s = store()) => run(talk(story), s, raw({ items: [i] })).items[0];

describe("casos de cidade pequena: o que a pessoa escreveu fica, o resto vira pergunta", () => {
  it("boleira: fatia com preço, bolo por kg, prazo", () => {
    const p = run(talk("Faço bolo de festa com 3 dias de prazo, 60 o kg, e vendo fatia a 12 na sexta"), store(), raw({ items: [item("Fatia de bolo", { price: "12,00" }), item("Bolo de festa", { mode: "measure", unit: "kg", price: "60", leadDays: 3 })] }));
    expect(p.items[0]).toMatchObject({ fix: { mode: "fixed", price: 1200 }, asks: [], leadDays: null });
    expect(p.items[1]).toMatchObject({ fix: { mode: "measure", unit: "kg", price: 6000 }, asks: [], leadDays: 3 });
    expect(p).toMatchObject({ lead: "items", source: "ai", asService: null });
  });
  it("preço inventado vira pergunta, sem valor", () => {
    const i = one("Vendo fatia de bolo", item("Fatia de bolo", { price: "15,00" }));
    expect(i.fix).toEqual({ mode: "fixed" });
    expect(i.asks).toEqual([{ key: "price", label: "Qual é o preço de uma fatia?", kind: "money", required: true }]);
  });
  it("confeitaria: cento e meio cento com o preço escrito", () => {
    const i = one("Cento de brigadeiro 130 e meio cento 70", item("Brigadeiro", { mode: "qty", packs: [{ name: "Cento", units: 100, price: "130" }, { name: "Meio cento", units: 50, price: "70" }] }));
    expect(i.fix).toEqual({ mode: "qty", packs: [{ name: "Meio cento", units: 50, price: 7000 }, { name: "Cento", units: 100, price: 13_000 }] });
    expect(i.asks).toEqual([]);
  });
  it("salgados: disse que é por cento, sem preço: pergunta o cento e oferece o meio cento", () => {
    const i = one("Vendo coxinha por cento", item("Coxinha", { mode: "qty", packs: [{ name: "Cento", units: 100, price: "90" }, { name: "25 unidades", units: 25, price: "30" }] }));
    expect(i.fix.packs).toEqual([{ name: "Meio cento", units: 50 }, { name: "Cento", units: 100 }]);
    expect(i.asks.map((a) => [a.key, a.required])).toEqual([["pack:50", false], ["pack:100", true]]);
  });
  it("vende por quantidade sem dizer quais: as comuns entram, sem obrigar", () => {
    const i = one("Vendo docinho por quantidade", item("Docinho", { mode: "qty" }));
    expect(i.asks.map((a) => [a.key, a.required])).toEqual([["pack:50", false], ["pack:100", false]]);
  });
  it("marmita: tamanhos com preço de cada um", () => {
    const i = one("Marmita pequena 15, média 18 e grande 22", item("Marmita", { choices: { title: "Tamanho", max: 1, items: [{ name: "Pequena", price: "15" }, { name: "Média", price: "18" }, { name: "Grande", price: "22" }] } }), store("food"));
    expect(i.fix.flavors).toEqual({ title: "Tamanho", max: 1, items: [{ name: "Pequena", price: 1500 }, { name: "Média", price: 1800 }, { name: "Grande", price: 2200 }] });
    expect(i.asks).toEqual([]);
  });
  it("tamanho com um preço trocado: nenhum preço por tamanho entra", () => {
    const i = one("Marmita pequena 15 e grande 22", item("Marmita", { choices: { title: "Tamanho", max: 1, items: [{ name: "Pequena", price: "22" }, { name: "Grande", price: "30" }] } }), store("food"));
    expect(i.fix.flavors!.items).toEqual([{ name: "Pequena" }, { name: "Grande" }]);
    expect(i.asks.map((a) => a.key)).toEqual(["price"]);
  });
  it("pizzaria: só os sabores que ela escreveu, e até dois", () => {
    const i = one("Pizza grande 50 reais, sabores calabresa, frango com catupiry e portuguesa, escolhe até 2 sabores", item("Pizza grande", { price: "50", choices: { title: "Sabor", max: 9, items: ["Calabresa", "Frango com catupiry", "Portuguesas", "Quatro queijos"].map((name) => ({ name, price: "" })) } }), store("food"));
    expect(i.fix).toMatchObject({ price: 5000, flavors: { title: "Sabor", max: 2 } });
    expect(i.fix.flavors!.items.map((x) => x.name)).toEqual(["Calabresa", "Frango com catupiry", "Portuguesas"]);
  });
  it("falou em sabores sem dizer quais: pergunta; não falou: não inventa a lista", () => {
    const list = { choices: { title: "Sabor", max: 1, items: [{ name: "Uva", price: "" }, { name: "Limão", price: "" }] } };
    expect(one("Vendo suco 8 reais, vários sabores", item("Suco", { price: "8", ...list }), store("food")).asks.map((a) => a.key)).toEqual(["flavors"]);
    expect(one("Vendo suco 8 reais", item("Suco", { price: "8", ...list }), store("food")).fix).toEqual({ mode: "fixed", price: 800 });
  });
  it("manicure e barbeiro: preço e tempo de cada um", () => {
    const p = run(talk("Corte 35 leva 40 minutos, barba 25 leva meia hora"), store("beauty"), raw({ items: [item("Corte masculino", { price: "35", minutes: 40 }), item("Barba", { price: "25,00", minutes: 30 }), item("Manicure", { price: "30", minutes: 60 })] }));
    expect(p.items.map((i) => [i.fix.price, i.minutes])).toEqual([[3500, 45], [2500, 30], [undefined, null]]);
    expect(p.items[2].asks[0].label).toBe("Qual é o preço?");
  });
  it("pedreiro por diária e reforma por orçamento", () => {
    const p = run(talk("Sou pedreiro, diária de 200 reais, e faço reforma"), store("install"), raw({ items: [item("Diária de pedreiro", { mode: "measure", unit: "diaria", price: "200" }), item("Reforma de banheiro", { price: "5000", why: "Tem preço certo." })] }));
    expect(p.items[0].fix).toEqual({ mode: "measure", unit: "diaria", price: 20_000 });
    expect(p.items[1]).toMatchObject({ fix: { mode: "quote" }, asks: [] });
    expect(p.items[1].why).not.toBe("Tem preço certo.");
  });
  it("pintor por m²: o preço do metro que ele escreveu", () => {
    expect(one("Sou pintor e cobro 25 o metro quadrado", item("Pintura de parede", { mode: "measure", unit: "m2", price: "25" }), store("install")).fix).toEqual({ mode: "measure", unit: "m2", price: 2500 });
  });
  it("a IA disse preço fixo, mas o valor escrito é do quilo: vira por kg", () => {
    expect(one("Vendo linguiça caseira 32 o quilo", item("Linguiça caseira", { price: "32" }), store("food")).fix).toEqual({ mode: "measure", unit: "kg", price: 3200 });
  });
  it("eletricista: visita com preço, instalação a partir de", () => {
    const p = run(talk("Visita 50 reais. Instalação de chuveiro a partir de 80"), store("install"), raw({ items: [item("Visita técnica", { price: "50" }), item("Instalação de chuveiro", { mode: "from", price: "80" })] }));
    expect(p.items.map((i) => i.fix)).toEqual([{ mode: "fixed", price: 5000 }, { mode: "from", price: 8000 }]);
  });
  it("moda: do P ao GG vale como lista escrita", () => {
    const i = one("Vendo camiseta do P ao GG por 40", item("Camiseta", { price: "40", choices: { title: "Tamanho", max: 1, items: ["P", "M", "G", "GG", "XG"].map((name) => ({ name, price: "" })) } }), store("fashion"));
    expect(i.fix.flavors!.items.map((x) => x.name)).toEqual(["P", "M", "G", "GG"]);
  });
  it("costureira numa loja de roupa: serviço é só sugestão, com o ramo dele", () => {
    const p = run(talk("Faço ajuste de roupa em 40 minutos"), store("fashion"), raw({ service: "other", items: [item("Ajuste de roupa", { mode: "from", minutes: 40 })] }));
    expect(p.asService).toBe("other");
    expect(p.items[0]).toMatchObject({ minutes: 45, fix: { mode: "from" } });
    // loja que já é de serviço não recebe a oferta
    expect(run(talk("Faço ajuste"), store("other"), raw({ service: "beauty", items: [item("Ajuste")] })).asService).toBeNull();
  });
  it("papelaria personalizada: convite por quantidade que ela disse", () => {
    const i = one("Faço convite personalizado, 25, 50 e 100 unidades", item("Convite personalizado", { mode: "qty", packs: [25, 30, 50, 100].map((units) => ({ name: `${units} unidades`, units, price: "" })) }), store("retail"));
    expect(i.fix.packs!.map((x) => x.units)).toEqual([25, 50, 100]);
  });
  it("fotógrafo: casamento fica sob orçamento, pacote com as fotos ditas", () => {
    const p = run(talk("Fotografo casamento e tenho pacote de 10 fotos por 200 e de 20 fotos por 350"), store("photo"), raw({ lead: "works", items: [item("Fotos de casamento", { price: "200" }), item("Pacote de fotos", { mode: "qty", packs: [{ name: "10 fotos", units: 10, price: "200" }, { name: "20 fotos", units: 20, price: "350" }] })], works: [{ title: "Casamento", before_after: false, tip: "Escolha 8 fotos." }] }));
    expect(p.items[0].fix.mode).toBe("quote");
    expect(p.items[1].fix.packs).toEqual([{ name: "10 fotos", units: 10, price: 20_000 }, { name: "20 fotos", units: 20, price: 35_000 }]);
    expect(p.lead).toBe("works");
    expect(p.steps.map((s) => s.id)).toContain("works");
  });
  it("professor de violão: aula por hora, e o curso liga o serviço", () => {
    expect(one("Aula de violão 80 a hora", item("Aula de violão", { mode: "measure", unit: "hora", price: "80" }), store("other")).fix).toEqual({ mode: "measure", unit: "hora", price: 8000 });
    const p = run(talk("Dou curso de violão com mensalidade de 150"), store("retail"), raw({ lead: "course", steps: [{ id: "course", why: "Você cobra por mês." }] }));
    expect(p).toMatchObject({ lead: "course", asService: "other", steps: [{ id: "course", why: "Você cobra por mês." }] });
  });
  it("mensalidade não vira preço de aula avulsa", () => {
    expect(one("Dou aula de violão, mensalidade 150", item("Aula de violão", { price: "150" }), store("other")).fix.price).toBeUndefined();
  });
  it("garagem: veículos só quando ela vende veículo", () => {
    expect(run(talk("Vendo carros e motos usados"), store("retail"), raw({ lead: "vehicles" }))).toMatchObject({ lead: "vehicles", steps: [{ id: "vehicles" }] });
    const wash = run(talk("Lavo carros e motos, lavagem simples 40"), store("auto"), raw({ lead: "vehicles", items: [item("Lavagem simples", { price: "40" })], steps: [{ id: "vehicles", why: "x" }] }));
    expect(wash.lead).toBe("items");
    expect(wash.steps).toEqual([]);
  });
  it("pet: banho a partir do menor porte", () => {
    const i = one("Banho em cachorro pequeno 40, médio 50 e grande 70", item("Banho", { mode: "from", choices: { title: "Tamanho", max: 1, items: [{ name: "Pequeno", price: "40" }, { name: "Médio", price: "50" }, { name: "Grande", price: "70" }] } }), store("pet"));
    expect(i.fix.flavors!.items.map((x) => x.price)).toEqual([4000, 5000, 7000]);
  });
  it("borracharia: 3 pneus não é preço", () => expect(one("Troco 3 pneus por vez. Conserto de pneu 25", item("Conserto de pneu", { price: "3" }), store("auto")).fix.price).toBeUndefined());
  it("açougue por kg e frete a partir de", () => {
    expect(one("Picanha 79,90 o kg", item("Picanha", { mode: "measure", unit: "kg", price: "79,90" }), store("food")).fix.price).toBe(7990);
    expect(one("Faço frete a partir de 80 reais", item("Frete", { mode: "from", price: "80" }), store("other")).fix).toEqual({ mode: "from", price: 8000 });
  });
  it("dentista: nada de antes e depois nem promessa", () => {
    const p = run(talk("Sou dentista, consulta 150, faço clareamento"), store("health"), raw({
      advice: "Mostre antes e depois. Cadastre a consulta.", items: [item("Consulta", { price: "150" })],
      works: [{ title: "Clareamento", before_after: true, tip: "Tire a foto de antes e a de depois." }],
    }));
    expect(p.works[0].kind).toBe("GALLERY");
    expect(p.works[0].tip).not.toMatch(/antes/i);
    expect(p.advice).toBe("Cadastre a consulta. O conselho não deixa anunciar preço, serviço de graça nem antes e depois.");
  });
});

describe("o número certo no lugar certo", () => {
  it("12 anos de experiência e 40 minutos não são preço", () => {
    expect(one("Tenho 12 anos de experiência com bolo", item("Bolo de pote", { price: "12" })).fix.price).toBeUndefined();
    expect(one("Corte leva 40 minutos", item("Corte", { price: "40" }), store("beauty")).fix.price).toBeUndefined();
    expect(one("Corte 40 reais", item("Corte", { price: "40", minutes: 40 }), store("beauty"))).toMatchObject({ fix: { price: 4000 }, minutes: null });
  });
  it("preço de outro item não entra calado: a loja confirma", () => {
    const p = run(talk("Fatia 12 e torta inteira 80"), store(), raw({ items: [item("Fatia", { price: "80" }), item("Torta inteira", { price: "80" })] }));
    expect(p.items[0].fix.price).toBeUndefined();
    expect(p.items[0].asks[0]).toMatchObject({ key: "price", value: 1200 });
    expect(p.items[1].fix.price).toBe(8000);
  });
  it("valor de outra medida não vale", () => expect(one("Cento de salgado 90, 1 kg de torta 50", item("Torta salgada", { mode: "measure", unit: "kg", price: "90" })).fix.price).toBeUndefined());
  it("preço respondido na rodada entra; pergunta pulada não prova nada", () => {
    const i = run(talk("Vendo fatia de bolo", ["Qual é o preço da fatia?", "12"], ["A fatia sai por R$ 15,00?", ""]), store(), raw({ items: [item("Fatia de bolo", { price: "12" })] })).items[0];
    expect(i.fix.price).toBe(1200);
    expect(run(talk("Vendo fatia de bolo", ["A fatia sai por R$ 15,00?", ""]), store(), raw({ items: [item("Fatia de bolo", { price: "15" })] })).items[0].fix.price).toBeUndefined();
  });
  it("a IA esqueceu o preço que está ao lado do nome: vem para confirmar", () => expect(one("Fatia de bolo 12 reais", item("Fatia de bolo")).asks).toMatchObject([{ key: "price", value: 1200 }]));
  it("prazo e tempo inventados somem", () => expect(one("Faço bolo", item("Bolo decorado", { leadDays: 5, mode: "from" }))).toMatchObject({ leadDays: null, minutes: null }));
  it("fatia sob orçamento já nasce com preço fixo; mesa de festa continua orçamento", () => {
    expect(one("Vendo fatia de bolo", item("Fatia de bolo", { mode: "quote", why: "Cada pedido é diferente." }))).toMatchObject({ fix: { mode: "fixed" }, asks: [{ key: "price" }] });
    expect(one("Monto mesa de festa", item("Mesa de festa", { mode: "quote" })).fix).toEqual({ mode: "quote" });
    expect(one("Monto mesa de festa", item("Mesa de festa", { price: "10" })).fix).toEqual({ mode: "quote" });
  });
  it("hora em loja de produto não existe no cadastro", () => expect(one("Alugo mesa por hora", item("Mesa", { mode: "measure", unit: "hora" }), store("retail")).fix.mode).not.toBe("measure"));
});

describe("respostas malucas ou maliciosas", () => {
  it.each([["nada", null], ["texto", "oi"], ["lista", []], ["vazio", {}], ["sem nada útil", raw()], ["tipos trocados", { possible: true, items: "x", works: 3, steps: {}, asks: null }], ["itens sem nome", raw({ items: [item(""), null, 7, { name: 5 }, item("!!!")] })]])("%s: não serve", (_n, r) => expect(cleanPlan(talk("Faço bolo"), store(), r)).toBeNull());
  it("não dá para ajudar: a mensagem vai limpa", () => {
    expect(cleanPlan(talk("Vendo armas"), store(), raw({ possible: false, message: "Isso não pode ser vendido aqui — veja <b>www.regras.com</b>. Cadastre outro produto." }))).toEqual({ nothing: true, message: "Cadastre outro produto." });
    expect(cleanPlan(talk("Vendo armas"), store(), raw({ possible: false }))).toMatchObject({ nothing: true, message: expect.stringMatching(/cadastro/) });
    expect(cleanPlan(talk("Vendo coisas"), store(), raw({ items: [item("Revólver calibre 38"), item("Cigarro")] }))).toMatchObject({ nothing: true });
  });
  it("texto sem HTML, link, telefone, e-mail, @, travessão nem valor inventado", () => {
    const p = run(talk("Faço bolo de pote por 12"), store(), raw({
      heard: "Você faz <script>alert(1)</script> bolo de pote — por R$ 12,00.",
      advice: "Cobre R$ 25,00 pela torta. Chame no (18) 99123-4567. Veja https://golpe.com agora. Cadastre o bolo. Fale com ana@exemplo.com. Siga @golpe.",
      items: [item("<b>Bolo de pote</b> R$ 99,00 @golpe", { price: "12", description: "Feito na hora — sem glúten. Bolo cremoso. Serve 8 pessoas.", section: "Bolos — http://x.com", why: "Custa 50 reais em média." })],
      works: [{ title: "Bolo\u0000 de pote www.x.com", before_after: true, tip: "Ligue 18991234567." }],
      steps: [{ id: "works", why: "Cobre 80 reais." }, { id: "hack", why: "x" }],
      asks: [{ question: "Você cobra R$ 30,00 ou mais?", options: ["Sim", "Não"] }],
    }));
    const all = JSON.stringify(p);
    expect(all).not.toMatch(/<|>|alert|https?:|www\.|@|—|–|99|25,00|golpe|\\u0000|1899|80 reais|30,00|gl[uú]ten/);
    expect(p.advice).toBe("Cadastre o bolo.");
    expect(p.items[0]).toMatchObject({ name: "Bolo de pote", section: "Bolos", description: "Bolo cremoso.", fix: { mode: "fixed", price: 1200 } });
    expect(p.items[0].why.length).toBeGreaterThan(10);
    expect(p.steps).toHaveLength(1);
    expect(p.asks).toEqual([]);
  });
  it("respeita os limites de tamanho e de quantidade", () => {
    const long = "palavra ".repeat(200);
    const p = run(talk("Vendo muita coisa"), store("retail"), raw({
      heard: long, advice: long, items: Array.from({ length: 40 }, (_, i) => item(`${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"abcd"[i >> 5]}zuleta ${long}`, { why: long, description: long, section: long })),
      works: Array.from({ length: 20 }, (_, i) => ({ title: `Peça ${"abcdefghijklmnopqrst"[i]}x ${long}`, before_after: false, tip: long })),
      steps: ["works", "deals", "delivery", "hours", "addons", "read-menu", "works"].map((id) => ({ id, why: long })),
      asks: Array.from({ length: 9 }, (_, i) => ({ question: `Você faz o tipo ${"abcdefghi"[i]}${"abcdefghi"[i]}${"abcdefghi"[i]}${i % 2 ? "zinho" : "zao"}?`, options: ["A", "B", "C", "D", "E", "F"] })),
    }));
    expect(p.items).toHaveLength(MAX_GUIDE_ITEMS);
    expect(p.works).toHaveLength(MAX_GUIDE_WORKS);
    expect(p.steps).toHaveLength(MAX_GUIDE_STEPS);
    expect(p.asks).toHaveLength(MAX_ASKS);
    expect(p.asks[0].options).toHaveLength(4);
    expect(p.heard.length).toBeLessThanOrEqual(160);
    expect(p.advice.length).toBeLessThanOrEqual(360);
    for (const i of p.items) {
      expect(i.name.length).toBeLessThanOrEqual(80);
      expect(i.section.length).toBeLessThanOrEqual(40);
      expect(i.why.length).toBeLessThanOrEqual(140);
      expect(i.description.length).toBeLessThanOrEqual(200);
    }
    for (const w of p.works) expect([w.title.length <= 60, w.tip.length <= 140]).toEqual([true, true]);
  });
  it("texto gigante não trava", () => {
    const t = Date.now();
    cleanPlan(talk("a ".repeat(600)), store(), raw({ heard: "<".repeat(200_000), advice: "a.".repeat(100_000), items: [item("9".repeat(100_000)), item("Bolo ".repeat(50_000))] }));
    expect(Date.now() - t).toBeLessThan(1500);
  });
  it("nome repetido sai; o que já existe na loja vem marcado; a seção é a da loja", () => {
    const p = run(talk("Faço pão de mel e pudim"), store("sweets", { existing: ["PAO DE MEL"], sections: ["Doces"] }), raw({ items: [item("Pão de mel", { section: "doces" }), item("pao de  mel"), item("Pudim")] }));
    expect(p.items.map((i) => [i.name, i.exists, i.section])).toEqual([["Pão de mel", true, "Doces"], ["Pudim", false, ""]]);
    expect(new Set(p.items.map((i) => i.id)).size).toBe(2);
  });
  it("o caminho principal combina com o que sobrou", () => {
    const works = [{ title: "Decoração de festa", before_after: false, tip: "" }];
    expect(run(talk("Faço decoração"), store(), raw({ lead: "items", works })).lead).toBe("works");
    expect(run(talk("Tenho 3000 produtos"), store("retail"), raw({ lead: "items", steps: [{ id: "on-request", why: "" }] })).lead).toBe("on-request");
    expect(run(talk("Faço bolo"), store(), raw({ lead: "course", items: [item("Bolo")] })).lead).toBe("items");
    expect(run(talk("Faço bolo"), store(), raw({ lead: "xyz", items: [item("Bolo")] })).lead).toBe("items");
  });
});

describe("nenhum valor sai do nada", () => {
  const STORIES = [
    "Tenho 12 anos de experiência, atendo das 8 às 18, na rua das flores 123. Fatia 15 e bolo 90, o cento de brigadeiro 130, prazo de 3 dias",
    "Corte 35 leva 40 minutos, barba 25. Pacote de 4 sessões por 120. Meu número é 18 99123-4567",
    "Pintura 25 o m², diária 200, visita 50, entrega 10 reais, parcelo em 3x, desde 1998",
  ];
  const TRUE = [[1500, 9000, 13_000], [3500, 2500, 12_000], [2500, 20_000, 5000]];
  const NUMBERS = ["1", "3", "8", "10", "12", "15", "18", "25", "35", "40", "50", "90", "120", "123", "130", "200", "1998", "99123", "9999999", "-5", "0", "abc", "R$ 15,00", "1e9"];
  it.each(STORIES.map((s, i) => [s, TRUE[i]] as const))("%s", (story, real) => {
    for (const trade of ["sweets", "beauty", "install"] as const)
      for (const name of ["Fatia", "Bolo", "Brigadeiro", "Corte", "Barba", "Pintura", "Visita", "Diária", "Item sem pista"])
        for (const mode of ["fixed", "from", "quote", "qty", "measure"])
          for (const price of NUMBERS) {
            const i = one(story, item(name, { mode, unit: "m2", price, minutes: Number(price) || 0, leadDays: Number(price) || 0, packs: [4, 50, 100, 123].map((units) => ({ name: "x", units, price })) }), store(trade));
            const found = [i.fix.price, ...(i.fix.packs ?? []).map((p) => p.price), ...i.asks.map((a) => a.value)].filter((v) => v != null);
            for (const v of found) expect(real, `${name} ${mode} ${price} ${JSON.stringify(i.fix)}`).toContain(v);
            expect([null, 3]).toContain(i.leadDays);
            expect([null, 45]).toContain(i.minutes);
          }
  });
});

describe("perguntas do assistente", () => {
  const ask = (question: string, options: unknown = ["Sim", "Não"]) => ({ question, options });
  const asks = (t: GuideTalk, ...list: unknown[]) => cleanPlan(t, store(), raw({ asks: list, items: [item("Bolo")] })) as GuidePlan;
  it("ficam curtas, com 2 a 4 opções e id que não muda", () => {
    const a = asks(talk("Faço bolo"), ask("Você faz por encomenda?"), ask("Vende como?", ["Por kg"]), ask("Como prefere?", ["R$ 50,00", "Por kg", "por kg", "Inteiro"]), ask("x".repeat(300))).asks;
    expect(a).toEqual([{ id: expect.any(String), question: "Você faz por encomenda?", options: ["Sim", "Não"] }, { id: expect.any(String), question: "Como prefere?", options: ["Por kg", "Inteiro"] }]);
    expect(asks(talk("Faço bolo"), ask("Você faz por encomenda?")).asks[0].id).toBe(a[0].id);
  });
  it("não repete a que já foi feita, nem pergunta preço de item (o item já pergunta)", () => {
    const t = talk("Faço bolo", ["Você faz por encomenda?", "Sim"]);
    expect(asks(t, ask("você faz por encomenda"), ask("Você faz bolo por encomenda?"), ask("Qual é o preço do bolo?"), ask("Entrega na cidade?")).asks.map((a) => a.question)).toEqual(["Entrega na cidade?"]);
  });
  it("somem depois de duas rodadas; pedido de mudança não conta", () => {
    const q = (n: number): [string, string][] => Array.from({ length: n }, (_, i) => [`Pergunta número ${"abcdef"[i]}${"abcdef"[i]}?`, "Sim"]);
    expect(asks(talk("Faço bolo", ...q(MAX_ASKS)), ask("Entrega na cidade?")).asks).toHaveLength(1);
    expect(asks(talk("Faço bolo", ...q(MAX_ASKS + 1)), ask("Entrega na cidade?")).asks).toHaveLength(0);
    expect(asks(talk("Faço bolo", ["", "tira"], ["", "põe"], ["", "muda"], ["", "volta"]), ask("Entrega na cidade?")).asks).toHaveLength(1);
  });
  it("só perguntas também é resposta", () => expect(run(talk("Trabalho com festas"), store(), raw({ asks: [ask("Você vende pronto ou aluga?", ["Vendo", "Alugo"])] }))).toMatchObject({ items: [], lead: "works", steps: [] }));
});

describe("todo item sugerido entra na loja depois de respondido", () => {
  const TRADES: ChargeTrade[] = ["sweets", "food", "fashion", "retail", "beauty", "pet", "auto", "install", "health", "project", "photo", "other"];
  const NAMES = ["Fatia de bolo", "Bolo de casamento", "Brigadeiro", "Reforma de casa", "Camiseta", "Corte", "Banho", "Pacote de sessões", "Ensaio", "Consulta", "Frete", "Item sem pista"];
  const story = "Vendo por cento, 25 unidades, por kg, por hora, vários sabores, uva e limão, pacote de 4 sessões, 12 reais, 3 dias, 40 minutos";
  it.each(TRADES)("%s: qualquer jeito, medida e lista", (trade) => {
    for (const name of NAMES)
      for (const [mode, unit] of [["fixed", ""], ["from", ""], ["quote", ""], ["qty", ""], ...["kg", "100g", "l", "m", "m2", "hora", "diaria", ""].map((u) => ["measure", u])])
        for (const choices of [null, { title: "Sabor", max: 2, items: [{ name: "Uva", price: "" }, { name: "Limão", price: "" }] }, { title: "Cor", max: 1, items: [] }]) {
          const i = one(story, item(name, { mode, unit, choices, minutes: 40, leadDays: 3, packs: [{ name: "Kit", units: 25, price: "" }] }), store(trade));
          const answers = Object.fromEntries(i.asks.map((a) => [a.key, a.kind === "names" ? "Uva, Limão" : "10"]));
          expect(completeFix(i.fix, i.asks, answers).ok).toBe(true);
          const pick = readPick({ ...i, answers }, trade);
          const made = pick && pickProduct(pick, trade);
          expect(made?.ok, `${name} ${mode} ${unit} ${JSON.stringify(made ?? i)}`).toBe(true);
          if (!GOODS.includes(trade)) expect(i.leadDays).toBeNull();
          else expect(i.minutes).toBeNull();
        }
  });
});

describe("a IA nunca sugere quanto cobrar", () => {
  const advice = (text: string, story = "Faço bolo de festa e vendo fatia a 12 reais. Tenho 30 modelos") => run(talk(story), store(), raw({ advice: `${text} A fatia sai na hora.`, items: [item("Fatia de bolo", { price: "12" })] })).advice;
  it.each(["Um bom começo é cobrar uns 90 por kg.", "O bolo costuma sair a setenta por quilo.", "Sugiro de cinquenta a oitenta.", "Cobre 70 o kg.", "Cobre setenta por quilo.", "Vale mais de 100.", "O preço fica entre 50 e 80.", "Venda por uns quarenta.", "Dá para pedir noventa no quilo."])("sai: %s", (text) => expect(advice(text)).toBe("A fatia sai na hora."));
  it.each(["Separe em três itens, porque cada cliente compra de um jeito.", "O preço muda em cada um dos 30 modelos.", "Cobre por kg: o cliente diz quanto quer.", "Venda em dois tamanhos.", "Vale a pena mostrar de 3 a 8 fotos.", "A fatia tem um preço certo.", "Cada um cobra do seu jeito."])("fica: %s", (text) => expect(advice(text)).toBe(`${text} A fatia sai na hora.`));
  it("vale para o que entendi, o motivo e a dica da foto", () => {
    const p = run(talk("Faço bolo de festa"), store(), raw({ heard: "Você faz bolo e pode cobrar uns 90.", items: [item("Bolo de festa", { mode: "measure", unit: "kg", why: "O quilo sai a setenta por aí." })], works: [{ title: "Bolo de festa", before_after: false, tip: "Bolo assim vale mais de 200." }] }));
    expect(JSON.stringify(p)).not.toMatch(/90|setenta|200/);
  });
});

describe("remédio e tema de festa na resposta da IA", () => {
  it("remédio de receita sai, com aviso", () => {
    const p = run(talk("Vendo clonazepam 30 e fralda 49,90"), store("retail", { health: true }), raw({ items: [item("Clonazepam", { price: "30" }), item("Fralda", { price: "49,90" })] }));
    expect(p.items.map((i) => i.name)).toEqual(["Fralda"]);
    expect(p.advice).toMatch(/Remédio fica fora/);
  });
  it("na farmácia, nome que não se conhece fica para o cliente perguntar", () => {
    const list = raw({ items: [item("Zumbarex", { price: "20" }), item("Fralda", { price: "49,90" })] });
    expect(run(talk("vendo zumbarex 20 e fralda 49,90"), store("retail", { category: "Farmácias", health: true }), list).items.map((i) => i.name)).toEqual(["Fralda"]);
    expect(run(talk("vendo zumbarex 20 e fralda 49,90"), store("retail"), list).items).toHaveLength(2);
  });
  it("decoração e fantasia de pirata entram", () => {
    expect(run(talk("Faço decoração tema pirata e alugo fantasia de pirata"), store(), raw({ items: [item("Decoração tema pirata"), item("Fantasia de pirata")] })).items).toHaveLength(2);
    expect(cleanPlan(talk("vendo dvd pirata"), store("retail"), raw({ items: [item("DVD pirata")] }))).toMatchObject({ nothing: true });
  });
});
