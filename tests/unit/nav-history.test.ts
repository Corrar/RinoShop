import { afterEach, describe, expect, it, vi } from "vitest";
import { blankEntry, leadsTo, pageAddress, stepsBackInApp, stepsToLeave } from "@/lib/nav-history";

const at = (path: string) => new URL(path, "https://vitraa.teste");

describe("pageAddress", () => {
  it("a mesma busca escrita de dois jeitos é o mesmo endereço, e o # não conta", () => {
    // a caixa de busca escreve %20; as abas da página escrevem +
    expect(pageAddress(at("/buscar?q=lanche%20da%20casa"))).toBe(pageAddress(at("/buscar?q=lanche+da+casa")));
    expect(pageAddress(at("/loja/ana#avaliacoes"))).toBe("/loja/ana");
    expect(pageAddress(at("/buscar?q=pizza"))).not.toBe(pageAddress(at("/buscar?q=lanche")));
  });
});

describe("leadsTo", () => {
  const goes = (href: string, ...paths: string[]) => leadsTo(paths.map((p) => at(p).href), paths.length - 1, href);
  it("a volta com nome só usa o histórico quando a página anterior é a do nome", () => {
    expect(goes("/perfil", "/", "/perfil", "/perfil?aba=dados")).toBe(true);
    expect(goes("/perfil", "/perfil", "/perfil?aba=seguranca", "/perfil?aba=seguranca#excluir")).toBe(true);
    expect(goes("/perfil", "/perfil", "/excluir-conta", "/perfil?aba=seguranca")).toBe(false);
    expect(goes("/perfil", "/perfil?aba=app", "/perfil?aba=dados")).toBe(false);
    expect(goes("/perfil", "/perfil?aba=dados")).toBe(false);
  });
});

describe("stepsToLeave", () => {
  const steps = (...paths: string[]) => stepsToLeave(paths.map((p) => at(p).href), paths.length - 1);

  it("pula as entradas da própria página: âncora e janela que ficou no histórico", () => {
    expect(steps("/", "/loja/ana")).toBe(1);
    expect(steps("/", "/loja/ana", "/loja/ana#avaliacoes")).toBe(2);
    expect(steps("/", "/loja/ana", "/loja/ana", "/loja/ana")).toBe(3);
  });

  it("outro filtro da mesma tela é outra página: a seta volta para ele", () => {
    expect(steps("/", "/categoria/lanches", "/categoria/lanches?ordem=nota")).toBe(1);
  });

  it("sem página anterior: 0 (a seta leva para o início)", () => {
    expect(steps("/loja/ana")).toBe(0);
    expect(steps("/loja/ana", "/loja/ana#avaliacoes")).toBe(0);
  });

  it("entrada sem endereço (o navegador esconde): vale como outra página", () => {
    expect(stepsToLeave([null, at("/loja/ana").href], 1)).toBe(1);
  });
});

describe("stepsBackInApp", () => {
  afterEach(() => vi.unstubAllGlobals());
  const open = (win: object, referrer = "") => {
    vi.stubGlobal("window", { location: { origin: "https://vitraa.teste" }, history: { length: 2 }, sessionStorage: { getItem: () => null }, ...win });
    vi.stubGlobal("document", { referrer });
    return stepsBackInApp();
  };

  it("usa a lista de entradas do navegador quando ele tem", () => {
    const entries = ["/", "/loja/ana", "/loja/ana#avaliacoes"].map((p) => ({ url: at(p).href }));
    expect(open({ navigation: { canGoBack: true, currentEntry: { index: 2 }, entries: () => entries } })).toBe(2);
    // abriu o link direto e tocou na nota: voltar uma só ficaria na mesma página
    expect(open({ navigation: { canGoBack: true, currentEntry: { index: 1 }, entries: () => entries.slice(1) } })).toBe(0);
  });

  it("navegador antigo: conta as páginas abertas no app, ou de onde a pessoa veio", () => {
    expect(open({ sessionStorage: { getItem: () => "1" } })).toBe(1);
    expect(open({}, "https://vitraa.teste/cupons")).toBe(1);
    expect(open({}, "https://www.google.com/")).toBe(0);
  });

  it("navegador antigo numa tela por etapas ou com janela: a entrada dela é da mesma página, e conta junto", () => {
    const inside = { sessionStorage: { getItem: () => "1" } };
    expect(open({ ...inside, history: { length: 4, state: { vitraaSheet: 1 } } })).toBe(2);
    expect(open({ history: { length: 4, state: { vitraaSheet: 1 } } })).toBe(0);
  });
});

describe("blankEntry: link # comum cria uma entrada que o Next não conhece", () => {
  it("na página da tela: ganha o estado dele, para o Voltar até ela mostrar a página certa", () => {
    expect(blankEntry(null, at("/loja/ana#avaliacoes"), "/loja/ana")).toBe("adopt");
  });
  it("voltou para uma sem estado, de outra página: o Next não troca a tela, então recarrega", () => {
    expect(blankEntry(null, at("/loja/ana#avaliacoes"), "/categoria/lanches")).toBe("reload");
  });
  it("entrada do Next (link, voltar comum): nada a fazer", () => {
    expect(blankEntry({ __NA: true }, at("/loja/ana#avaliacoes"), "/loja/ana")).toBeNull();
    expect(blankEntry({ __NA: true }, at("/loja/ana"), "/categoria/lanches")).toBeNull();
  });
});
