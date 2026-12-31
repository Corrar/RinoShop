/** O que cada profissão costuma oferecer: reconhecer só quem presta o serviço, e todo pacote virar item de verdade na loja. */
import { describe, expect, it } from "vitest";
import { sheetExample, catalogExamples } from "@/lib/catalog-examples";
import { parseProductSheet } from "@/lib/product-import";
import { readyKind, readyMenus, readyProduct } from "@/lib/ready-items";
import { guessServiceKind, serviceMenu, serviceSuggestions } from "@/lib/service-kinds";
import { RETURN_DAYS } from "@/lib/service-product";
import { cleanDuration, parseQuestions } from "@/lib/service-questions";
import { PACKS, packOf, type PackId } from "@/lib/trade-packs";
import { normalize } from "@/lib/utils";

const id = (name: string, categorySlug = "servicos", more: object = {}) => packOf({ name, categorySlug, ...more })?.id ?? null;

/** nome, sempre em Serviços, salvo quando a categoria vem escrita */
const KNOWN: Partial<Record<PackId, readonly (string | readonly [string, string])[]>> = {
  nutri: ["Nutricionista Ana Prado", "Ana Prado Nutrição Esportiva", ["NUTRI ANA", "saude"]],
  psico: ["Psicóloga Bia Lima", "PSICOLOGO CAIO", "Consultório de Psicologia Bia"],
  fisio: ["Fisioterapeuta João Reis", ["Fisioterapia Reis", "saude"]],
  dentist: ["Dentista Dr. Caio Reis", ["Odontologia Sorriso Largo", "saude"]],
  fono: ["Fonoaudióloga Lia Mota", ["Fonoaudiologia Lia", "saude"], "fonoaudiologo Davi"],
  ocupacional: ["Terapeuta ocupacional Iara", ["Terapia Ocupacional Iara Luz", "saude"]],
  veterinaria: [["Clínica Veterinária Amigo Fiel", "pet"], ["Médico Veterinário Téo Dias", "servicos"], ["veterinarias do bairro", "pet"]],
  "banho-tosa": [["Banho e Tosa da Lu", "pet"], ["Lu Tosadora", "pet"], ["Estética Animal Lu", "pet"], "Banho & Tosa Lu"],
  adestrador: ["Adestrador Beto Luz", ["Adestramento de cães Beto", "pet"], "Adestradora Nina"],
  barbeiro: [["Barbearia do Téo", "beleza"], ["Téo Barbeiro", "beleza"], ["Barber Shop Téo", "beleza"], "Barbeiros da Vila"],
  cabelo: [["Cabeleireira Nair", "beleza"], ["Salão da Bárbara", "beleza"], ["Cabelereiro Ivo", "beleza"], ["Salão de Beleza Nair", "beleza"], ["Trancista Dara", "beleza"]],
  unhas: [["Manicure Rê", "beleza"], ["Rê Nails", "beleza"], ["Studio de Unhas Rê", "beleza"], ["Manicure e Pedicure Rê", "beleza"], ["Nail Designer Rê", "beleza"]],
  cilios: [["Lash Designer Gabi", "beleza"], ["Cílios da Gabi", "beleza"], ["Cílios e Sobrancelhas Gabi", "beleza"], ["Lash e Brow Gabi", "beleza"]],
  sobrancelhas: [["Design de Sobrancelhas Gabi", "beleza"], ["Designer de Sobrancelhas Gabi", "servicos"], ["Gabi Brows", "beleza"], ["Brow Designer Gabi", "beleza"], ["Micropigmentação Gabi", "beleza"], ["Gabi Microblading", "beleza"]],
  estetica: [["Esteticista Cléo", "beleza"], ["Clínica de Estética Cléo", "beleza"], ["Limpeza de pele da Cléo", "beleza"]],
  maquiagem: [["Maquiadora Sol", "beleza"], ["Sol Makeup", "beleza"], ["Sol Maquiagem", "beleza"], ["Maquiagem e Penteado Sol", "beleza"]],
  depilacao: [["Depilação da Lia", "beleza"], ["Lia Depiladora", "beleza"], ["Depilação a laser Lia", "beleza"]],
  massagem: [["Massoterapeuta Iara", "beleza"], ["Massagens Iara", "beleza"], ["Iara Massagista", "saude"], "Drenagem linfática Iara"],
  podologia: [["Podóloga Rita", "saude"], ["Podologia da Rita", "beleza"], "Podólogo Rui"],
  tatuagem: [["Tatuador Kim", "outros"], ["Kim Tattoo", "outros"], ["Estúdio de Tatuagem Kim", "beleza"], ["Tatuadora Kim", "servicos"]],
  personal: ["Personal Trainer Ivo", ["Personal Nina", "saude"], "Treinador pessoal Ivo"],
  aulas: ["Professora particular Vera", "Reforço escolar da Vera", "Aulas de violão com Téo", "Aula particular de matemática"],
  idiomas: ["Professora de inglês Vera", "Aulas de espanhol com Paco", "Professor de idiomas Paco", "Teacher Vera Inglês"],
  eletricista: ["Eletricista Beto", "ELETRICISTAS UNIDOS", "Elétrica Beto", "Instalações Elétricas Beto", ["Eletricista Beto", "casa-e-construcao"]],
  encanador: ["Encanador Zeca", "Zeca encanamentos", "Desentupidora do Zeca", "Bombeiro hidráulico Zeca", "Hidráulica do Zeca"],
  "ar-condicionado": ["Dr. Ar Condicionado", "João Refrigeração", "Climatização Reis", "Técnico de ar-condicionado Davi"],
  pintor: ["Pintor Raul", "Raul Pinturas", "Pintura residencial Raul", "Pintora Rosa", "Pintores Reis"],
  pedreiro: ["Pedreiro Tião", "Tião Reformas", "Pedreiros da Vila", "Reformas em geral Tião"],
  marceneiro: ["Marceneiro Otto", ["Marcenaria do Otto", "casa-e-construcao"], "Móveis planejados Otto"],
  serralheiro: ["Serralheiro Dino", ["Serralheria Dino", "casa-e-construcao"], "Serralheria e portões Dino"],
  jardineiro: ["Jardineiro Lino", "Jardinagem do Lino", "Paisagista Lina", "Poda de árvores Lino"],
  piscineiro: ["Piscineiro Rui", "Limpeza de piscinas Rui", "Manutenção de piscina Rui"],
  diarista: ["Diarista Dona Cida", "Faxina da Cida", "Faxineira Cida", "Limpeza pós-obra Cida"],
  cuidadora: ["Cuidadora de idosos Marta", "Marta Cuidadora", "Cuidadores da Vila"],
  costureira: ["Costureira Nair", "Ateliê de costura Nair", "Alfaiate Nilo", "Ajustes de roupas Nair", "Conserto de roupas Nair"],
  "lava-jato": [["Lava-jato do Kiko", "automotivo"], ["Lava Rápido Kiko", "automotivo"], ["Lavagem de carros Kiko", "automotivo"], ["Kiko Estética Automotiva", "automotivo"], "Lavajato Kiko"],
  mecanico: [["Oficina Mecânica do Jota", "automotivo"], ["Mecânico Jota", "automotivo"], ["Auto Elétrica Jota", "automotivo"], "Mecânica Jota"],
  borracharia: [["Borracharia do Nico", "automotivo"], ["Borracheiro Nico", "automotivo"], "Borracharia 24 horas"],
  chaveiro: ["Chaveiro 24h", "Chaveiro do Léo", "Léo Chaveiro Automotivo"],
  montador: ["Montador de móveis Ari", "Montagem de móveis Ari", "Montador de móveis planejados Ari"],
  dedetizacao: ["Dedetizadora Limpa Tudo", "Dedetização do Edu", "Controle de pragas Edu"],
  frete: ["Fretes do Zé", "Zé Carretos", "Mudanças e fretes Zé", "Frete e mudança do Zé"],
  "assistencia-tecnica": [["Conserto de celular do Gil", "eletronicos"], ["Assistência Técnica Gil", "eletronicos"], "Manutenção de computadores Gil", "Técnico em informática Gil", "Clínica do Celular"],
  eletrodomesticos: ["Conserto de eletrodomésticos Ary", "Conserto de geladeira e máquina de lavar Ary", "Assistência técnica de eletrodomésticos Ary"],
  fotografo: ["Fotógrafa Lua Dias", "Lua Fotografia", "Foto Estúdio Lua", "Videomaker Davi", "Fotografia de produtos Lua"],
  som: ["DJ Pepe", "Pepe Som e Luz", "Aluguel de som Pepe", "Sonorização Pepe"],
  "decoracao-festa": ["Decoração de festas Mel", ["Mel Decorações Infantis", "presentes"], "Decoradora de festas Mel", "Pegue e monte da Mel", "Balões e decoração de aniversário Mel"],
  cerimonial: ["Cerimonialista Rosa", "Cerimonial Rosa Luz", "Assessoria de casamentos Rosa"],
  projeto: ["Arquiteta Lara", "Studio Arquitetura", "Souza Engenharia", "Engenheiro civil Ivan", "Design de interiores Lara"],
  design: ["Designer gráfico Noa", "Social media Noa", "Noa Design Gráfico", "Gestão de redes sociais Noa"],
  contador: ["Contabilidade Lima", "Contadora Lúcia", "Escritório contábil Lima", "Contabilidade para médicos"],
  advogado: ["Silva Advocacia", "Advogada Clara Reis", "Advogados Reis e Silva", "Advocacia Imobiliária Reis"],
  despachante: ["Despachante Souza", "Souza Despachantes"],
  corretor: ["Imobiliária Centro Novo", "Corretor de imóveis Ítalo", "Corretora de imóveis Bia"],
};

