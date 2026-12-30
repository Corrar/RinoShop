import { describe, expect, it } from "vitest";
import { storyExamples } from "@/components/painel/guide/guide-examples";
import type { ChargeTrade } from "@/lib/charge-mode";
import { centsToInput } from "@/lib/format";
import { completeFix } from "@/lib/item-check/types";
import { localPlan } from "@/lib/store-guide/local";
import { pickProduct, readPick } from "@/lib/store-guide/pick";
import type { GuideItem, GuidePlan, GuideStore, GuideTalk } from "@/lib/store-guide/types";

const GOODS = ["sweets", "food", "fashion", "retail"];
const CHARGE_TRADES: ChargeTrade[] = ["sweets", "food", "fashion", "retail", "beauty", "pet", "auto", "install", "health", "project", "photo", "other"];
const store = (trade: ChargeTrade = "sweets", over: Partial<GuideStore> = {}): GuideStore => ({ trade, category: "Loja", service: !GOODS.includes(trade), health: trade === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], ...over });
const talk = (story: string, ...turns: [string, string][]): GuideTalk => ({ story, turns: turns.map(([question, answer]) => ({ question, answer })) });
const plan = (story: string, trade: ChargeTrade = "sweets", over: Partial<GuideStore> = {}) => localPlan(talk(story), store(trade, over));
/** "Bolo: measure kg 60,00", "Brigadeiro: qty 50 100=130,00", "Camiseta: fixed 40,00 [P M]", "Marmita: fixed [Pequena=15,00 Grande=22,00]" */
const show = (i: GuideItem) =>
  [`${i.name}:`, i.fix.mode, i.fix.unit, i.fix.price && centsToInput(i.fix.price), ...(i.fix.packs ?? []).map((p) => `${p.units}${p.price ? `=${centsToInput(p.price)}` : ""}`), i.fix.flavors && `[${i.fix.flavors.items.map((f) => f.name + (f.price ? `=${centsToInput(f.price)}` : "")).join(" ")}]`].filter(Boolean).join(" ");
const items = (p: GuidePlan) => p.items.map(show);
const steps = (p: GuidePlan) => p.steps.map((s) => s.id);

