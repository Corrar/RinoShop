import { describe, expect, it } from "vitest";
import { readyMenus } from "@/lib/ready-items";
import {
  SERVICE_KINDS,
  cleanServiceKind,
  defaultServiceKind,
  guessServiceKind,
  optionPresets,
  questionPresets,
  serviceSuggestions,
  storeServiceKind,
} from "@/lib/service-kinds";
import { cleanDuration, parseQuestions } from "@/lib/service-questions";

describe("ramos de serviço", () => {
  it("ramo sugerido pela categoria", () => {
    expect(defaultServiceKind("automotivo")).toBe("auto");
    expect(defaultServiceKind("beleza")).toBe("beauty");
    expect(defaultServiceKind("saude")).toBe("health");
    expect(defaultServiceKind("servicos")).toBe("install");
    expect(defaultServiceKind("moda")).toBe("other");
    expect(defaultServiceKind(null)).toBe("other");
  });
  it("só aceita ramos conhecidos", () => {
    expect(cleanServiceKind("x")).toBeNull();
    expect(cleanServiceKind(undefined)).toBeNull();
    expect(cleanServiceKind("auto")).toBe("auto");
  });
  it("opções e perguntas prontas de cada ramo", () => {
    expect(optionPresets("auto")[0]).toMatchObject({ label: "Porte do veículo", min: 1, max: 1 });
    expect(optionPresets("install")[0].choices).toContain("12.000 BTUs");
    expect(optionPresets("beauty")[0].label).toBe("Comprimento do cabelo");
    expect(optionPresets("other")).toEqual([]);
    expect(questionPresets("auto")[0]).toMatchObject({ label: "Modelo do carro", kind: "text", required: true });
    expect(questionPresets("install")[0]).toMatchObject({ kind: "yesno" });
    expect(questionPresets("health")[0].label).toBe("É primeira consulta?");
  });
  it("todo modelo é válido pelas regras do próprio app", () => {
    for (const { id } of SERVICE_KINDS) {
      const sug = serviceSuggestions(id);
      // foto e vídeo cobra de cinco jeitos: a lista dela é maior
      expect(sug.length).toBeLessThanOrEqual(id === "photo" ? 9 : 6);
      for (const s of sug) {
        expect(s.name.length).toBeLessThanOrEqual(80);
        if (s.durationMin != null) expect(cleanDuration(s.durationMin)).toBe(s.durationMin);
        if (s.priceType === "QUOTE") expect(s.price).toBe(0);
        else expect(s.price).toBeGreaterThan(0);
      }
      const qs = questionPresets(id).map((q, i) => ({ ...q, id: `p${i}` }));
      expect(parseQuestions(qs)).toHaveLength(qs.length);
      for (const p of optionPresets(id)) expect(p.choices.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("ramo pet", () => {
  it("existe, vem da categoria pet e traz porte e pelo com tempo", async () => {
    const { SERVICE_KINDS, defaultServiceKind, optionPresets, questionPresets, serviceSuggestions, cleanServiceKind } = await import("@/lib/service-kinds");
    expect(SERVICE_KINDS.some((k) => k.id === "pet")).toBe(true);
    expect(cleanServiceKind("pet")).toBe("pet");
    expect(defaultServiceKind("pet")).toBe("pet");
    const porte = optionPresets("pet").find((p) => p.label === "Porte")!;
    expect(porte.min).toBe(1);
    expect(porte.choices.map((c) => (typeof c === "string" ? 0 : (c.minutes ?? 0)))).toEqual([0, 15, 30, 45]);
    const pelo = optionPresets("pet").find((p) => p.label === "Pelo")!;
    expect(pelo.choices.map((c) => (typeof c === "string" ? 0 : (c.minutes ?? 0)))).toEqual([0, 30]);
    expect(questionPresets("pet")[0]).toMatchObject({ label: "Nome e raça do pet", kind: "text", required: true });
    expect(serviceSuggestions("pet").map((s) => s.name)).toContain("Banho e tosa");
    expect(serviceSuggestions("pet").every((s) => s.durationMin && s.durationMin % 15 === 0)).toBe(true);
  });
});

describe("ramo projetos", () => {
  it("existe com serviços sob orçamento, tipo de imóvel e perguntas da obra", async () => {
    const { SERVICE_KINDS, optionPresets, questionPresets, serviceSuggestions, cleanServiceKind } = await import("@/lib/service-kinds");
    expect(SERVICE_KINDS.find((k) => k.id === "project")?.label).toBe("Projetos e consultoria");
    expect(cleanServiceKind("project")).toBe("project");
    const s = serviceSuggestions("project");
    expect(s.map((x) => x.name)).toContain("Projeto arquitetônico");
    expect(s.filter((x) => x.priceType !== "QUOTE").map((x) => x.name)).toEqual(["Visita técnica"]);
    expect(optionPresets("project")[0]).toMatchObject({ label: "Tipo de imóvel", min: 1, max: 1 });
    expect(questionPresets("project").find((q) => q.label === "Bairro e cidade da obra")).toMatchObject({ kind: "text", required: true });
    expect(questionPresets("project").find((q) => q.label === "Prazo desejado")?.choices).toEqual(["Sem pressa", "Até 3 meses", "Até 1 mês"]);
  });

  it("portfólio de projetos tem o próprio título", async () => {
    const { portfolioSectionTitle } = await import("@/lib/portfolio");
    expect(portfolioSectionTitle(true, "project")).toBe("Projetos realizados");
    expect(portfolioSectionTitle(true, "beauty")).toBe("Trabalhos realizados");
    expect(portfolioSectionTitle(false)).toBe("Galeria");
  });
});

describe("quem se cadastra em Serviços sem ser de instalação", () => {
  const kind = (name: string, more: object = {}) => guessServiceKind({ categorySlug: "servicos", name, ...more });
  it("profissional de saúde recebe consultas, não ar-condicionado", () => {
    for (const n of ["Nutricionista Ana Souza", "Ana Souza Nutrição", "Psicóloga Bia Lima", "Consultório de Psicologia", "Fisioterapeuta João", "Clínica Odontológica Sorriso", "Dentista Dr. Caio", "Fonoaudióloga Lia", "Podologia da Rê", "Clínica Médica Central", "Terapeuta ocupacional Iara"]) expect(kind(n), n).toBe("health");
    expect(kind("Ana Souza", { categoryOther: "Nutricionista" })).toBe("health");
    const about = { categorySlug: "servicos", name: "Nutricionista Ana Souza", offersServices: false };
    expect(JSON.stringify(readyMenus(about))).not.toMatch(/ar-condicionado|Visita técnica/i);
    expect(JSON.stringify(readyMenus(about))).toContain("Consulta");
  });
  it("quem só atende a área da saúde não é de saúde", () => {
    for (const n of ["Conserto de equipamentos odontológicos", "Contabilidade para médicos", "Clínica Veterinária Amigo", "Clínica de Estética Bella", "Nutrição Animal Campo", "Jalecos e uniformes para dentistas", "Clínica do Celular", "Marketing para nutricionistas"]) expect(kind(n), n).not.toBe("health");
  });
  it("escritório e projeto também não recebem a lista de instalação", () => {
    for (const n of ["Silva Advocacia", "Contabilidade Lima", "Imobiliária Centro", "Despachante Souza", "Costureira Nair", "Fretes do Zé", "Lavanderia Limpa", "Buffet Alegria"]) expect(kind(n), n).toBe("other");
    for (const n of ["Studio Arquitetura", "Souza Engenharia", "Arquiteta Lara"]) expect(kind(n), n).toBe("project");
  });
  it("quem instala ou conserta continua com ela, e na dúvida também", () => {
    for (const n of ["Eletricista Beto", "Engenharia e Instalações Elétricas", "João Refrigeração", "Ana Souza", "Encanador 24h", "Dr. Ar Condicionado", "Reformas e Mudanças"]) expect(kind(n), n).toBe("install");
  });
  it("o ramo escolhido no painel e a categoria que já diz o ramo valem mais", () => {
    expect(storeServiceKind({ categorySlug: "servicos", name: "Nutricionista Ana", serviceKind: "install" })).toBe("install");
    expect(guessServiceKind({ categorySlug: "beleza", name: "Nutricionista Ana" })).toBe("beauty");
  });
});