describe("packOf: acha a profissão pelo nome", () => {
  it.each(Object.entries(KNOWN))("%s", (pack, names) => {
    for (const n of names) {
      const [name, slug] = typeof n === "string" ? [n, "servicos"] : n;
      expect(id(name, slug), name).toBe(pack);
      // sem acento e em maiúsculas dá no mesmo
      expect(id(normalize(name).toUpperCase(), slug), name).toBe(pack);
    }
  });
  it("todo pacote tem nome que chega nele", () => {
    expect(Object.keys(KNOWN).sort()).toEqual(Object.keys(PACKS).sort());
  });

  it("quem vende para a área, ensina ou representa a categoria não presta o serviço", () => {
    for (const n of [
      "Distribuidora para barbearias", "Casa do Eletricista", "Casa da Costureira", "Mundo das Unhas", "Materiais Elétricos Beto", "Loja do Pintor", "Loja de Informática", "Tintas e Pinturas", "Produtos para cabelo", "Cosméticos e Maquiagem",
      "Cadeiras de barbeiro", "Peças para lava-jato", "Autopeças e Mecânica", "Uniformes para diaristas", "Equipamentos para dentistas", "Produtos veterinários", "Farmácia Veterinária", "Material para tatuagem", "Máquinas de costura Nair", "Móveis para salão",
      "Escola de Barbeiros", "Curso de manicure", "Curso de fotografia", "Academia do Personal", "Colégio e Reforço", "Autoescola Volante", "Escola de Idiomas Mundo",
      "Sindicato dos Eletricistas", "Associação dos Contadores", "Software de contabilidade", "Sistema para barbearia", "Aplicativo para personal", "Franquia de depilação",
      "Vendo ar condicionado", "Venda de móveis planejados", "Aluguel de equipamentos de pintura", "Comercial Elétrica Reis", "Chaveiros personalizados", "Chaveiro de acrílico personalizado",
      "Bolos e decoração de festas", "Buffet e decoração de festas", "Artigos para festas", "Gráfica e fotografia", "Floricultura e jardinagem",
      "Gráfica Central", "Camisetas com fotografia", "Canecas e fotografias", "Quadros e fotografias", "Revelação e fotografia", "Câmeras e fotografia", "Convites e fotografia", "Doceria e decoração de festas",
    ]) for (const slug of ["servicos", "beleza", "casa-e-construcao", "outros"]) expect(id(n, slug), `${n} (${slug})`).toBeNull();
  });

  it("palavra parecida não engana", () => {
    for (const n of [
      "Ana Souza", "Espaço Bela", "Studio Bárbara", "Barbosa e Filhos", "Contadora de histórias Vera", "Despachante aduaneiro Reis", "Corretora de seguros Reis", "Corretor de seguros Ivo", "Personal Organizer Nina", "Personal Stylist Nina", "Personalizados da Nina",
      "Engenheiro de software Davi", "Engenharia de alimentos", "Fisioterapia veterinária", "Nutrição animal", "Pintura em tecido Rosa", "Funilaria e pintura Jota", "Som automotivo Pepe", "Decoração Casa Nova", "Salão de festas Alegria", "Salão paroquial", "Marido de aluguel Tião", "Limpeza Reis", "Oficina de arte",
      "Reforma de sofás Tião", "Cadeira de massagem", "Flash Entregas", "Frete grátis já", "Montagem de palco Reis", "Casa de Reis", "Cuidador de pets Nina", "Lavanderia Limpa", "Agência de turismo", "",
    ]) expect(id(n), n).toBeNull();
  });

  it("dois ramos no nome: não adivinha", () => {
    for (const n of ["Eletricista e Encanador Beto", "Elétrica e Hidráulica Reis", "Barbeiro e Cabeleireiro Ivo", "Unhas e Cílios da Rê", "Salão de cabelo e unhas", "Nutricionista e Personal Trainer", "Clínica de Psicologia e Nutrição", "Fisioterapia e Massoterapia Reis", "Dentista e Fonoaudióloga", "Contabilidade e Advocacia Reis", "Engenharia e Instalações Elétricas", "Reformas e Mudanças", "Pintor e Pedreiro", "Aulas de fotografia", "Dentista veterinário"])
      for (const slug of ["servicos", "beleza", "saude"]) expect(id(n, slug), `${n} (${slug})`).toBeNull();
  });

  it("só quem presta serviço: comida, roupa, mercado, farmácia e agro ficam de fora, a não ser com a chave ligada", () => {
    for (const slug of ["lanches", "restaurantes", "moda", "calcados", "mercados", "farmacias", "agro", null]) expect(id("Barbearia do Téo", slug as string), String(slug)).toBeNull();
    expect(id("Costureira Nair", "moda", { offersServices: true })).toBe("costureira");
    // loja de materiais com nome curto: sem a chave, "Elétrica" pode ser só loja
    for (const n of ["Elétrica Beto", "Hidráulica do Zeca"]) expect(id(n, "casa-e-construcao"), n).toBeNull();
    expect(id("Elétrica Beto", "casa-e-construcao", { offersServices: true })).toBe("eletricista");
    expect(packOf({})).toBeNull();
  });
});

