/** Cadastro de serviço pela profissão: o que falta, o que o nome diz e o que o app preenche sozinho. */
import { describe, expect, it } from "vitest";
import { fillCharge, starter } from "@/components/painel/charge/fill";
import { chargeWire, emptyCharge, resolveCharge } from "@/components/painel/charge/form";
import { chargeTrade } from "@/lib/charge-mode";
import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { MAX_QUESTIONS } from "@/lib/service-questions";
import { PACKS } from "@/lib/trade-packs";
import { completeBasics, consultPrice, matchService, packOptions, packQuestions, professionOf, sectionFor, serviceHere, startAsks, undoStarter } from "@/lib/trade-fill";

const clinic = { categorySlug: "saude", trade: "nutri", serviceKind: "health", name: "Clínica Teste" };
const pro = professionOf(clinic, [])!;

describe("professionOf", () => {
  it("nutricionista vê os serviços que ainda faltam, sem repetir os que já tem", () => {
    expect(pro.pack.id).toBe("nutri");
    expect(pro.missing.map((s) => s.name)).toEqual(["Consulta nutricional", "Retorno", "Avaliação corporal"]);
    const later = professionOf(clinic, [{ name: "CONSULTA NUTRICIONAL", price: 20_000, priceType: "FIXED" }])!;
    expect(later.missing.map((s) => s.name)).toEqual(["Retorno", "Avaliação corporal"]);
    expect(later.consult).toBe(20_000);
  });
  it("quem vende produto continua igual, mesmo com nome de serviço", () => {
    expect(professionOf({ categorySlug: "lanches", name: "Lanche do Teste" }, [])).toBeNull();
    expect(professionOf({ categorySlug: "pet", name: "Banho e Tosa Teste", offersServices: false }, [])).toBeNull();
    expect(professionOf({ categorySlug: "pet", name: "Banho e Tosa Teste", offersServices: true }, [])?.pack.id).toBe("banho-tosa");
  });
  it("preço da consulta: o maior entre as consultas com preço, sem contar o retorno", () => {
    const row = (name: string, price: number, priceType = "FIXED") => ({ name, price, priceType });
    expect(consultPrice([row("Consulta", 15_000), row("Consulta em casa", 30_000), row("Consulta de retorno", 50_000), row("Consulta online", 0, "QUOTE")])).toBe(30_000);
    expect(consultPrice([row("Avaliação", 9000)])).toBeNull();
  });
});

describe("matchService: o nome digitado", () => {
  const name = (pack: keyof typeof PACKS, text: string) => matchService(PACKS[pack], text)?.name ?? null;
  it.each([
    ["nutri", "consulta nutricional", "Consulta nutricional"],
    ["nutri", "Consulta", "Consulta nutricional"],
    ["nutri", "Consulta nutricional online", "Consulta nutricional"],
    ["nutri", "Retorno online", "Retorno"],
    ["nutri", "Consulta de retorno", "Retorno"],
    ["barbeiro", "corte masculino", "Corte masculino"],
    ["barbeiro", "Corte + Barba", "Corte + barba"],
    ["barbeiro", "Corte e barba", "Corte + barba"],
    ["veterinaria", "Consulta em casa", "Consulta em casa"],
    ["pintor", "Pintura de parede", "Pintura de parede"],
  ] as const)("%s, “%s” → %s", (pack, text, want) => expect(name(pack, text)).toBe(want));
  it.each([
    ["nutri", ""],
    ["nutri", "Co"],
    ["nutri", "Palestra em empresa"],
    // dois serviços juntos não são um deles
    ["barbeiro", "Barba e massagem"],
    ["barbeiro", "Barba + massagem"],
    // pode ser qualquer uma das pinturas
    ["pintor", "Pintura"],
    ["nutri", "Plano de retorno às aulas"],
  ] as const)("%s, “%s” fica com a pessoa", (pack, text) => expect(name(pack, text)).toBeNull());
  it("todo serviço de todo pacote acha a si mesmo", () => {
    for (const p of Object.values(PACKS)) for (const s of p.services) expect(matchService(p, s.name.toUpperCase()), `${p.id}: ${s.name}`).toBe(s);
  });
});