describe("histórias de cidade pequena, sem IA", () => {
  it.each<[ChargeTrade, string, string[]]>([
    ["sweets", "Faço bolo de festa com 3 dias de prazo, 60 o kg, e vendo fatia a 12 na sexta", ["Bolo de festa: measure kg 60,00", "Fatia: fixed 12,00"]],
    ["sweets", "Vendo brigadeiro, 130 o cento e 70 o meio cento", ["Brigadeiro: qty 50=70,00 100=130,00"]],
    ["sweets", "cento de coxinha 90 reais, cento de esfiha 95", ["Coxinha: qty 50 100=90,00", "Esfiha: qty 50 100=95,00"]],
    ["food", "Marmita pequena 15, média 18 e grande 22. Entrego no centro por 5 reais.", ["Marmita: fixed [Pequena=15,00 Média=18,00 Grande=22,00]"]],
    ["food", "Pizza grande 50 reais, sabores calabresa, frango com catupiry e portuguesa", ["Pizza grande: fixed 50,00 [Calabresa Frango com catupiry Portuguesa]"]],
    ["food", "Tenho um açougue. Vendo picanha 79,90 o kg, linguiça 28 o quilo e frango assado 45", ["Picanha: measure kg 79,90", "Linguiça: measure kg 28,00", "Frango assado: fixed 45,00"]],
    ["beauty", "Sou manicure. Faço pé e mão por 50, unha em gel 120 e leva 1h30", ["Pé e mão: fixed 50,00", "Unha em gel: fixed 120,00"]],
    ["beauty", "Corte 35 leva 40 minutos, barba 25 leva meia hora, os dois 50", ["Corte: fixed 35,00", "Barba: fixed 25,00", "Corte e barba: fixed 50,00"]],
    ["install", "Sou pedreiro, diária de 200 reais, e faço reforma", ["Diária de pedreiro: measure diaria 200,00", "Reforma: quote"]],
    ["install", "Sou pintor e cobro 25 o metro quadrado", ["Pintura: measure m2 25,00"]],
    ["install", "Sou eletricista. Visita 50 reais. Instalação de chuveiro a partir de 80", ["Visita: fixed 50,00", "Instalação de chuveiro: from 80,00"]],
    ["fashion", "Sou costureira, faço barra de calça por 25 e ajuste de vestido a partir de 40", ["Barra de calça: fixed 25,00", "Ajuste de vestido: from 40,00"]],
    ["fashion", "Vendo camiseta do P ao GG por 40 reais", ["Camiseta: fixed 40,00 [P M G GG]"]],
    ["retail", "Faço caneca personalizada 35 reais e convite, 25, 50 e 100 unidades", ["Caneca personalizada: fixed 35,00", "Convite: qty 25 50 100"]],
    ["photo", "Faço ensaio de gestante por 300 reais e fotografo casamento", ["Ensaio de gestante: fixed 300,00", "Fotos de casamento: quote"]],
    ["pet", "Banho 40, tosa 60", ["Banho: fixed 40,00", "Tosa: fixed 60,00"]],
    ["auto", "Tenho uma borracharia. Conserto de pneu 25, troca de óleo e balanceamento 30", ["Conserto de pneu: fixed 25,00", "Troca de óleo: from", "Balanceamento: fixed"]],
    ["health", "Sou dentista. Consulta 150, clareamento", ["Consulta: fixed 150,00", "Clareamento: quote"]],
    ["other", "Faço frete a partir de 80 reais e mudança por orçamento", ["Frete: from 80,00", "Mudança: quote"]],
    ["sweets", "- Bolo de cenoura 45\n- Bolo de milho 40\n- Pudim 35", ["Bolo de cenoura: fixed 45,00", "Bolo de milho: fixed 40,00", "Pudim: fixed 35,00"]],
    ["sweets", "Vendo pão de mel 6 reais, trufa 5 reais ou 6 por 25", ["Pão de mel: fixed 6,00", "Trufa: qty 1=5,00 6=25,00"]],
    ["food", "Açaí 300ml 12 reais, 500ml 16 reais e 700ml 20 reais com adicionais", ["Açaí: fixed [300ml=12,00 500ml=16,00 700ml=20,00]"]],
    ["food", "Vendo ovo caipira 15 a dúzia, queijo fresco 35 o quilo e frango caipira 60", ["Ovo caipira: qty 12=15,00", "Queijo fresco: measure kg 35,00", "Frango caipira: fixed 60,00"]],
    ["fashion", "Tenho loja de roupa infantil, vendo conjunto de 50 a 120 reais", ["Conjunto: from 50,00"]],
    ["retail", "Loja de celular: capinha 25, película 20 e carregador 40", ["Capinha: fixed 25,00", "Película: fixed 20,00", "Carregador: fixed 40,00"]],
    ["retail", "Tenho uma floricultura. Buquê de rosas 120, arranjo a partir de 60, cesta de café da manhã 150", ["Buquê de rosas: fixed 120,00", "Arranjo: from 60,00", "Cesta de café da manhã: fixed 150,00"]],
    ["pet", "Banho a partir de 40, tosa higiênica 25, tosa na tesoura 90, busco e levo por 10 reais", ["Banho: from 40,00", "Tosa higiênica: fixed 25,00", "Tosa na tesoura: fixed 90,00"]],
    ["health", "Psicóloga. Sessão de 50 minutos por 160 reais, online ou presencial. Primeira conversa gratuita", ["Sessão: fixed 160,00"]],
    ["project", "Sou engenheiro civil, faço projeto estrutural, ART 300 reais, laudo a partir de 500", ["Projeto estrutural: quote", "ART: fixed 300,00", "Laudo: from 500,00"]],
    ["photo", "Ensaio externo 1 hora 15 fotos por 350, casamento a partir de 2.500", ["Ensaio externo: fixed 350,00", "Casamento: from 2500,00"]],
    ["other", "Alugo salão de festa por 600 o dia e cama elástica 150", ["Aluguel de salão de festa: measure diaria 600,00", "Aluguel de cama elástica: fixed 150,00"]],
    ["other", "Faço frete e mudança em toda a região. Frete pequeno 50, grande 120", ["Mudança: quote", "Frete: fixed [Pequeno=50,00 Grande=120,00]"]],
    ["other", "Tenho escolinha de futebol, mensalidade 90, treino terça e quinta às 18h, alunos de 6 a 14 anos", []],
    ["food", "Pizza grande 55, média 45 e broto 30. Sabores: calabresa, portuguesa e frango. Borda recheada 8 reais", ["Pizza grande: fixed 55,00 [Calabresa Portuguesa Frango]", "Pizza média: fixed 45,00 [Calabresa Portuguesa Frango]", "Pizza broto: fixed 30,00 [Calabresa Portuguesa Frango]", "Borda recheada: fixed 8,00"]],
    ["food", "Tenho uma hamburgueria. X-salada 24 e batata frita 18. Pão francês 18,90 kg", ["X-salada: fixed 24,00", "Batata frita: fixed 18,00", "Pão francês: measure kg 18,90"]],
    ["sweets", "Vendo geladinho gourmet 5 reais. Sabores ninho com nutella, morango e maracujá", ["Geladinho gourmet: fixed 5,00 [Ninho com nutella Morango Maracujá]"]],
    ["install", "Sou encanador há 20 anos, atendo a região, conserto vazamento, troco registro e desentupo pia", ["Conserto de vazamento: quote", "Troca de registro: quote", "Desentupimento de pia: quote"]],
    ["other", "Sou diarista, 150 a diária, e passo roupa por 40 reais o cesto", ["Diária de faxina: measure diaria 150,00", "Serviço de passar roupa: fixed 40,00"]],
    ["other", "Dou aula de inglês online, turma de 5 alunos, matrícula 50 e mensalidade 180", []],
    ["other", "Dou aula de violão, 80 a hora", ["Aula de violão: measure hora 80,00"]],
  ])("%s: %s", (trade, story, want) => expect(items(plan(story, trade))).toEqual(want));

  it("tempo e prazo ficam no item certo", () => {
    const cut = plan("Corte 35 leva 40 minutos, barba 25 leva meia hora", "beauty");
    expect(cut.items.map((i) => i.minutes)).toEqual([45, 30]);
    expect(plan("Faço bolo de festa por encomenda, com 3 dias de prazo, e vendo fatia na sexta").items.map((i) => i.leadDays)).toEqual([3, null]);
  });
  it("preço que pode ser dos dois itens vem para confirmar", () => {
    expect(plan("Vendo bolo caseiro e torta 80 reais").items.map((i) => i.asks[0]?.value)).toEqual([undefined, 8000]);
  });
});