describe("designer de sobrancelhas", () => {
  it("só sobrancelha é ela; com cílios, a lista das duas; de cabelo ou de quem vende, não", () => {
    expect(id("Gabi Lima", "beleza", { tagline: "Sobrancelha com henna e micropigmentação" })).toBe("sobrancelhas");
    expect(id("Gabi Lima", "beleza", { categoryOther: "Design de sobrancelhas" })).toBe("sobrancelhas");
    expect(id("Sobrancelhas e Extensão de Cílios Gabi", "beleza")).toBe("cilios");
    for (const n of ["Micropigmentação Capilar Reis", "Produtos para sobrancelhas", "Curso de sobrancelhas", "Brownie da Gabi", "Unhas e Sobrancelhas da Rê", "Tudo para designer de sobrancelhas"]) expect(id(n, "beleza"), n).toBeNull();
  });
  it("quem já está gravada em cílios continua lá, mesmo com sobrancelha no nome", () => {
    expect(id("Design de Sobrancelhas Gabi", "beleza", { trade: "cilios" })).toBe("cilios");
    expect(id("Gabi Lima", "beleza", { trade: "sobrancelhas" })).toBe("sobrancelhas");
  });
  it("a lista dela não fala de cílios e traz a volta marcada", () => {
    const { services, tips } = PACKS.sobrancelhas;
    expect(JSON.stringify(PACKS.sobrancelhas)).not.toMatch(/c[ií]lio|lash/i);
    expect(services.find((s) => s.name === "Design de sobrancelha")).toMatchObject({ priceType: "FIXED", returnDays: 20 });
    expect(services.find((s) => /^Micropigmentação/.test(s.name))?.priceType).toBe("FROM");
    expect(tips.join(" ")).toMatch(/fotos/);
  });
});