describe("completeBasics: só o que a pessoa não mexeu", () => {
  const start = { section: "Serviços", duration: null, returns: null, description: "" };
  const consult = pro.pack.services[0];
  it("completa seção, tempo e retorno; a descrição fica para ela", () => {
    const r = completeBasics(consult, start, start, start);
    expect(r.now).toEqual({ section: "Consultas", duration: 60, returns: 30, description: "" });
    expect(r.auto).toEqual(r.now);
  });
  it("o que ela escolheu fica como está", () => {
    const mine = { ...start, duration: 45 };
    expect(completeBasics(consult, mine, start, start).now).toEqual({ section: "Consultas", duration: 45, returns: 30, description: "" });
  });
  it("mudou o nome: troca o que o app pôs, e tira o que não vale mais", () => {
    const first = completeBasics(consult, start, start, start);
    const back = completeBasics(pro.pack.services[1], first.now, first.auto, start);
    expect(back.now.duration).toBe(30);
    expect(completeBasics(null, { ...back.now, returns: 90 }, back.auto, start).now).toEqual({ ...start, returns: 90 });
  });
  it("descrição que veio da ficha acompanha o nome novo", () => {
    const chip = { section: "Consultas", duration: 60, returns: 30, description: consult.description! };
    expect(completeBasics(pro.pack.services[1], chip, chip, start).now.description).toBe(pro.pack.services[1].description);
    expect(completeBasics(null, chip, chip, start).now.description).toBe("");
  });
});

describe("a seção: a loja que já tem as suas não ganha outra", () => {
  it.each([
    [["Cabelos"], "Cabelos"],
    [["Barba", "CABELO "], "CABELO "],
    [["Cabelos", "Cabelo"], "Cabelo"],
    [["Barba", "Unhas"], "Barba"],
    [[], "Cabelo"],
  ])("%j → %s", (sections, want) => expect(sectionFor("Cabelo", sections, "Barba")).toBe(want));
  it("sem acento, com plural e com “&”", () => {
    for (const [pack, own] of [["Avaliações", "avaliacao"], ["Sessões", "SESSAO"], ["Cílios e sobrancelhas", "Cilio & sobrancelha"], ["Aulas", "Aula"], ["Instalação", "Instalações"], ["Corporal", "Corporais"], ["Infantil", "Infantis"]]) expect(sectionFor(pack, ["Outra", own], "Outra"), own).toBe(own);
    expect(sectionFor("Unhas", ["Unhas decoradas"], "Unhas decoradas")).toBe("Unhas decoradas");
  });
  it("o serviço achado entra na seção da loja, e na escolhida antes quando houver", () => {
    const start = { section: "Barba", duration: null, returns: null, description: "" };
    const s = matchService(PACKS.cabelo, "Escova")!;
    const at = (sections: string[], picked = false) => completeBasics(serviceHere(s, "Escova", { sections, last: start.section, picked }), start, start, start).now.section;
    expect(at(["Barba", "Cabelos"])).toBe("Cabelos");
    expect(at(["Barba"])).toBe("Barba");
    expect(at([])).toBe(s.section);
    expect(at(["Barba", "Cabelos"], true)).toBe("Barba");
  });
  it("aula gravada e consulta mensal não ganham tempo nem volta; a comum ganha", () => {
    const here = (name: string) => serviceHere(pro.pack.services[0], name, { sections: [], last: "", picked: false });
    expect(here("Consulta nutricional mensal")).toMatchObject({ durationMin: null, returnDays: undefined });
    expect(here("Consulta nutricional online")).toMatchObject({ durationMin: 60, returnDays: 30 });
  });
});

describe("Desfazer da ficha", () => {
  const was = { name: "", section: "Serviços", duration: null as number | null, returns: null as number | null, description: "", charge: { mode: "fixed", price: "" }, questions: [] as string[] };
  const put = { name: "Consulta nutricional", section: "Consultas", duration: 60, returns: 30, description: "Conversa.", charge: { mode: "fixed", price: "" }, questions: [] as string[] };
  it("sem mexer em nada, volta tudo", () => expect(undoStarter(was, put, put)).toEqual({ back: was, kept: false }));
  it("preço, descrição e nome mexidos ficam; o resto volta", () => {
    const now = { ...put, name: "Consulta infantil", description: "Para crianças.", charge: { mode: "fixed", price: "180,00" } };
    expect(undoStarter(was, put, now)).toEqual({ back: { ...was, name: "Consulta infantil", description: "Para crianças.", charge: { mode: "fixed", price: "180,00" } }, kept: true });
  });
  it("tempo e perguntas mexidos ficam, até o campo apagado", () => {
    expect(undoStarter(was, put, { ...put, duration: 45, questions: ["É a primeira vez?"], description: "" })).toEqual({ back: { ...was, duration: 45, questions: ["É a primeira vez?"] }, kept: true });
  });
});

