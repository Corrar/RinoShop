/** O Assistente visto de perto, a tela: a caixa em cima, um preto só, a resposta que vale no toque, o Desfazer que fica e os exemplos do ramo. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }), unstable_rethrow: () => {}, unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/app/painel/assistente/actions", () => ({ addGuideItems: vi.fn(), turnOnGuideService: vi.fn() }));
vi.mock("@/app/painel/assistente/deed-actions", () => ({ doDeeds: vi.fn(), undoDeeds: vi.fn(), doReady: vi.fn() }));
vi.mock("@/app/painel/assistente/review-actions", () => ({ turnOffOnRequest: vi.fn(), undoOffOnRequest: vi.fn() }));

import { DeedCard, afterUndo, entriesOf, titleOf } from "@/components/painel/guide/deed-card";
import { StoreGuide } from "@/components/painel/guide/guide";
import { askExamples, storyExamples } from "@/components/painel/guide/guide-examples";
import { START, allAnswered, nextTalk, unsent, takePlan, type GuideState } from "@/components/painel/guide/guide-state";
import { commonTopics, topicsOf } from "@/components/painel/guide/guide-topics";
import { ItemRow } from "@/components/painel/guide/item-row";
import { PlanView } from "@/components/painel/guide/plan";
import { ReadyCard } from "@/components/painel/guide/ready-card";
import { SaveBar } from "@/components/painel/guide/save-bar";
import { TellView } from "@/components/painel/guide/tell";
import { readUndos, writeUndos } from "@/components/painel/guide/undo-kept";
import { applyDeed, checkDeed, lineOf, parseDeeds, undoOf } from "@/lib/store-guide/deeds/check";
import { readDeeds } from "@/lib/store-guide/deeds/read";
import { orderExamples } from "@/lib/store-guide/deeds/ready";
import type { Deed, DeedReply } from "@/lib/store-guide/deeds/types";
import { withChanges } from "@/lib/store-guide/known-item";
import { localReply } from "@/lib/store-guide/local";
import { STEP_INFO } from "@/lib/store-guide/steps";
import { craftScreen } from "@/lib/store-guide/trade";
import type { GuideItem, GuidePlan, GuideStore } from "@/lib/store-guide/types";
import type { StoreReview } from "@/lib/store-review/types";
import { PACKS } from "@/lib/trade-packs";
import { doces, nutri, place as shop } from "./deeds-kit";

const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("\u00a0", " ").replaceAll("&amp;", "&");
const none = () => {};
const nothing: DeedReply = { done: null, asks: [], problems: [] };
const review: StoreReview = { checked: 9, findings: [{ id: "sem-foto", weight: "hurts", title: "3 itens sem foto", why: "O cliente não vê como é.", label: "Colocar fotos", href: "/painel/produtos" }, { id: "frete", weight: "better", title: "Sem taxa de entrega", why: "x", label: "Abrir", href: "/painel/loja" }] };
const ready = { deeds: [{ kind: "return" as const, id: "consulta", from: null, to: 30 }], rows: [{ title: "Consulta", text: "volta em 30 dias" }] };
const screen = (more: object = {}) => renderToStaticMarkup(createElement(StoreGuide, { storeId: "s", trade: "health", place: { photoReading: true, vehicles: false, service: true }, publicHref: "/loja/x", ai: true, support: "https://exemplo.test", craft: craftScreen(PACKS.nutri), review, ready, orders: orderExamples(nutri), ...more }));
const black = (html: string) => [...html.matchAll(/<button[^>]*class="([^"]*)"[^>]*>(.*?)<\/button>/g)].filter((m) => /(?:^| )bg-ink(?: |$)/.test(m[1])).map((m) => text(m[2]).replace(/\|/g, "").trim());

describe("ordem da tela", () => {
  it("a caixa vem logo depois do título; o que já deixou pronto e os pontos da loja vêm depois, recolhidos", () => {
    const html = screen();
    const at = (what: string | RegExp) => html.search(what);
    expect(at("<textarea")).toBeGreaterThan(at("Como posso ajudar"));
    expect(at("<textarea")).toBeLessThan(at("Já deixei pronto"));
    expect(at("Já deixei pronto")).toBeLessThan(at("2 pontos para arrumar"));
    // recolhidos: o botão diz, e o conteúdo espera o toque
    expect(html.match(/aria-expanded="false"[^>]*data-fold/g)).toHaveLength(2);
    expect(html).toMatch(/<div[^>]*hidden=""[^>]*>[\s\S]*?Fazer tudo/);
    // o mais grave aparece mesmo recolhido
    expect(text(html)).toMatch(/2 pontos para arrumar na loja\|[^|]*\|3 itens sem foto/);
  });
  it("a resposta vem colada na caixa, que encolhe para ela caber na primeira tela", () => {
    const tell = (o: object = {}) => renderToStaticMarkup(createElement(TellView, { story: "", examples: storyExamples("sweets"), seen: false, waiting: false, problem: null, onStory: none, onSend: none, onSee: none, onCancel: none, onRetry: none, after: createElement("p", null, "depois"), ...o }));
    const html = tell({ cards: createElement("p", null, "resposta") });
    expect(html.indexOf("<textarea")).toBeLessThan(html.indexOf("resposta"));
    expect(html.indexOf("resposta")).toBeLessThan(html.indexOf("depois"));
    expect(tell()).toContain("min-h-[112px]");
    expect(html).not.toContain("min-h-[112px]");
    expect(text(html)).not.toContain("Bolo e fatia");
    // esperando, os cartões continuam montados
    expect(tell({ waiting: true, cards: createElement("p", null, "resposta") })).toMatch(/<div hidden="" class=""><p>resposta<\/p><\/div>[\s\S]*<div hidden="" class=""><p>depois/);
  });
  it("com pergunta ou resultado na tela, Fazer tudo não é o botão preto", () => {
    const card = (o: object) => renderToStaticMarkup(createElement(ReadyCard, { storeId: "s", ...ready, ...o }));
    expect(black(card({}))).toEqual(["Fazer tudo"]);
    expect(black(card({ quietly: true }))).toEqual([]);
    expect(text(card({ quietly: true }))).toContain("Fazer tudo");
  });
});

describe("cartão da ordem", () => {
  const card = (reply: DeedReply, more: object = {}) => renderToStaticMarkup(createElement(DeedCard, { reply, ...more }));
  const change: Deed = { kind: "price", id: "consulta", from: 18_000, to: 20_000 };
  const keep = { label: "Deixar como está", deeds: [] };
  it("pergunta de sim ou não: o que faz é o preto; escolher entre várias, ou confirmar um susto, não", () => {
    expect(black(card({ ...nothing, asks: [{ question: "Mudar?", options: [{ label: "Mudar o preço", deeds: [change] }, keep] }] }))).toEqual(["Mudar o preço"]);
    expect(black(card({ ...nothing, asks: [{ question: "Qual?", options: [{ label: "Consulta", deeds: [change] }, { label: "Retorno", deeds: [change] }, keep] }] }))).toEqual([]);
    expect(black(card({ ...nothing, asks: [{ question: "É isso?", options: [{ label: "Mudar", deeds: [{ ...change, sure: true }] }, keep], why: "A diferença é grande, por isso perguntei." }] }))).toEqual([]);
  });
  it("só informação não diz que precisa confirmar", () => {
    const list = entriesOf({ ...nothing, asks: [{ question: "Consulta está R$ 180,00.", options: [{ label: "Abrir Consulta", href: "/painel/produtos/c" }] }] });
    expect(titleOf(list)).toBe("Resposta");
  });
  const done = { lines: [lineOf(change, nutri)], undo: [undoOf(change, null)!] };
  const back = { lines: [lineOf(undoOf(change, null)!, applyDeed(nutri, change))], undo: [change] };
  it("desfeito: o título diz, e a linha mostra o valor que voltou, sem repetir", () => {
    const list = entriesOf({ ...nothing, done });
    const after = afterUndo(list, list[0].id, { ...nothing, done: back });
    expect(titleOf(after)).toBe("Desfeito");
    expect(after).toMatchObject([{ kind: "done", undone: true, closed: true, done: { lines: [{ after: "R$ 180,00".replace(" ", "\u00a0") }] } }]);
    expect(JSON.stringify(after)).not.toMatch(/Desfeito/);
  });
  it("não desfez: o título não diz Pronto e o preço antigo não fica na tela", () => {
    const list = entriesOf({ ...nothing, done });
    const after = afterUndo(list, list[0].id, { ...nothing, problems: ["Isso mudou depois. Deixei como está."] });
    expect(titleOf(after)).toBe("Não desfiz");
    expect(after).toMatchObject([{ kind: "said", text: "Isso mudou depois. Deixei como está." }]);
    const some = afterUndo(list, list[0].id, { ...nothing, done: back, problems: ["Isso mudou depois. Deixei como está."] });
    expect(titleOf(some)).toBe("Desfiz só uma parte");
    // "desfaz" escrito, sem conseguir
    expect(titleOf(entriesOf({ ...nothing, problems: ["Isso mudou depois. Deixei como está."] }, { undone: true }))).toBe("Não desfiz");
    // o resto do cartão continua valendo
    const two = [...entriesOf({ ...nothing, done }), { ...entriesOf({ ...nothing, done })[0], id: 9 }];
    expect(titleOf(afterUndo(two, 9, { ...nothing, done: back }))).toBe("Pronto");
  });
  it("texto da loja desfeito: sem seta solta para Vazio", () => {
    const wrote: Deed = { kind: "about", from: "", to: "Aqui você encontra Consulta." };
    expect(lineOf(undoOf(wrote, null)!, { ...nutri, about: wrote.to })).toMatchObject({ before: null, after: "Voltou a ficar vazio" });
    expect(lineOf(wrote, { ...nutri, about: "" })).toMatchObject({ before: null, after: "Aqui você encontra Consulta." });
  });
  it("desfazer de item novo diz que escondeu, e que não apagou", () => {
    const add: Deed = { kind: "add", name: "Brownie", price: 900, priceType: "FIXED", minutes: null, returnDays: null, months: null };
    const undo = undoOf(add, "b")!;
    expect(parseDeeds([undo])).toEqual([undo]);
    expect(lineOf(undo, applyDeed(shop([]), add, "b"))).toMatchObject({ title: "Brownie", before: null, after: "Escondi o item", note: "Não apaguei: o cliente não vê, e você pode mostrar de novo." });
  });
});

describe("resposta tocada", () => {
  const asks = [{ id: "m1", question: "De quantos meses é R$ 600,00?", options: ["3 meses por R$ 600,00", "6 meses por R$ 600,00"] }];
  const one: GuideItem = { id: "a", name: "Acompanhamento", description: "", section: "", why: "", fix: { mode: "fixed", price: 100 }, asks: [], minutes: null, leadDays: null, exists: false, existsId: null };
  const plan = (o: Partial<GuidePlan> = {}): GuidePlan => ({ heard: "Você faz acompanhamento.", lead: "items", advice: "Confira.", asks, items: [one], works: [], steps: [], asService: null, source: "rules", ...o });
  const state = (o: Partial<GuidePlan> = {}, more: Partial<GuideState> = {}): GuideState => ({ ...takePlan(START, { story: "acompanhamento", turns: [] }, plan(o)), ...more });
  const view = (s: GuideState) => renderToStaticMarkup(createElement(PlanView, { s, plan: s.plan!, trade: "health", place: { photoReading: true, vehicles: false, service: true }, errors: {}, round: 1, busy: false, onState: none, onAsk: none, onBack: none }));
  const two = [...asks, { id: "m2", question: "E o retorno?", options: ["Sim", "Não"] }];
  it("não há botão Refazer: o toque já vale", () => {
    const html = text(view(state()));
    expect(html).toContain("3 meses por R$ 600,00");
    expect(html).not.toMatch(/Refazer/);
    expect(html).toContain("Seguir sem responder");
  });
  it("vale na hora quando todas têm resposta; a escrita à mão espera o botão dela", () => {
    const s = state({ asks: two });
    expect(allAnswered(s, { m1: { text: "Sim", own: false } })).toBe(false);
    expect(allAnswered(s, { m1: { text: "Sim", own: false }, m2: { text: "Não", own: false } })).toBe(true);
    expect(text(view({ ...s, replies: { m1: { text: "x", own: false } } }))).toContain("Seguir com esta resposta");
    expect(text(view(state({}, { replies: { m1: { text: "seis meses", own: true } } })))).toContain("Usar a resposta");
  });
  it("com resposta marcada e ainda não usada, o botão do pé usa a resposta em vez de colocar", () => {
    const s = state({ asks: two }, { replies: { m1: { text: "3 meses", own: false } } });
    expect(unsent(s)).toBe(true);
    expect(unsent({ ...s, skipAsks: true })).toBe(false);
    expect(unsent(state({ asks: two }))).toBe(false);
    const bar = (o: object) => text(renderToStaticMarkup(createElement(SaveBar, { count: 1, waiting: false, saving: false, problem: null, onSave: none, onCancel: none, onRetry: none, onClose: none, ...o })));
    expect(bar({ unsent: true })).toContain("Usar a resposta e conferir");
    expect(bar({ unsent: true })).not.toContain("Colocar");
  });
  it("preço que o item não pode ficar sem não se chama opcional", () => {
    const store: GuideStore = { trade: "health", category: "Saúde", pack: "nutri", service: true, health: true, sellsVehicles: false, existing: [], existingIds: [], sections: [] };
    const got = localReply({ story: "faço acompanhamento por mês", turns: [] }, store) as GuidePlan;
    const packs = got.items[0].asks.filter((a) => a.key.startsWith("pack:"));
    if (packs.length === 1) expect(packs[0].required).toBe(true);
    else expect(packs.length).toBeGreaterThan(1);
  });
});

describe("item da sugestão que já está na loja", () => {
  const known = (p: typeof nutri, trade: GuideStore["trade"], story: string) => {
    const store: GuideStore = { trade, category: "x", pack: null, service: p.serves, health: false, sellsVehicles: false, existing: p.items.map((i) => i.name), existingIds: p.items.map((i) => i.id), sections: [] };
    return withChanges(localReply({ story, turns: [] }, store), p) as GuidePlan;
  };
  const care = { ...nutri, items: nutri.items.map((i) => (i.name === "Acompanhamento" ? { ...i, price: 18_000, months: [{ months: 1, price: 18_000 }, { months: 6, price: 90_000 }] } : i)) };
  it("por mês: os valores escritos viram um toque, e a duração que já tinha continua", () => {
    const [i] = known(care, "health", "faço acompanhamento 1 mês 250 e 3 meses 600").items;
    expect(i.exists).toBe(true);
    expect(i.change?.label).toBe("Mudar os preços");
    expect(i.change?.deeds).toEqual([{ kind: "months", id: "acompanhamento", from: care.items[5].months, to: [{ months: 1, price: 25_000 }, { months: 3, price: 60_000 }, { months: 6, price: 90_000 }] }]);
    expect(i.change?.text.replaceAll("\u00a0", " ")).toBe("Você escreveu 1 mês R$ 250,00 · 3 meses R$ 600,00.");
    expect(checkDeed(i.change!.deeds![0], care).ok).toBe(true);
  });
  it("preço comum: muda num toque; igual, só diz que já está", () => {
    const [cox, pud] = known(doces, "sweets", "vendo coxinha a 8 e pudim a 45").items;
    expect(cox.change).toMatchObject({ label: "Mudar o preço", deeds: [{ kind: "price", id: "coxinha", from: 700, to: 800, sure: true }] });
    // em promoção, o preço se muda na tela dele: o valor escrito fica à vista
    expect(pud.change?.deeds).toBeUndefined();
    expect(pud.change?.text).toContain("45,00");
    expect(known(doces, "sweets", "vendo coxinha a 7 e brownie a 9").items[0].change).toBeNull();
  });
  it("unidade e cento num item que já existe: os dois valores ficam à vista, com a porta certa", () => {
    const [b] = known(doces, "sweets", "vendo brigadeiro a 2,50 e o cento sai por 200").items;
    expect(b.change?.text.replaceAll("\u00a0", " ")).toBe("Você escreveu unidade R$ 2,50 · cento R$ 200,00.");
    expect(b.change?.label).toBe("Mudar os preços");
  });
  it("tudo o que ela contou já está na loja: o conselho não manda colocar de novo", () => {
    const all = known(care, "health", "faço acompanhamento 1 mês 250 e 3 meses 600");
    expect(all).toMatchObject({ heard: "Isso já está na sua loja.", advice: "Confira o preço e mude se precisar." });
    // com um item novo no meio, o conselho fala só dele
    const some = known(doces, "sweets", "vendo brigadeiro a 2,50 e o cento sai por 200, e trufa a 9");
    expect(some.heard).toBe("Montei um começo com o que você escreveu.");
    expect(some.advice).not.toContain("Brigadeiro");
  });
  const simple = { ...doces, items: doces.items.map((i) => (i.name === "Brigadeiro" ? { ...i, price: 300, lock: null, packs: [{ units: 1, price: 300 }] } : i)) };
  it("item de um preço só vira unidade e cento num toque, e o Desfazer volta ao preço de antes", () => {
    const [b] = known(simple, "sweets", "vendo brigadeiro a 2,50 e o cento sai por 200").items;
    const deed = b.change!.deeds![0];
    expect(deed).toEqual({ kind: "packs", id: "brigadeiro", from: [{ units: 1, price: 300 }], to: [{ units: 1, price: 250 }, { units: 100, price: 20_000 }] });
    expect(b.change?.now.replaceAll("\u00a0", " ")).toBe("Hoje: unidade R$ 3,00.");
    expect(checkDeed(deed, simple).ok).toBe(true);
    const after = applyDeed(simple, deed);
    expect(after.items.find((i) => i.id === "brigadeiro")).toMatchObject({ price: 250, lock: "options", packs: [{ units: 1, price: 250 }, { units: 100, price: 20_000 }] });
    expect(applyDeed(after, undoOf(deed, null)!).items).toEqual(simple.items);
  });
  it("recarregar a página não perde o Desfazer das quantidades, nem os outros da fila", () => {
    const kept = new Map<string, string>();
    const tab = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
    const list: Deed[][] = [[{ kind: "show", id: "pudim", from: false, to: true }], [{ kind: "packs", id: "brigadeiro", from: [{ units: 1, price: 250 }, { units: 100, price: 20_000 }], to: [{ units: 1, price: 300 }] }]];
    writeUndos("s1", list, tab);
    expect(readUndos("s1", tab)).toEqual(list);
  });
  it("só o cento escrito: o preço da unidade continua", () => {
    expect(known(simple, "sweets", "vendo o cento de brigadeiro por 200").items[0].change?.deeds).toMatchObject([{ kind: "packs", to: [{ units: 1, price: 300 }, { units: 100, price: 20_000 }] }]);
  });
  it("a conferência das quantidades: repetida, sem preço, cento mais barato que a unidade ou item que mudou não passam", () => {
    const from = [{ units: 1, price: 300 }];
    for (const to of [[], [{ units: 1, price: 0 }], [{ units: 1, price: 300 }, { units: 1, price: 400 }], [{ units: 1, price: 300 }, { units: 100, price: 200 }], [{ units: 0, price: 300 }]]) expect(checkDeed({ kind: "packs", id: "brigadeiro", from, to }, simple).ok, JSON.stringify(to)).toBe(false);
    expect(checkDeed({ kind: "packs", id: "brigadeiro", from: [{ units: 1, price: 299 }], to: [{ units: 1, price: 250 }, { units: 100, price: 20_000 }] }, simple).ok).toBe(false);
    // o que não se lê sem perder nada (sabor, medida, promoção) não tem `packs`
    expect(checkDeed({ kind: "packs", id: "pudim", from, to: [{ units: 1, price: 300 }, { units: 12, price: 3_000 }] }, simple).ok).toBe(false);
  });
  it("mercado: nenhum passo fala em cardápio; e a resposta não diz a mesma coisa duas vezes", () => {
    for (const s of Object.values(STEP_INFO)) expect(s.label).not.toMatch(/cardápio/i);
    const store: GuideStore = { trade: "health", category: "Saúde", pack: "nutri", service: true, health: true, sellsVehicles: false, existing: [], existingIds: [], sections: [] };
    const story = "faço acompanhamento de 3 meses, 200 por mês";
    const first = localReply({ story, turns: [] }, store) as GuidePlan;
    const s = { ...takePlan({ ...START, story }, { story, turns: [] }, first), replies: { [first.asks[0].id]: { text: first.asks[0].options[0], own: false } } };
    const next = localReply(nextTalk(s), store) as GuidePlan;
    expect(next).toMatchObject({ heard: "Completei com a sua resposta.", advice: "O resto ficou igual." });
  });
  it("na tela: a frase, o botão e nada de campo", () => {
    const row = (i: GuideItem) => renderToStaticMarkup(createElement(ItemRow, { item: i, edit: { on: false, name: i.name, answers: {} }, trade: "health", errors: {}, onEdit: none, onChange: none }));
    const html = row(known(care, "health", "faço acompanhamento 1 mês 250 e 3 meses 600").items[0]);
    expect(text(html)).toContain("Já está na sua loja. Você escreveu 1 mês R$ 250,00");
    expect(html).toMatch(/<button[^>]*aria-label="Mudar os preços de Acompanhamento"[^>]*min-h-11/);
    expect(html).not.toContain("<input");
    const link = row(known(doces, "sweets", "vendo brigadeiro a 2,50 e o cento sai por 200").items[0]);
    expect(link).toMatch(/<a[^>]*aria-label="Mudar os preços de Brigadeiro"[^>]*href="\/painel\/produtos\/brigadeiro"/);
  });
  it("pedido na conversa: pergunta com o antes e o depois de cada duração", () => {
    const r = readDeeds("adiciona acompanhamento 1 mês 250 e 3 meses 600", care)!;
    expect(r.asks[0]).toMatchObject({ question: "Acompanhamento já está na sua loja. Mudar os preços?", options: [{ label: "Mudar os preços", deeds: [{ kind: "months", to: [{ months: 1, price: 25_000 }, { months: 3, price: 60_000 }, { months: 6, price: 90_000 }] }] }, { label: "Deixar como está", deeds: [] }] });
    expect(r.asks[0].lines).toHaveLength(1);
  });
  it("a ordem dos meses confere, desfaz e não aceita valor velho nem duração inventada", () => {
    const d: Deed = { kind: "months", id: "acompanhamento", from: care.items[5].months!, to: [{ months: 1, price: 25_000 }] };
    expect(parseDeeds([d])).toEqual([d]);
    expect(checkDeed({ ...d, from: [{ months: 1, price: 1 }] }, care)).toMatchObject({ problem: "Isso mudou depois. Deixei como está." });
    expect(checkDeed({ ...d, to: [{ months: 2, price: 100 }] }, care).ok).toBe(false);
    expect(checkDeed({ ...d, to: [] }, care).ok).toBe(false);
    expect(checkDeed({ ...d, id: "consulta" }, care).ok).toBe(false);
    expect(undoOf(d, null)).toEqual({ ...d, from: d.to, to: d.from });
    expect(lineOf(d, care).after.replaceAll("\u00a0", " ")).toBe("1 mês R$ 250,00");
  });
});

describe("o Desfazer fica guardado na aba", () => {
  const box = () => {
    const kept = new Map<string, string>();
    return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), kept };
  };
  const undo: Deed[] = [{ kind: "price", id: "c", from: 200, to: 180, sure: true }];
  it("volta o mesmo depois de recarregar, só com a ordem e nunca com a conversa", () => {
    const tab = box();
    writeUndos("loja", [undo], tab);
    expect(readUndos("loja", tab)).toEqual([undo]);
    expect(readUndos("outra", tab)).toEqual([]);
    expect([...tab.kept.values()].join()).not.toMatch(/story|consulta/i);
    writeUndos("loja", [], tab);
    expect(tab.kept.size).toBe(0);
  });
  it("estragado, de outra versão ou sem permissão: começa vazio", () => {
    const tab = box();
    writeUndos("loja", [undo], tab);
    const [key] = tab.kept.keys();
    for (const bad of ["{", "3", '[[{"kind":"apaga"}]]', "null"]) {
      tab.kept.set(key, bad);
      expect(readUndos("loja", tab), bad).toEqual([]);
    }
    const shut = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); }, removeItem: () => { throw new Error("x"); } };
    expect(readUndos("loja", shut)).toEqual([]);
    expect(() => writeUndos("loja", [undo], shut)).not.toThrow();
  });
  it("guarda poucas, as mais novas", () => {
    const tab = box();
    writeUndos("loja", Array.from({ length: 30 }, (_, i): Deed[] => [{ kind: "price", id: "c", from: i, to: i + 1 }]), tab);
    const back = readUndos("loja", tab);
    expect(back.length).toBeLessThanOrEqual(10);
    expect(back.at(-1)).toMatchObject([{ from: 29 }]);
  });
});

describe("exemplos do ramo", () => {
  const said = (shop: string) => [...storyExamples("retail", { shop }), ...askExamples("retail", { shop })].map((e) => `${e.label} ${e.text}`).join(" ");
  it("mercado: acabou, por quilo e estoque; nada de presente, cor nem cardápio", () => {
    expect(said("mercados")).not.toMatch(/presente|personalizad|caneca|convite|tamanho e cor|cardápio/i);
    expect(said("mercados")).toMatch(/quilo/);
    expect(said("mercados")).toMatch(/acabou/i);
    const topics = commonTopics("retail", { service: false, vehicles: false, shop: "mercados" });
    expect(topics.map((t) => t.id)).toEqual(expect.arrayContaining(["esgotado", "estoque", "por-medida"]));
    expect(topics.map((t) => t.question).join(" ")).not.toMatch(/cardápio/i);
  });
  it("só quem vende comida lê cardápio", () => {
    for (const trade of ["retail", "fashion", "health"] as const) expect(topicsOf(trade, { service: trade === "health", vehicles: false }).map((t) => `${t.question} ${t.answer}`).filter((x) => /(?<!Ler lista ou )cardápio/i.test(x)), trade).toEqual([]);
    expect(topicsOf("food", { service: false, vehicles: false }).map((t) => t.question).join(" ")).toMatch(/cardápio inteiro/);
  });
  it.each(["farmacias", "casa-e-construcao", "eletronicos", "agro"])("%s tem os dela", (shop) => {
    expect(said(shop)).not.toMatch(/presente|personalizad|caneca|convite/i);
    expect(storyExamples("retail", { shop }).length).toBeGreaterThanOrEqual(3);
  });
  it("todo exemplo de história vira lista, sem ficar perdido", () => {
    for (const shop of ["mercados", "farmacias", "casa-e-construcao", "eletronicos", "agro", "presentes"])
      for (const e of storyExamples("retail", { shop })) {
        const r = localReply({ story: e.text, turns: [] }, { trade: "retail", category: "Loja", service: false, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [] });
        expect("items" in r && (r.items.length > 0 || r.lead === "on-request"), `${shop}: ${e.text}`).toBe(true);
      }
  });
  it("quem já usa a agenda não recebe a dica de abrir a agenda", () => {
    const steps = (agendaOn: boolean) => {
      const plan: GuidePlan = { heard: "x", lead: "items", advice: "x", asks: [], items: [], works: [], steps: [{ id: "agenda", why: "" }, { id: "hours", why: "" }], asService: null, source: "rules" };
      const s = takePlan(START, { story: "x", turns: [] }, plan);
      return text(renderToStaticMarkup(createElement(PlanView, { s, plan, trade: "health", place: { photoReading: true, vehicles: false, service: true, agendaOn }, errors: {}, round: 1, busy: false, onState: none, onAsk: none, onBack: none })));
    };
    expect(steps(false)).toContain("Abrir a agenda");
    expect(steps(true)).not.toContain("Abrir a agenda");
    expect(steps(true)).toContain("Arrumar os horários");
    expect(commonTopics("health", { service: true, vehicles: false, agendaOn: true }).map((t) => t.id)).not.toContain("agenda");
  });
});