describe("packOf: o que vale mais", () => {
  it("a profissão gravada vem primeiro", () => {
    expect(id("Eletricista Beto", "servicos", { trade: "psico" })).toBe("psico");
    expect(id("Consultório Ana", "saude", { trade: "nutri" })).toBe("nutri");
  });
  it("“Outra” tira só as quatro da pergunta; o eletricista continua eletricista", () => {
    expect(id("Nutricionista Ana", "saude", { trade: "other" })).toBeNull();
    expect(id("Eletricista Beto", "servicos", { trade: "other" })).toBe("eletricista");
  });
  it("sem pista no nome: o ramo escrito, depois a frase", () => {
    expect(id("Kim Reis", "outros", { categoryOther: "Tatuagem" })).toBe("tatuagem");
    expect(id("Beto Reis", "servicos", { tagline: "Eletricista em toda a cidade" })).toBe("eletricista");
    expect(id("Beto Reis", "servicos", { tagline: "Elétrica, hidráulica e pintura residencial" })).toBeNull();
    // o nome fala mais alto que a frase
    expect(id("Eletricista Beto", "servicos", { tagline: "Fazemos também jardinagem" })).toBe("eletricista");
    // a loja não vira prestadora por causa da frase
    expect(id("Loja do Beto", "servicos", { tagline: "Eletricista em toda a cidade" })).toBeNull();
    expect(id("Beto Reis", "servicos", { tagline: "Tudo para o eletricista" })).toBeNull();
    // gráfica com "fotografia" na frase continua gráfica, e quem revela e copia não é fotógrafo
    expect(id("Gráfica Central", "servicos", { tagline: "Fotografia" })).toBeNull();
    expect(id("Lua Fotografia", "servicos", { description: "Revelação na hora e xerox" })).toBeNull();
    expect(id("Lua Fotografia", "servicos", { description: "Cenário e roupas inclusos" })).toBe("fotografo");
  });
  it("ramo gravado como foto e vídeo já diz tudo", () => {
    expect(id("Lua Dias", "servicos", { serviceKind: "photo" })).toBe("fotografo");
    expect(id("Eletricista Beto", "servicos", { serviceKind: "photo" })).toBe("eletricista");
  });
});

