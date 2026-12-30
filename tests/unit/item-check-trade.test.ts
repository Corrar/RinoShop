/** O conferente com a profissão da loja: tempo, retorno, orçamento e o que o conselho não deixa. */
import { describe, expect, it } from "vitest";
import { chargeTrade } from "@/lib/charge-mode";
import { itemDigest } from "@/lib/item-check/digest";
import { checkRules } from "@/lib/item-check/rules";
import { completeFix, draftOf, fixLoses, fixProduct, itemLook, lookAfter, type FixRow, type ItemRow, type ItemWrong } from "@/lib/item-check/types";
import { PACKS, type PackId } from "@/lib/trade-packs";

const row = (over: Partial<ItemRow> = {}): ItemRow => ({ name: "Consulta", description: "", price: 18_000, priceType: "FIXED", options: [], questions: [], durationMin: 60, promoPrice: null, ...over });
const draft = (pack: PackId, over: Partial<ItemRow>, consult: number | null = null) => {
  const p = PACKS[pack];
  return draftOf(row(over), chargeTrade({ categorySlug: "servicos", serviceKind: p.kind }), { pack: p, consult });
};
const check = (...a: Parameters<typeof draft>) => checkRules(draft(...a));
const wrong = (...a: Parameters<typeof draft>): ItemWrong => {
  const v = check(...a).verdict;
  if (v.ok) throw new Error(`devia avisar: ${JSON.stringify(a)}`);
  return v;
};
const saved = (over: Partial<FixRow> = {}): FixRow => ({ name: "Consulta", price: 18_000, priceType: "FIXED", promoPrice: null, measure: null, options: [], questions: [], serves: null, leadTimeDays: null, stock: null, build: null, durationMin: 60, ...over });

describe("consulta e aula sem tempo", () => {
  it("consulta sem tempo: põe o tempo da profissão, sem mexer no preço", () => {
    const v = wrong("nutri", { name: "Consulta nutricional", durationMin: null });
    expect(v.fix).toEqual({ mode: "fixed", durationMin: 60 });
    expect(v.asks).toEqual([]);
    const d = draft("nutri", { name: "Consulta nutricional", durationMin: null });
    expect(itemLook(d).time).toBe("");
    expect(lookAfter(d, v.fix)).toMatchObject({ price: itemLook(d).price, time: "1h" });
    const r = fixProduct(saved({ durationMin: null }), v.fix, "health");
    expect(r.ok && r.data).toMatchObject({ price: 18_000, durationMin: 60 });
  });
  it.each([
    ["nutri", "Retorno", 30],
    ["nutri", "Consulta infantil", 60],
    ["psico", "Sessão de terapia", 60],
    ["aulas", "Aula de violão", 60],
    ["dentist", "Avaliação", 30],
  ] as const)("%s: %s → %i minutos", (pack, name, min) => {
    const quote = PACKS[pack].careful.quoteOnly;
    expect(wrong(pack, { name, durationMin: null, ...(quote ? { price: 0, priceType: "QUOTE" } : {}) }).fix.durationMin).toBe(min);
  });
  it("com tempo, por hora, em pacote ou outro serviço: nada a dizer", () => {
    expect(check("nutri", { name: "Consulta nutricional" }).verdict.ok).toBe(true);
    expect(check("aulas", { name: "Aula particular", durationMin: null, measure: { unit: "hora", min: 1, step: 1 } }).verdict.ok).toBe(true);
    expect(check("eletricista", { name: "Visita técnica", durationMin: null }).verdict.ok).toBe(true);
  });
});

describe("retorno mais caro que a consulta", () => {
  it("pergunta o preço certo, sem chutar", () => {
    const v = wrong("nutri", { name: "Retorno", price: 25_000, durationMin: 30 }, 18_000);
    expect(v.reason).toMatch(/consulta/);
    expect(v.asks).toEqual([expect.objectContaining({ key: "price", kind: "money", required: true })]);
    expect(v.asks[0].value).toBeUndefined();
    const done = completeFix(v.fix, v.asks, { price: "90,00" });
    const r = done.ok && fixProduct(saved({ name: "Retorno", price: 25_000 }), done.fix, "health");
    expect(r && r.ok && r.data.price).toBe(9_000);
  });
  it("igual, mais barato ou sem consulta: certo", () => {
    for (const [price, consult] of [[18_000, 18_000], [9_000, 18_000], [25_000, null]] as const) expect(check("nutri", { name: "Retorno", price, durationMin: 30 }, consult).verdict.ok).toBe(true);
  });
});