describe("os exemplos da própria tela dão um bom começo", () => {
  const WANT: Record<ChargeTrade, string[][]> = {
    sweets: [["Bolo de festa: measure kg", "Fatia: fixed"], ["Brigadeiro: qty 50 100", "Beijinho: qty 50 100", "Coxinha: qty 50 100"], ["Pão: measure kg", "Salgado: fixed", "Bolo caseiro inteiro: fixed"], ["Mesa de doces: quote"]],
    food: [["Marmita: fixed [Pequena Média Grande]"], ["Hambúrguer: fixed", "Porção de batata: fixed", "Suco: fixed", "Refrigerante: fixed"], ["Pizza grande: fixed []", "Pizza broto: fixed []"], ["Almoço: from", "Churrasco para festa: from"]],
    fashion: [["Vestido: fixed [P M G GG]", "Blusa: fixed [P M G GG]", "Calça feminina: fixed [P M G GG]"], ["Tênis: fixed [34 35 36 37 38 39 40 41 42 43 44]", "Sandália: fixed [34 35 36 37 38 39 40 41 42 43 44]", "Chinelo: fixed [34 35 36 37 38 39 40 41 42 43 44]"], ["Barra de calça: from", "Ajuste de vestido: from"], ["Uniforme: quote"]],
    retail: [["Caneca: fixed", "Quadro: fixed", "Cesta de presente: from"], ["Caneca: fixed", "Camiseta: fixed", "Convite: qty 50 100"], ["Cimento: fixed", "Tinta: fixed", "Piso: measure m2", "Fio: measure m"], []],
    beauty: [["Corte: fixed", "Escova: from", "Luzes: from", "Progressiva: from"], ["Corte: fixed", "Barba: fixed", "Corte e barba: fixed"], ["Manicure: fixed", "Pedicure: fixed", "Sobrancelha: fixed", "Pacote de sessões: qty 4"], ["Cabelo: quote", "Maquiagem: quote"]],
    pet: [["Banho: from", "Tosa: from"], ["Cuidado de cachorro: measure diaria"], ["Passeio com cachorros: measure hora"]],
    auto: [["Lavagem de carro: from", "Lavagem de moto: fixed", "Lavagem simples: fixed", "Lavagem completa: from"], ["Polimento: from", "Higienização de bancos: from", "Vitrificação: from"], ["Funilaria: quote", "Pintura: quote"]],
    install: [["Pintura: measure m2", "Textura: quote"], ["Troca de tomada: quote", "Troca de chuveiro: quote", "Instalação de luminária: from", "Parte elétrica da obra: quote"], ["Instalação de ar-condicionado: from", "Limpeza de ar-condicionado: quote", "Conserto de ar-condicionado: quote"], ["Diária de pedreiro: measure diaria", "Reforma: quote", "Assentamento de piso: measure m2"]],
    health: [["Primeira consulta: fixed", "Retorno: fixed"], ["Fisioterapia: fixed", "Avaliação: fixed", "Sessão avulsa: fixed", "Pacote de sessões: qty 10"], ["Cuidado de idosos: measure hora"]],
    project: [["Projeto de casa: quote", "Projeto de reforma: quote"], ["Projeto de interiores: quote", "Consultoria: measure hora"], ["Planta baixa: from", "Laudo: from", "Regularização de imóvel: from"]],
    photo: [["Fotos de gestante: quote", "Fotos de família: quote", "Fotos de aniversário: quote", "Pacote de fotos: qty 10 20"], ["Fotos e vídeo de casamento: quote", "Fotos e vídeo de formatura: quote"], ["Foto de produto: quote", "Foto de comida: quote", "Vídeo curto: quote"]],
    other: [["Aula particular: measure hora"], ["Carreto: from", "Mudança: quote"], ["Faxina: measure diaria", "Limpeza depois de obra: quote"], ["Aluguel de mesa: quote", "Aluguel de cadeira: quote", "Aluguel de brinquedo: quote", "Decoração: quote"]],
  };
  for (const trade of CHARGE_TRADES)
    storyExamples(trade).forEach((e, n) => it(`${trade}: ${e.label}`, () => expect(items(plan(e.text, trade))).toEqual(WANT[trade][n])));

  it("o caminho de cada um", () => {
    const of = (trade: ChargeTrade, n: number) => plan(storyExamples(trade)[n].text, trade);
    expect(of("other", 0)).toMatchObject({ lead: "course", steps: [{ id: "course" }] });
    expect(of("retail", 3)).toMatchObject({ lead: "on-request", items: [] });
    expect(steps(of("beauty", 1))).toContain("agenda");
    expect(of("project", 0)).toMatchObject({ lead: "works" });
    expect(of("project", 0).works.map((w) => w.title)).toEqual(["Projeto de casa", "Projeto de reforma"]);
    expect(steps(of("food", 2))).toContain("delivery");
    expect(of("sweets", 0).lead).toBe("items");
    const cars = localPlan(talk(storyExamples("retail", { vehicles: true })[0].text), store("retail", { sellsVehicles: true }));
    expect(cars).toMatchObject({ lead: "vehicles", items: [], steps: [{ id: "vehicles" }] });
  });
});