describe("cada pacote", () => {
  const all = Object.entries(PACKS).map(([k, p]) => [k, p] as const);
  const store = (p: PackId) => {
    const n = KNOWN[p]![0];
    return typeof n === "string" ? { name: n, categorySlug: "servicos" } : { name: n[0], categorySlug: n[1] };
  };
  it.each(all)("%s: serviços certos e prontos para gravar", (k, p) => {
    expect(p.id).toBe(k);
    expect(p.services.length).toBeGreaterThanOrEqual(3);
    expect(p.services.length).toBeLessThanOrEqual(k === "fotografo" ? 9 : 8);
    expect(new Set(p.services.map((s) => normalize(s.name))).size).toBe(p.services.length);
    for (const s of p.services) {
      expect(s.name.length, s.name).toBeLessThanOrEqual(60);
      expect(s.section.length, s.name).toBeLessThanOrEqual(40);
      if (s.durationMin != null) expect(cleanDuration(s.durationMin), s.name).toBe(s.durationMin);
      // sem tempo ninguém marca horário: só o sob orçamento, o por medida e o por quantidade ficam sem
      else expect(s.priceType === "QUOTE" || Boolean(s.unit) || Boolean(s.packs), s.name).toBe(true);
      if (s.priceType === "QUOTE") expect(s.price, s.name).toBe(0);
      else {
        expect(s.price, s.name).toBeGreaterThan(0);
        expect(s.price % 100, s.name).toBe(0);
      }
      if (s.returnDays != null) expect(RETURN_DAYS, s.name).toContain(s.returnDays);
      if (s.description) expect(s.description.length, s.name).toBeLessThanOrEqual(160);
      if (s.questions) expect(parseQuestions(s.questions.map((q, i) => ({ ...q, id: `p${i}` }))).map((q) => q.label), s.name).toEqual(s.questions.map((q) => q.label));
    }
    const about = store(p.id);
    const rows = readyMenus(about).services!.rows;
    // o acompanhamento por mês da lista não é um serviço da profissão: não tem preço de exemplo
    expect(rows.filter((r) => r.slots.every((x) => x.example !== null)).map((r) => r.name)).toEqual(p.services.map((s) => s.name));
    for (const r of rows) expect(typeof readyProduct(about, "services", r.id, r.slots.map((x) => x.example ?? 10_000)), r.name).toBe("object");
  });
  it.each(all)("%s: perguntas, dicas e exemplos curtos, sem travessão", (_, p) => {
    expect(p.asks.length).toBeGreaterThan(0);
    expect(p.asks.length).toBeLessThanOrEqual(4);
    expect(new Set(p.asks.map((a) => a.id)).size).toBe(p.asks.length);
    for (const a of p.asks) {
      expect(a.question.length, a.question).toBeLessThanOrEqual(60);
      expect(a.question).toMatch(/\?$/);
      expect(a.choices.length, a.question).toBeGreaterThanOrEqual(2);
      expect(a.choices.length, a.question).toBeLessThanOrEqual(4);
      for (const c of a.choices) expect(c.length, c).toBeLessThanOrEqual(28);
      if (a.why) expect(a.why.length, a.why).toBeLessThanOrEqual(80);
    }
    expect(p.tips.length).toBeGreaterThan(0);
    expect(p.tips.length).toBeLessThanOrEqual(3);
    for (const t of p.tips) expect(t.length, t).toBeLessThanOrEqual(110);
    expect(p.story.length).toBeGreaterThan(40);
    expect(p.story.length).toBeLessThanOrEqual(220);
    expect(JSON.stringify(p)).not.toMatch(/[—–]/);
    // pronto para trocar o do ramo inteiro
    const e = { ...catalogExamples({ kind: "service", serviceKind: p.kind }), ...p.examples };
    expect(e.name).toBe(p.services[0].name);
    for (const f of ["description", "options", "combo", "sections", "tags", "questions"] as const) expect(p.examples[f], f).toBeTruthy();
    const read = parseProductSheet(sheetExample(e));
    expect(read.issues).toEqual([]);
    expect(read.rows.length).toBe(p.examples.sheet!.length);
  });
  it("profissão com regra de propaganda não ouve falar de promoção nem de resultado", () => {
    for (const k of ["nutri", "psico", "fisio", "dentist", "fono", "ocupacional", "veterinaria", "advogado"] as const) {
      expect(PACKS[k].careful, k).toMatchObject({ noPromo: true, noResults: true });
      expect(PACKS[k].careful.note, k).toBeTruthy();
      const text = JSON.stringify({ ...PACKS[k], careful: null });
      expect(text, k).not.toMatch(/promo|desconto|gr[aá]tis|brinde|sorteio|antes e depois|garant|emagre/i);
    }
  });
  it("sem preço em lugar nenhum onde o conselho não deixa anunciar", () => {
    for (const k of ["dentist", "fono", "veterinaria", "advogado"] as const) {
      expect(PACKS[k].careful.quoteOnly, k).toBe(true);
      expect(PACKS[k].services.every((s) => s.priceType === "QUOTE"), k).toBe(true);
      expect(PACKS[k].examples.sheet, k).toEqual([]);
      expect(PACKS[k].story, k).not.toMatch(/\d+ reais|R\$/);
    }
    for (const p of Object.values(PACKS)) if (!p.careful.quoteOnly) expect(p.examples.sheet!.length > 0 || p.services.every((s) => s.priceType === "QUOTE"), p.id).toBe(true);
  });
  it("saúde e advocacia não perguntam doença nem o caso da pessoa", () => {
    for (const p of Object.values(PACKS)) {
      if (p.kind !== "health" && !["advogado", "cuidadora"].includes(p.id)) continue;
      const labels = p.services.flatMap((s) => (s.questions ?? []).map((q) => q.label)).join(" ");
      expect(labels, p.id).not.toMatch(/doen[cç]a|\bdor\b|sintoma|diagn[oó]stico|rem[eé]dio|problema|queixa/i);
    }
  });
});