describe("o que o conselho não deixa", () => {
  it("advogado com preço: vira sob orçamento, sem valor de referência", () => {
    const v = wrong("advogado", { name: "Consulta", price: 30_000 });
    expect(v.fix).toEqual({ mode: "quote" });
    expect(v.reason).toMatch(/^A OAB não deixa/);
    const ref = wrong("advogado", { name: "Consulta", price: 30_000, priceType: "QUOTE" });
    expect(ref.fix).toEqual({ mode: "quote" });
    const r = fixProduct(saved({ price: 30_000, priceType: "QUOTE" }), ref.fix, "project");
    expect(r.ok && r.data).toMatchObject({ price: 0, priceType: "QUOTE" });
  });
  it("sob orçamento sem valor está certo, e a IA não opina", () => {
    for (const s of PACKS.dentist.services) expect(check("dentist", { name: s.name, price: 0, priceType: "QUOTE", durationMin: s.durationMin }), s.name).toEqual({ verdict: { ok: true }, doubtful: false });
  });
  it("saúde com promoção: tira só a promoção", () => {
    const v = wrong("nutri", { name: "Consulta nutricional", promoPrice: 15_000 });
    expect(v.fix).toEqual({ mode: "fixed", noPromo: true });
    expect(fixLoses({ promoPrice: 15_000, stock: null, serves: null, build: null }, v.fix)).toBe("Sai deste item: a promoção.");
    const r = fixProduct(saved({ promoPrice: 15_000 }), v.fix, "health");
    expect(r.ok && r.data).toMatchObject({ price: 18_000, promoPrice: null });
  });
  it("profissão sem essa regra continua com a promoção dela", () => {
    expect(check("barbeiro", { name: "Corte masculino", price: 4_000, promoPrice: 3_000, durationMin: 30 }).verdict.ok).toBe(true);
  });
});

describe("o conselho fala de atendimento, não do que a loja vende", () => {
  const GOODS = {
    veterinaria: ["Ração 10kg", "Coleira antipulga", "Kit higiene", "Shampoo para cães", "Brinquedo de corda", "Areia para gatos", "Petisco de frango", "Cama pet", "Antipulgas", "Vermífugo", "Tapete higiênico", "Caixa de transporte", "Solução para limpeza de ouvido", "Luva para tosa", "Alimentação natural", "Plaquinha de identificação", "Tag de identificação", "Lâmina de tosa", "Toalha de banho"],
    dentist: ["Escova de dente", "Creme dental", "Kit clareamento em casa", "Fio dental", "Enxaguante bucal", "Porta aparelho", "Porta-aparelho", "Estojo de aparelho", "Fixador de dentadura", "Pastilha de limpeza", "Cera ortodôntica"],
    fono: ["Livro de exercícios", "Jogo da memória", "Apostila de fala"],
    advogado: ["Livro", "E-book sobre aposentadoria", "Livro de consultas rápidas", "Guia do consumidor", "Caneca", "Código de processo civil comentado"],
  } as const;
  it.each(Object.entries(GOODS))("%s: produto com preço está certo", (pack, names) => {
    for (const name of names) for (const durationMin of [null, 30]) expect(check(pack as PackId, { name, price: 9_000, durationMin }).verdict, name).toEqual({ ok: true });
  });
  it("produto vendido por peso também", () => expect(check("veterinaria", { name: "Mistura especial", price: 2_000, durationMin: null, measure: { unit: "kg", min: 1, step: 1 } }).verdict.ok).toBe(true));
  it("nutricionista pode pôr o livro e o creme em promoção", () => {
    for (const name of ["Livro de receitas", "Creme hidratante", "Kit de temperos", "Whey"]) expect(check("nutri", { name, price: 5_000, promoPrice: 4_000, durationMin: null }).verdict, name).toEqual({ ok: true });
    for (const name of ["Pacote de consultas", "Plano alimentar", "Acompanhamento mensal", "Bioimpedância"]) expect(wrong("nutri", { name, promoPrice: 4_000, durationMin: null }).fix.noPromo, name).toBe(true);
  });
  it.each([
    ["veterinaria", ["Consulta", "Vacina V10", "Castração de gata", "Internação", "Microchipagem", "Cirurgia de catarata", "Raio-x", "Limpeza de tártaro", "Corte de unha"]],
    ["dentist", ["Canal", "Clareamento", "Faceta de resina", "Extração de siso", "Aparelho fixo", "Prótese", "Limpeza", "Implante", "Placa de bruxismo"]],
    ["fono", ["Sessão de fono", "Audiometria", "Kit 4 sessões"]],
    ["advogado", ["Consulta", "Divórcio", "Contrato de aluguel", "Inventário", "Defesa de multa", "Aposentadoria", "Ação trabalhista"]],
  ] as const)("%s: atendimento com preço continua avisado", (pack, names) => {
    for (const name of names) expect(wrong(pack, { name, price: 30_000, durationMin: null }).fix, name).toEqual({ mode: "quote" });
  });
  it("nome que não diz nada, mas tem tempo, é atendimento", () => {
    expect(wrong("dentist", { name: "Método Lua", price: 30_000, durationMin: 40 }).fix).toEqual({ mode: "quote" });
    expect(check("dentist", { name: "Método Lua", price: 30_000, durationMin: null }).verdict.ok).toBe(true);
  });
});