describe("melhor poucos itens certos do que lixo", () => {
  it.each([
    "Oi, tudo bem? Quero vender mais.", "Tenho 12 anos de experiência.", "Atendo das 8 às 18, de segunda a sexta.", "Trabalho com qualidade e carinho.", "Minha loja fica na rua das flores 123, perto da praça.", "Não sei como começar, me ajuda?", "Aceito pix, cartão e dinheiro.", "asdf qwrt 123", "???", "Comecei em 2010 com a minha mãe e hoje atendo a cidade toda.", "A loja é da família e a gente ama o que faz.",
  ])("%s", (story) => expect(items(plan(story, "retail"))).toEqual([]));
  it("modelo de carro não vira produto", () => expect(plan("Vendo carros seminovos, temos sedan, picape e hatch, financiamos", "retail")).toMatchObject({ lead: "vehicles", items: [] }));
  it("sem entender nada, pergunta uma vez e ainda mostra um caminho depois", () => {
    const p = plan("Quero vender mais", "retail");
    expect(p.asks).toHaveLength(1);
    expect(p.asks[0].options.length).toBeGreaterThanOrEqual(2);
    expect(p.asks[0].options.length).toBeLessThanOrEqual(4);
    const again = localPlan(talk("Quero vender mais", [p.asks[0].question, p.asks[0].options[0]]), store("retail"));
    expect(again.asks).toEqual([]);
    expect(again.steps.length).toBeGreaterThan(0);
  });
  it("produto proibido fica de fora, com aviso", () => {
    const p = plan("Vendo cigarro, vape e isqueiro", "retail");
    expect(items(p)).toEqual(["Isqueiro: fixed"]);
    expect(p.advice).toMatch(/não pode/);
  });
  it("número que não é preço não vira preço", () => {
    expect(items(plan("Tenho 12 anos de experiência e faço bolo de pote. Atendo até as 18", "sweets"))).toEqual(["Bolo de pote: fixed"]);
    expect(items(plan("Vendo pneu aro 13 e aro 14", "auto"))[0]).not.toMatch(/\d,\d\d/);
  });
  it("texto enorme e estranho não trava nem estoura limite", () => {
    const t = Date.now();
    const p = plan(`Vendo ${"bolo de cenoura, torta e ".repeat(45)}`);
    expect(p.items).toHaveLength(2);
    plan(", e ".repeat(300));
    plan("1".repeat(1200));
    expect(plan(Array.from({ length: 60 }, (_, i) => `doce ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}zu`).join(", ").replace(/^/, "Vendo ")).items.length).toBe(12);
    expect(Date.now() - t).toBeLessThan(1500);
  });
});