describe("a lista pronta usa o pacote", () => {
  it("serviceMenu: com a loja, a lista da profissão; sem ela, a do ramo", () => {
    expect(serviceMenu("install", { store: { name: "Jardineiro Lino", categorySlug: "servicos" } })).toMatchObject({ title: "Comece pelos serviços que você faz", list: PACKS.jardineiro.services });
    expect(serviceMenu("install", { store: { name: "Ana Souza", categorySlug: "servicos" } }).list).toBe(serviceSuggestions("install"));
    expect(serviceMenu("health", { store: { trade: "nutri" } }).title).toBe("Comece pelos atendimentos que você faz");
  });
  it("quem ficou gravado em instalação sem ser de lá não vê ar-condicionado nem a pergunta do suporte", () => {
    const lino = { name: "Jardineiro Lino", categorySlug: "servicos", serviceKind: "install" };
    const m = readyMenus(lino).services!;
    expect(JSON.stringify(m)).not.toMatch(/ar-condicionado|chuveiro/i);
    for (const r of m.rows) expect(JSON.stringify(readyProduct(lino, "services", r.id, r.slots.map((s) => s.example ?? 10_000))), r.name).not.toMatch(/suporte/i);
    // o ramo que a loja escolheu continua gravado como está
    expect(readyKind(lino)).toBe("install");
  });
  it("no cadastro, a profissão do nome já escolhe o ramo", () => {
    const kind = (name: string) => guessServiceKind({ categorySlug: "servicos", name });
    expect(kind("Jardineiro Lino")).toBe("other");
    expect(kind("Clínica Veterinária Amigo")).toBe("pet");
    expect(kind("Barbeiro Téo")).toBe("beauty");
    expect(kind("Eletricista Beto")).toBe("install");
    expect(kind("Ana Souza")).toBe("install");
  });
});