describe("serviço que é sob orçamento na profissão", () => {
  const job = PACKS.eletricista.services.find((s) => s.priceType === "QUOTE")!;
  it.each([
    ["eletricista", job.name, 20_000],
    ["frete", "Mudança pequena", 30_000],
    ["eletricista", "Instalação elétrica completa de quitinete", 350_000],
    ["encanador", "Conserto de vazamento", 12_000],
    ["marceneiro", "Painel de TV", 60_000],
    ["assistencia-tecnica", "Conserto de placa", 25_000],
    ["som", "DJ", 120_000],
    ["fotografo", "Fotos de casamento", 250_000],
    ["despachante", "Regularização de multas", 15_000],
  ] as const)("%s: %s com preço de verdade fica como a loja escreveu", (pack, name, price) => {
    expect(check(pack, { name, price }).verdict).toEqual({ ok: true });
  });
  it("todo serviço sob orçamento de todo pacote aceita o preço da loja", () => {
    for (const p of Object.values(PACKS)) {
      if (p.careful.quoteOnly) continue;
      for (const s of p.services) if (s.priceType === "QUOTE") expect(check(p.id, { name: s.name, price: 35_000, durationMin: s.durationMin ?? 60 }).verdict, `${p.id}: ${s.name}`).toEqual({ ok: true });
    }
  });
  it("R$ 1,00 não é preço de verdade: sugere, e a loja decide", () => {
    expect(wrong("eletricista", { name: job.name, price: 100 }).fix.mode).toBe("quote");
  });
  it("sob orçamento está certo", () => expect(check("eletricista", { name: job.name, price: 0, priceType: "QUOTE" }).verdict.ok).toBe(true));
});

describe("o que não é um atendimento com hora não pede tempo", () => {
  it.each([
    ["aulas", ["Aula gravada", "Aulas gravadas de violão", "Aula em vídeo", "Aula com apostila", "Aulas do mês", "Aula mensal", "Aulas 2x por semana", "Aulas 2 vezes por semana", "Aulas por semana", "Aulas pacote com 4", "Aula semanal"]],
    ["nutri", ["Consultas do mês", "Consulta mensal", "Consultas mensais", "Consulta pacote trimestral", "Consultas por mês"]],
    ["fisio", ["Aulas de pilates 2x por semana", "Sessões por semana", "Sessões do mês", "Sessão pacote com 10", "Sessões mensalidade"]],
    ["psico", ["Consultas 1 x por semana", "Sessões mensais", "Consulta plano mensal"]],
  ] as const)("%s", (pack, names) => {
    for (const name of names) expect(check(pack, { name, durationMin: null }).verdict, name).toEqual({ ok: true });
  });
  it("aula e consulta comuns continuam pedindo", () => {
    for (const [pack, name] of [["aulas", "Aula de violão"], ["nutri", "Consulta online"], ["fisio", "Aula de pilates"]] as const) expect(wrong(pack, { name, durationMin: null }).fix.durationMin, name).toBe(60);
  });
});

describe("tudo o que o app oferece passa na conferência dele", () => {
  it("nenhum serviço de nenhum pacote é avisado", () => {
    for (const p of Object.values(PACKS))
      for (const s of p.services) {
        if (s.packs) continue;
        const measure = s.unit ? { unit: s.unit, min: 1, step: 1 } : null;
        const v = check(p.id, { name: s.name, description: s.description ?? "", price: s.price, priceType: s.priceType, durationMin: s.durationMin, measure }, 100_000).verdict;
        expect(v, `${p.id}: ${s.name}`).toEqual({ ok: true });
      }
  });
});

describe("a profissão e o que a loja escreveu", () => {
  it("diária fechada é comum em quem cuida de idosos; a descrição por dia continua valendo", () => {
    expect(check("cuidadora", { name: "Diária de 8 horas", price: 18_000, durationMin: 480 }).verdict.ok).toBe(true);
    expect(wrong("nutri", { name: "Consulta nutricional", description: "Valor por hora" }).fix).toMatchObject({ mode: "measure", unit: "hora" });
  });
});

describe("quem não tem pacote", () => {
  it("rascunho e código iguais aos de antes", () => {
    const plain = draftOf(row({ durationMin: null, promoPrice: 100 }), "health");
    expect(plain).not.toHaveProperty("care");
    const pro = { pack: PACKS.nutri, consult: null };
    expect(itemDigest(draftOf(row(), "health", pro))).toBe(itemDigest(draftOf(row(), "health")));
    // a promoção que o conselho não deixa muda o código: "está certo assim" de antes não vale para ela
    expect(itemDigest(draftOf(row({ promoPrice: 100 }), "health", pro))).not.toBe(itemDigest(draftOf(row(), "health", pro)));
  });
});
