import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanSection, hoursSummary, sectionOfErrors, sectionSummaries, sectionsWithError, STORE_SECTIONS, type SummaryInput } from "@/lib/store-sections";

const nine: [string, string][] = [["08:00", "18:00"]];
const h = (days: number[], slots = nine) => Object.fromEntries(days.map((d) => [String(d), slots]));

describe("Minha loja: qual assunto abrir", () => {
  it("aceita só assuntos que existem; endereço antigo das redes abre Contato", () => {
    expect(cleanSection("horarios")).toBe("horarios");
    expect(cleanSection("redes")).toBe("contato");
    for (const v of ["", null, undefined, "x", ["horarios"], "constructor"]) expect(cleanSection(v)).toBeNull();
  });

  it("erro ao salvar leva ao assunto do campo", () => {
    expect(sectionOfErrors({ pixKey: ["x"] }, null)).toBe("pagamento");
    expect(sectionOfErrors({ "openingHours.3.0": ["x"], openingHours: ["x"] }, "sobre")).toBe("horarios");
    // já está no assunto com erro: não troca de tela
    expect(sectionOfErrors({ name: ["x"], pixKey: ["y"] }, "pagamento")).toBeNull();
    expect(sectionOfErrors({}, "sobre")).toBeNull();
    expect(sectionOfErrors({ campoNovo: ["x"] }, "sobre")).toBeNull();
  });

  it("todo assunto tem nome", () => {
    for (const s of STORE_SECTIONS) expect(s.label.length, s.id).toBeGreaterThan(3);
  });
});

describe("resumo dos horários em uma linha", () => {
  it("dias seguidos com o mesmo horário viram faixa", () => {
    expect(hoursSummary(h([1, 2, 3, 4, 5, 6]))).toBe("Seg a sáb, 08:00 às 18:00");
    expect(hoursSummary(h([0, 1, 2, 3, 4, 5, 6]))).toBe("Todos os dias, 08:00 às 18:00");
    expect(hoursSummary(h([1, 2]))).toBe("Seg e ter, 08:00 às 18:00");
    expect(hoursSummary(h([3]))).toBe("Qua, 08:00 às 18:00");
  });
  it("sábado diferente, intervalo de almoço e 24 horas", () => {
    expect(hoursSummary({ ...h([1, 2, 3, 4, 5]), "6": [["08:00", "12:00"]] })).toBe("Seg a sex, 08:00 às 18:00 · Sáb, 08:00 às 12:00");
    expect(hoursSummary(h([1, 2, 3], [["08:00", "11:00"], ["13:00", "18:00"]]))).toBe("Seg a qua, 08:00 às 11:00 e 13:00 às 18:00");
    expect(hoursSummary(h([5, 6, 0], [["00:00", "00:00"]]))).toBe("Sex a dom, 24 horas");
  });
  it("muitos horários diferentes: conta os dias; vazio: null", () => {
    expect(hoursSummary({ "1": [["08:00", "12:00"]], "3": [["09:00", "12:00"]], "5": [["10:00", "12:00"]] })).toBe("Aberta 3 dias por semana");
    expect(hoursSummary({})).toBeNull();
    expect(hoursSummary({ "1": [] })).toBeNull();
  });
});