describe("conversa, loja e ramo", () => {
  it("resposta completa o preço; pedido troca, põe e tira", () => {
    const go = (...turns: [string, string][]) => items(localPlan(talk("Vendo fatia de bolo e torta", ...turns), store()));
    expect(go(["Qual é o preço da fatia de bolo?", "12"])).toEqual(["Fatia de bolo: fixed 12,00", "Torta: measure kg"]);
    expect(go(["", "também vendo pudim 9 reais"])).toEqual(["Fatia de bolo: fixed", "Torta: measure kg", "Pudim: fixed 9,00"]);
    expect(go(["", "tira a torta"])).toEqual(["Fatia de bolo: fixed"]);
    expect(go(["", "não faço torta"])).toEqual(["Fatia de bolo: fixed"]);
    expect(go(["", "a fatia de bolo é 15 reais"], ["", "deixa mais simples"])).toEqual(["Fatia de bolo: fixed 15,00", "Torta: measure kg"]);
  });
  it("o que já está na loja vem marcado", () => expect(plan("Vendo pudim e torta", "sweets", { existing: ["PUDIM"] }).items.map((i) => i.exists)).toEqual([true, false]));
  it("serviço numa loja de produto: só sugere ligar quando a profissão é clara", () => {
    expect(plan("Sou barbeiro, corte 35", "retail")).toMatchObject({ asService: "beauty" });
    expect(plan("Vendo caneca", "retail").asService).toBeNull();
    expect(plan("Sou barbeiro, corte 35", "beauty").asService).toBeNull();
    expect(plan("Dou curso de violão com mensalidade de 150", "retail")).toMatchObject({ asService: "other", lead: "course" });
  });
  it("saúde nunca sugere antes e depois; reforma sugere", () => {
    expect(plan("Sou dentista e faço clareamento e limpeza. Quero mostrar meus trabalhos", "health").works.every((w) => w.kind === "GALLERY")).toBe(true);
    expect(plan("Faço reforma de banheiro", "install").works).toMatchObject([{ title: "Reforma de banheiro", kind: "BEFORE_AFTER" }]);
  });
  it("sempre honesto: fonte, textos curtos e sem travessão", () => {
    for (const trade of CHARGE_TRADES)
      for (const e of storyExamples(trade)) {
        const p = plan(e.text, trade);
        expect(p.source).toBe("rules");
        expect(p.heard.length).toBeLessThanOrEqual(160);
        expect(p.advice.length).toBeLessThanOrEqual(360);
        expect(JSON.stringify(p)).not.toMatch(/[—–]|undefined|NaN/);
        expect(p.steps.length).toBeLessThanOrEqual(4);
        // quem atende pode ouvir uma pergunta da profissão, uma por vez
        expect(p.asks.filter((a) => !a.id.startsWith("oficio-"))).toEqual([]);
        expect(p.asks.length).toBeLessThanOrEqual(1);
        for (const i of p.items) {
          const answers = Object.fromEntries(i.asks.map((a) => [a.key, a.kind === "names" ? "Uva, Limão" : "10"]));
          expect(completeFix(i.fix, i.asks, answers).ok).toBe(true);
          const pick = readPick({ ...i, answers }, trade);
          expect(pick && pickProduct(pick, trade)).toMatchObject({ ok: true });
        }
      }
  });
});