describe("a ficha de um toque", () => {
  it("consulta vem inteira, com o preço em branco para ela pôr o dela", () => {
    const s = starter(pro.pack, pro.missing[0], "health");
    expect(s).toMatchObject({ name: "Consulta nutricional", section: "Consultas", duration: 60, returns: 30, description: "Conversa, medidas e plano alimentar.", questions: [] });
    expect(s.charge.mode).toBe("fixed");
    expect(s.charge.fixed.price).toBe("");
  });
  it("todo serviço de todo pacote vira um formulário que salva com o preço dela", () => {
    for (const p of Object.values(PACKS)) {
      const trade = chargeTrade({ categorySlug: "servicos", serviceKind: p.kind });
      for (const x of p.services) {
        const s = starter(p, x, trade);
        const where = `${p.id}: ${x.name}`;
        expect(s.charge.mode, where).toBe(x.packs ? "qty" : x.unit ? "measure" : x.priceType === "QUOTE" ? "quote" : x.priceType === "FROM" ? "from" : "fixed");
        // nenhum preço de exemplo entra no formulário
        expect(JSON.stringify(s.charge), where).not.toMatch(/"price":"[^"]/);
        expect(s.questions.length, where).toBeLessThanOrEqual(MAX_QUESTIONS);
        if (s.charge.mode === "quote") expect(s.questions.length, where).toBeGreaterThan(0);
        const priced = { ...s.charge, fixed: { ...s.charge.fixed, price: "50,00" }, measure: { ...s.charge.measure, price: "50,00" }, qty: { ...s.charge.qty, packs: s.charge.qty.packs.map((q) => ({ ...q, price: "50,00" })) } };
        const r = resolveCharge(chargeWire(priced, trade), []);
        expect(r.ok, where).toBe(true);
        if (r.ok && x.unit) expect(r.measure?.unit, where).toBe(x.unit);
      }
    }
  });
  it("as quantidades são as da profissão", () => {
    const personal = PACKS.personal.services.find((s) => s.packs)!;
    expect(fillCharge(personal, "other").qty.packs.map((p) => p.name)).toEqual(["8 treinos", "12 treinos", "20 treinos"]);
    expect(emptyCharge("other", "qty").qty.packs.map((p) => p.name)).toEqual(["4 aulas", "8 aulas"]);
  });
});

describe("opções e perguntas prontas da profissão", () => {
  it("eletricista não vê BTU nem suporte de TV; barbeiro não vê comprimento do cabelo", () => {
    expect(JSON.stringify(packOptions(PACKS.eletricista, "fixed"))).not.toMatch(/BTU/);
    expect(JSON.stringify(packQuestions(PACKS.eletricista))).not.toMatch(/suporte/);
    expect(JSON.stringify(packOptions(PACKS.barbeiro, "fixed"))).not.toMatch(/Comprimento/);
    expect(JSON.stringify(packOptions(PACKS["ar-condicionado"], "from"))).toMatch(/BTU/);
  });
  it("saúde: no consultório, online ou em casa, e nada que peça dado de saúde", () => {
    expect(packOptions(PACKS.nutri, "fixed")[0]).toMatchObject({ min: 1, max: 1, choices: ["No consultório", "Online", "Em casa"] });
    for (const p of Object.values(PACKS)) if (p.kind === "health") expect(JSON.stringify(packQuestions(p)), p.id).not.toMatch(/doen|remédio|sintoma|peso|diagn|alerg|gravid|dor\b/i);
  });
  it("em todos os pacotes cabem no limite, sem repetir e sem travessão", () => {
    for (const p of Object.values(PACKS)) {
      const [options, questions] = [packOptions(p, "fixed"), packQuestions(p)];
      expect(new Set(options.map((o) => o.label)).size, p.id).toBe(options.length);
      expect(new Set(questions.map((q) => q.label.toLowerCase())).size, p.id).toBe(questions.length);
      expect(questions.length, p.id).toBeGreaterThan(0);
      for (const o of options) expect(o.choices.length, p.id).toBeLessThanOrEqual(MAX_OPTION_CHOICES);
      expect(JSON.stringify([options, questions]), p.id).not.toMatch(/[—–]/);
    }
  });
  it("as perguntas do serviço vêm primeiro", () => {
    const job = PACKS.eletricista.services.find((s) => s.priceType === "QUOTE")!;
    expect(startAsks(PACKS.eletricista, job.name).map((q) => q.label)).toEqual(job.questions!.map((q) => q.label));
    expect(packQuestions(PACKS.eletricista, job).slice(0, 3).map((q) => q.label)).toEqual(job.questions!.map((q) => q.label));
  });
});