describe("resumo de cada assunto na lista", () => {
  const base: SummaryInput = {
    name: "Doceria da Ana", category: "Doces", logo: true, cover: true, whatsapp: "(18) 99712-3456", socials: 2,
    hours: h([1, 2, 3, 4, 5]), address: "Rua A, 1", pickup: true, delivery: true, fee: 500, zones: 0, atHome: false,
    payments: ["PIX", "CARD"], pixKey: true, serviceKind: "Beleza", booking: false, services: false, onRequest: false, garage: false,
  };
  const of = (over: Partial<SummaryInput>) => sectionSummaries({ ...base, ...over });

  it("loja completa: diz o que está valendo, sem alerta", () => {
    const s = of({});
    expect(s.sobre).toEqual({ text: "Doceria da Ana · Doces" });
    expect(s.visual).toEqual({ text: "Logo e capa prontos" });
    expect(s.contato).toEqual({ text: "(18) 99712-3456 · 2 redes sociais" });
    expect(s.horarios).toEqual({ text: "Seg a sex, 08:00 às 18:00" });
    expect(s.entrega).toEqual({ text: "Retirada e entrega (R$\u00a05,00)" });
    expect(s.pagamento).toEqual({ text: "Pix e cartão · Pix pelo app ligado" });
    expect(s.tipo).toEqual({ text: "Produtos com preço" });
  });

  it("o que falta aparece como pendência", () => {
    const s = of({ logo: false, cover: false, whatsapp: "", socials: 0, hours: {}, address: "", pickup: false, delivery: false, payments: [] });
    expect(s.visual).toEqual({ text: "Falta o logo e a capa", todo: true });
    expect(s.contato).toEqual({ text: "Falta o WhatsApp", todo: true });
    expect(s.horarios).toEqual({ text: "Diga quando a loja abre", todo: true });
    expect(s.entrega).toEqual({ text: "Diga como o cliente recebe", todo: true });
    expect(s.pagamento).toEqual({ text: "Marque pelo menos uma", todo: true });
    expect(of({ address: "" }).entrega).toEqual({ text: "Falta o endereço", todo: true });
    expect(of({ logo: false }).visual.text).toBe("Falta o logo");
  });

  it("entrega grátis, por bairro e serviço em casa", () => {
    expect(of({ fee: 0, pickup: false }).entrega.text).toBe("Entrega (grátis)");
    expect(of({ fee: null }).entrega.text).toBe("Retirada e entrega (taxa a combinar)");
    expect(of({ zones: 4 }).entrega.text).toBe("Retirada e entrega (taxa por bairro)");
    expect(of({ atHome: true }).entrega.text).toBe("No seu endereço e na casa do cliente (R$\u00a05,00)");
  });

  it("serviço: ramo e jeito de marcar; tipos ligados", () => {
    expect(of({ booking: true }).servico.text).toBe("Beleza · horário marcado");
    expect(of({}).servico.text).toBe("Beleza · dia e período");
    expect(of({ services: true, garage: true }).tipo.text).toBe("Serviços · Veículos");
    expect(of({ onRequest: true }).tipo.text).toBe("Produtos sob consulta");
  });

  it("assuntos com erro, na ordem da lista", () => {
    expect(sectionsWithError({ pixKey: ["x"], name: ["y"] })).toEqual(["sobre", "pagamento"]);
    expect(sectionsWithError(undefined)).toEqual([]);
  });
});

describe("textos de “Endereço e entrega” em loja de serviço", () => {
  // Beleza, Saúde e Serviços já são serviço com a chave "presta serviços" desligada: o cliente lê "No seu
  // endereço", e o painel não pode dizer "Retirada: o cliente busca no balcão"
  const src = readFileSync("src/components/painel/store-form.tsx", "utf8");
  const block = (id: string) => src.split(`{...at("${id}")}>`)[1]?.split("</FormSection>")[0] ?? "";

  it("a tela segue a mesma regra do cliente (categoria ou chave), e não só a chave", () => {
    const raw = block("entrega").match(/\bservices \?/g) ?? [];
    expect(raw).toEqual([]);
    for (const text of ["Onde você atende", "No meu endereço", "Na casa do cliente", "Taxa de deslocamento"]) {
      expect(block("entrega").includes(`{isService ? "${text}"`), text).toBe(true);
    }
  });

  it("o resumo na lista também; a chave em si continua mostrando o que foi marcado", () => {
    expect(src.includes("atHome: isService,")).toBe(true);
    expect(block("tipo").includes("checked={services}")).toBe(true);
  });
});

it("o e-mail da loja não vai para a página dela, e o campo diz para que serve", () => {
  // fica no meio do telefone, do WhatsApp e das redes, que aparecem para os clientes
  const src = readFileSync("src/components/painel/store-form.tsx", "utf8");
  const field = /<Field label="E-mail"[^>]*>/.exec(src)?.[0] ?? "";
  expect(field).toContain('hint="Só o Vitraa vê. Usamos para falar com você."');
});
