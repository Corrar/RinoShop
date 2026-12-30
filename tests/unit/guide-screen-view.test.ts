/** Assistente: o que aparece na tela em cada etapa (contar, esperar, sugestão, pronto). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }) }));
vi.mock("@/app/painel/assistente/actions", () => ({ addGuideItems: vi.fn(), turnOnGuideService: vi.fn() }));
vi.mock("@/app/painel/assistente/deed-actions", () => ({ doDeeds: vi.fn(), undoDeeds: vi.fn(), doReady: vi.fn() }));
vi.mock("@/app/painel/assistente/review-actions", () => ({ turnOffOnRequest: vi.fn(), undoOffOnRequest: vi.fn() }));

import { DoneView } from "@/components/painel/guide/done";
import { StoreGuide } from "@/components/painel/guide/guide";
import { storyExamples } from "@/components/painel/guide/guide-examples";
import { START, takePlan, type GuideState } from "@/components/painel/guide/guide-state";
import { PlanView } from "@/components/painel/guide/plan";
import { SaveBar } from "@/components/painel/guide/save-bar";
import { TellView } from "@/components/painel/guide/tell";
import { STEP_INFO } from "@/lib/store-guide/steps";
import type { GuideItem, GuidePlan } from "@/lib/store-guide/types";

const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("\u00a0", " ").replaceAll("&amp;", "&");
const none = () => {};
const place = { photoReading: true, vehicles: false, service: true };
const item = (o: Partial<GuideItem> = {}): GuideItem => ({
  id: "a", name: "Fatia de bolo", description: "", section: "Bolos", why: "Fatia tem preço certo.", fix: { mode: "fixed" },
  asks: [{ key: "price", label: "Qual é o preço de uma fatia?", kind: "money", required: true }], minutes: null, leadDays: null, exists: false, existsId: null, ...o,
});
const plan = (o: Partial<GuidePlan> = {}): GuidePlan => ({ heard: "Você faz bolos por encomenda e vende fatias na sexta.", lead: "items", advice: "Cadastre a fatia com preço fixo.", asks: [], items: [item()], works: [], steps: [], asService: null, source: "ai", ...o });
const state = (o: Partial<GuidePlan> = {}, more: Partial<GuideState> = {}): GuideState => ({ ...takePlan({ ...START, story: "faço bolo" }, { story: "faço bolo", turns: [] }, plan(o)), ...more });
const view = (s: GuideState, more: object = {}) => renderToStaticMarkup(createElement(PlanView, { s, plan: s.plan!, trade: "sweets", place, errors: {}, round: 1, busy: false, onState: none, onAsk: none, onBack: none, onRebuild: none, ...more }));
const bar = (o: object = {}) => renderToStaticMarkup(createElement(SaveBar, { count: 4, waiting: false, saving: false, problem: null, onSave: none, onCancel: none, onRetry: none, onClose: none, ...o }));

describe("contar", () => {
  const tell = (o: object = {}) => renderToStaticMarkup(createElement(TellView, { story: "", examples: storyExamples("sweets"), seen: false, waiting: false, problem: null, onStory: none, onSend: none, onSee: none, onCancel: none, onRetry: none, ...o }));
  it("título, campo, exemplos do ramo, microfone e um botão", () => {
    const html = tell();
    const t = text(html);
    for (const x of ["Como posso ajudar?", "Peça e eu faço na hora. Ou conte o que você vende e tire suas dúvidas.", "Bolo e fatia", "microfone do teclado", "Enviar"]) expect(t, x).toContain(x);
    expect(html).toMatch(/<textarea[^>]*maxLength="1200"/i);
    expect(html).not.toContain("—");
  });
  it("com texto próprio, os exemplos saem da frente; com o do exemplo, continuam", () => {
    expect(text(tell({ story: "conserto geladeira" }))).not.toContain("Bolo e fatia");
    expect(text(tell({ story: storyExamples("sweets")[0].text }))).toContain("Doces e salgados");
  });
  it("voltou sem mudar nada: vê a sugestão de antes, sem montar outra", () => {
    expect(text(tell({ story: "faço bolo de pote", seen: true }))).toContain("Ver a sugestão");
  });
  it("esperando: diz o que está fazendo, mostra o que a pessoa contou e deixa cancelar", () => {
    const html = tell({ story: "faço bolo de pote", waiting: true });
    expect(html).toMatch(/role="status"/);
    for (const x of ["Lendo o que você escreveu", "faço bolo de pote", "Cancelar"]) expect(text(html)).toContain(x);
    expect(text(html)).not.toMatch(/\d+ ?%/);
  });
  it("erro: a mensagem e tentar de novo, só quando adianta", () => {
    expect(text(tell({ story: "x", problem: { text: "Sem internet.", again: true } }))).toMatch(/Sem internet\.[\s\S]*Tentar de novo/);
    expect(text(tell({ story: "x", problem: { text: "Isso não dá.", again: false } }))).not.toContain("Tentar de novo");
  });
});

describe("sugestão", () => {
  it("o que entendi em destaque, o conselho e o item com jeito, motivo, o que o cliente vê e o campo que falta", () => {
    const html = view(state({ items: [item({ minutes: null, leadDays: 3 })] }));
    const t = text(html);
    expect(html).toMatch(/<h1[^>]*>Você faz bolos por encomenda/);
    for (const x of ["O que entendi", "Cadastre a fatia com preço fixo.", "Preço fixo", "Fatia tem preço certo.", "O cliente vê", "Falta o preço", "Qual é o preço de uma fatia?", "Bolos", "3 dias"]) expect(t, x).toContain(x);
    expect(html).toContain('id="guia-a-price"');
    expect(html).not.toContain("—");
  });
  it("sem IA: não diz que entendeu, e oferece montar de novo", () => {
    const t = text(view(state({ source: "rules", heard: "Montei um começo com o que você escreveu." })));
    expect(t).not.toMatch(/entendi/i);
    // o título já diz: a linha de cima não repete
    expect(t.match(/Montei um começo/g)).toHaveLength(1);
    expect(t).toContain("Montar de novo");
  });
  it("sem IA e sem entender: primeiro a pergunta; o caminho só aparece depois de responder ou seguir", () => {
    const o: Partial<GuidePlan> = { source: "rules", lead: "works", items: [], steps: [{ id: "works", why: "Quem vê, pede." }], asks: [{ id: "q", question: "O que combina mais com você?", options: ["Presto serviço"] }] };
    const asking = text(view(state(o)));
    expect(asking).toContain("O que combina mais com você?");
    expect(asking).not.toContain("Quem vê, pede.");
    expect(asking).not.toContain("Montar de novo");
    expect(text(view(state(o, { skipAsks: true })))).toContain("Quem vê, pede.");
  });
  it("perguntas: opções de tocar, outra resposta e seguir sem responder", () => {
    const asks = [{ id: "q", question: "Você entrega?", options: ["Sim", "Não"] }];
    const t = text(view(state({ asks })));
    for (const x of ["Você entrega?", "Sim", "Não", "Outra resposta", "Seguir sem responder"]) expect(t, x).toContain(x);
    expect(text(view(state({ asks }, { skipAsks: true })))).not.toContain("Seguir sem responder");
    expect(view(state({ asks }, { replies: { q: { text: "Sim", own: false } } }))).toMatch(/aria-pressed="true"[^>]*>Sim/);
  });
  it("item que já existe: dito, desmarcado e sem campos", () => {
    const html = view(state({ items: [item({ exists: true, existsId: "p9", name: "Torta" })] }));
    expect(html).toMatch(/<a[^>]*href="\/painel\/produtos\/p9"[^>]*>Editar/);
    expect(text(html)).toMatch(/Torta[\s\S]*Já está na sua loja/);
    expect(html).not.toContain('id="guia-a-price"');
    expect(html).not.toMatch(/role="checkbox"/);
  });
  it("desmarcado: some o que falta preencher", () => {
    const s = state();
    expect(view({ ...s, edits: { a: { ...s.edits.a, on: false } } })).not.toContain('id="guia-a-price"');
  });
  it("trabalhos primeiro: as ideias do que fotografar vêm antes dos itens", () => {
    const s = state({ lead: "works", works: [{ title: "Bolo de 3 andares", kind: "GALLERY", tip: "Fotografe perto da janela.", shots: ["O bolo inteiro", "De perto, com a mão que faz"], text: "Bolo de festa." }, { title: "Sala pintada", kind: "BEFORE_AFTER", tip: "O mesmo canto, antes e depois.", shots: [], text: "" }] });
    const html = view(s);
    const t = text(html);
    expect(t.indexOf("Bolo de 3 andares")).toBeLessThan(t.indexOf("O cliente vê"));
    expect(t).toContain("Fotografe perto da janela.");
    // as fotos para tirar, e um botão por trabalho, que abre o cadastro
    for (const x of ["Fotos para tirar", "O bolo inteiro", "De perto, com a mão que faz"]) expect(t, x).toContain(x);
    expect(t.match(/Mostrar este trabalho/g)).toHaveLength(2);
    expect(html).toContain(`href="${STEP_INFO.works.href}"`);
    const after = text(view(state({ works: s.plan!.works })));
    expect(after.indexOf("Bolo de 3 andares")).toBeGreaterThan(after.indexOf("O cliente vê"));
  });
  it("curso, veículos e sob consulta: o caminho principal vem primeiro, com botão para a tela", () => {
    for (const lead of ["course", "vehicles", "on-request"] as const) {
      const html = view(state({ lead, items: [], steps: [{ id: lead, why: "Combina com o seu caso." }, { id: "hours", why: "O cliente vê quando você abre." }] }));
      expect(html, lead).toContain(`href="${STEP_INFO[lead].href}"`);
      expect(html.indexOf(STEP_INFO[lead].href)).toBeLessThan(html.indexOf(STEP_INFO.hours.href));
      expect(text(html).split("Combina com o seu caso.")).toHaveLength(2);
    }
  });
  it("ligar serviço: desligado por padrão, com o ramo dito", () => {
    const html = view(state({ asService: "beauty" }), { place: { ...place, service: false } });
    expect(text(html)).toMatch(/Ligar atendimento de serviço[\s\S]*Beleza e Barbearia/);
    expect(html).toMatch(/role="switch"(?![^>]*checked)/);
    expect(text(view(state()))).not.toContain("Ligar atendimento");
  });
  it("loja que já atende como serviço não vê a chave de novo", () => {
    expect(text(view(state({ asService: "beauty" }), { place: { ...place, service: true } }))).not.toContain("Ligar atendimento");
  });
  it("curso em loja que não atende como serviço: primeiro liga, e só depois o cadastro", () => {
    const o: Partial<GuidePlan> = { lead: "course", asService: "other", items: [], steps: [{ id: "course", why: "Você cobra por mês." }] };
    const off = view(state(o), { place: { ...place, service: false } });
    expect(off).not.toContain(`href="${STEP_INFO.course.href}"`);
    expect(off).toMatch(/<button[^>]*>[^<]*(<[^>]+>)*Ligar atendimento de serviço/);
    expect(text(off)).toMatch(/loja toda[\s\S]*Outros serviços/);
    // ligou: o botão do cadastro aparece
    const on = view(state(o));
    expect(on).toContain(`href="${STEP_INFO.course.href}"`);
    expect(text(on)).not.toContain("Ligar atendimento");
  });
  it("agenda sem nenhum item: dá para ligar o serviço ali mesmo", () => {
    const html = view(state({ lead: "works", asService: "beauty", items: [], steps: [{ id: "works", why: "Quem vê, pede." }, { id: "agenda", why: "Hora marcada." }] }), { place: { ...place, service: false } });
    expect(text(html)).toContain("Ligar atendimento de serviço");
    expect(html).not.toContain(`href="${STEP_INFO.agenda.href}"`);
  });
  it("preço lido vem num campo, pronto para corrigir", () => {
    const html = view(state({ source: "rules", items: [item({ fix: { mode: "fixed", price: 1200 }, asks: [] })] }));
    expect(html).toMatch(/id="guia-a-price"[^>]*value="12,00"|value="12,00"[^>]*id="guia-a-price"/);
  });
  it("preço por tamanho: um campo para cada um, e uma linha para cada um no que o cliente vê", () => {
    const sizes = item({ name: "Marmita", fix: { mode: "fixed", flavors: { title: "Tamanho", items: [{ name: "Pequena", price: 1500 }, { name: "Grande", price: 2300 }], max: 1 } }, asks: [] });
    const html = view(state({ items: [sizes] }));
    expect(text(html)).toMatch(/O cliente vê\|a partir de R\$ 15,00\|Pequena\|R\$ 15,00\|Grande\|R\$ 23,00\|/);
    expect(text(html)).toContain("Quanto custa cada tamanho?");
    for (const [id, value] of [["guia-a-opt:pequena", "15,00"], ["guia-a-opt:grande", "23,00"]]) {
      expect(html).toContain(`for="${id}"`);
      expect(html).toMatch(new RegExp(`<input[^>]*(id="${id}"[^>]*value="${value}"|value="${value}"[^>]*id="${id}")`));
    }
  });
  it("erro no campo certo", () => {
    expect(text(view(state(), { errors: { a: { price: "Coloque o preço.", name: "Dê um nome para este item." } } }))).toMatch(/Dê um nome[\s\S]*Coloque o preço\./);
  });
});

describe("barra e pronto", () => {
  it("conta os itens e diz quando não há nenhum", () => {
    expect(bar()).toContain("data-save-bar");
    expect(text(bar())).toContain("Colocar 4 itens na loja");
    expect(text(bar({ count: 1 }))).toContain("Colocar 1 item na loja");
    expect(bar({ count: 0 })).toMatch(/disabled/);
  });
  it("refazendo: a espera fica na barra, com cancelar", () => {
    const html = bar({ waiting: true });
    expect(html).toMatch(/role="status"/);
    expect(text(html)).toContain("Cancelar");
    expect(text(html)).not.toContain("Colocar");
  });
  it("pronto: o que entrou, o que ficou de fora e o que fazer agora", () => {
    const done = (o: object, publicHref: string | null = "/loja/teste") => renderToStaticMarkup(createElement(DoneView, { saved: { added: 3, skipped: ["Torta"], ...o }, plan: plan({ steps: [{ id: "hours", why: "O cliente vê quando você abre." }] }), publicHref, place, onAgain: none }));
    const html = done({});
    const t = text(html);
    for (const x of ["3 itens na loja", "Torta", "Colocar as fotos", "Ver a minha loja", "Contar outra coisa"]) expect(t, x).toContain(x);
    expect(html).toContain('href="/painel/produtos?filtro=semfoto"');
    expect(html).toContain(`href="${STEP_INFO.hours.href}"`);
    expect(text(done({}, null))).not.toContain("Ver a minha loja");
    expect(text(done({ added: 0, skipped: ["Torta", "Pudim"] }))).toMatch(/já estava/i);
  });
  it("a tela inteira abre no começo, sem aparelho", () => {
    expect(text(renderToStaticMarkup(createElement(StoreGuide, { storeId: "s", trade: "food", place, publicHref: null, ai: true, support: "https://exemplo.test" })))).toContain("Como posso ajudar?");
  });
});
