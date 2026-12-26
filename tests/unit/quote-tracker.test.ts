/** Tela do cliente no orçamento: o que cada situação mostra, a consulta ao vivo e a lista em /pedidos. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuoteSnapshot } from "@/lib/quote";

vi.mock("@/app/(site)/orcamento/[id]/actions", () => ({ amIWatchingQuote: null, cancelMyQuote: null, decideMyQuote: null, unwatchMyQuote: null, watchMyQuote: null }));
const local = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("@/components/site/cart/local-store", async (original) => ({ ...(await original<object>()), useLocalStore: () => local.list }));

const { QuoteTracker } = await import("@/components/site/quote/quote-tracker");
const { LIVE_EVERY_MS, newest, readQuote, startLive } = await import("@/components/site/quote/quote-live");
const { DeviceQuotes, QuoteSection, UnlessDeviceQuotes, deviceQuotes } = await import("@/components/site/quote/quote-list");
const { myQuotesStore, rememberQuote } = await import("@/components/site/quote/my-quotes");
const { holdBack } = await import("@/lib/sheet-history");
const { sheetEntryDepth } = await import("@/lib/sheet-history");

const nbsp = (s: string) => s.replace(/\u00a0/g, " ");
const snap = (p: Partial<QuoteSnapshot> = {}): QuoteSnapshot => ({
  status: "NEW", priceMin: null, priceMax: null, term: "", answer: "", reason: "", answeredAt: null, decidedAt: null, updatedAt: "2026-12-25T10:00:00.000Z", ...p,
});
const answer = { priceMin: 15000, priceMax: 20000, term: "2 dias", answer: "Levo a tinta.\nVocê escolhe a cor.", answeredAt: "2026-12-25T11:00:00.000Z" };
const shop = { name: "Pinturas Zé", logoUrl: null, brandColor: "#123456", href: "/loja/pinturas" as string | null, whatsapp: "18990000000" as string | null, phone: null as string | null, gone: false };
const screen = (s: Partial<QuoteSnapshot> = {}, store: Partial<typeof shop> = {}, token: string | null = "seg/redo", hasAccount = false) =>
  nbsp(
    renderToStaticMarkup(
      createElement(QuoteTracker, {
        token, pushKey: null, origin: "https://vitraa.teste", initial: snap(s),
        quote: { id: "q1", text: "Pintar a sala\ne o corredor", wishDate: "até sexta", customerName: "Ana Lima", createdAt: "2026-12-25T10:00:00.000Z", photos: [{ id: "f1" }], hasAccount, store: { ...shop, ...store } },
      }),
    ),
  );
/** mensagem pronta do primeiro link de WhatsApp */
const waText = (html: string) => nbsp(new URL(/href="(https:\/\/wa\.me[^"]+)"/.exec(html)?.[1]?.replace(/&amp;/g, "&") ?? "http://x").searchParams.get("text") ?? "");

describe("tela por situação", () => {
  it("esperando a loja: pedido com as linhas, fotos com o segredo, desistir e WhatsApp com o resumo", () => {
    const html = screen();
    expect(html).toContain("Esperando a loja");
    expect(html).toContain("Pintar a sala\ne o corredor");
    expect(html).toContain("whitespace-pre-line");
    expect(html).toContain("até sexta");
    expect(html).toContain('src="/api/orcamento/q1/foto/f1?t=seg%2Fredo"');
    expect(html).toContain("Desistir do pedido");
    expect(html).not.toContain("Aceitar");
    expect(waText(html)).toContain("Pedido de orçamento");
    expect(waText(html)).toContain("https://vitraa.teste/equipe/responder/q1");
    // com o link do cliente, a loja aceitaria no lugar da pessoa
    expect(waText(html)).not.toContain("seg");
  });

  it("respondido: preço, prazo, recado, pagamento e os dois botões; nada de desistir", () => {
    const html = screen({ status: "ANSWERED", ...answer });
    for (const t of ["R$ 150,00 a R$ 200,00", "2 dias", "Levo a tinta.\nVocê escolhe a cor.", "O pagamento é combinado direto com a loja", "Aceitar orçamento", "Recusar"]) expect(html).toContain(t);
    expect(html).not.toContain("Desistir");
    // recusar pede confirmação: a pergunta só aparece depois do toque
    expect(html).not.toContain("Sim, recusar");
    expect(html).not.toContain("A loja mudou a resposta");
  });

  it("aceito: combinar no WhatsApp com o valor; sem WhatsApp, telefone; sem os dois, a loja chama", () => {
    const html = screen({ status: "ACCEPTED", ...answer });
    expect(html).toContain("Combine com a loja");
    // antes do preço: no celular pequeno o botão ficaria escondido embaixo
    expect(html.indexOf("Combinar no WhatsApp")).toBeLessThan(html.indexOf("Preço"));
    expect(waText(html)).toContain("Aceitei o orçamento");
    expect(waText(html)).toContain("Valor: R$ 150,00 a R$ 200,00");
    const phone = screen({ status: "ACCEPTED", ...answer }, { whatsapp: null, phone: "(18) 3333-4444" });
    expect(phone).toContain('href="tel:1833334444"');
    expect(phone).not.toContain("wa.me");
    expect(screen({ status: "ACCEPTED", ...answer }, { whatsapp: null })).toContain("chama você");
  });

  it("a loja recusou: motivo e outra loja; o cliente recusou ou desistiu: volta para a loja", () => {
    const refused = screen({ status: "REFUSED", reason: "Agenda cheia" });
    expect(refused).toContain("Agenda cheia");
    expect(refused).toContain('href="/buscar"');
    for (const status of ["DECLINED", "CANCELLED"] as const) {
      const html = screen({ status, ...(status === "DECLINED" ? answer : {}) });
      expect(html).toContain("Ver a loja");
      expect(html).not.toContain("Aceitar orçamento");
      expect(html).not.toContain("wa.me");
    }
  });

  it("loja que saiu: sem link para ela, sem WhatsApp e sem aceitar", () => {
    for (const status of ["NEW", "ANSWERED", "ACCEPTED", "DECLINED"] as const) {
      const html = screen({ status, ...answer }, { gone: true, href: null });
      expect(html, status).not.toMatch(/\/loja\/|wa\.me|Aceitar orçamento/);
    }
  });
});

describe("onde o orçamento fica", () => {
  it("quem pediu com conta acha na conta, mesmo abrindo pelo link; sem conta, neste aparelho", () => {
    for (const token of ["seg/redo", null]) {
      const html = screen({}, {}, token, true);
      expect(html).toContain("na sua conta");
      expect(html).not.toContain("no aparelho");
    }
    const html = screen();
    expect(html).toContain("no aparelho em que você pediu");
    expect(html).not.toContain("na sua conta");
  });
});

describe("foto ampliada e o Voltar", () => {
  /** janela de mentira: o Voltar tira a entrada do topo e avisa, como no navegador */
  const browser = (state: object = {}) => {
    const entries: unknown[] = [{ page: "anterior" }, state];
    const win = Object.assign(new EventTarget(), {
      history: {
        get state() {
          return entries.at(-1);
        },
        pushState: (s: unknown) => void entries.push(s),
        back: () => {
          entries.pop();
          win.dispatchEvent(new Event("popstate"));
        },
      },
    });
    return { win: win as unknown as Window, entries };
  };

  it("fecha a foto e fica na página; o Voltar seguinte sai dela", () => {
    const { win, entries } = browser();
    const entry = { current: 0 };
    const onBack = vi.fn();
    const stop = holdBack(entry, onBack, win);
    expect(entries).toHaveLength(3);
    win.history.back();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(entries).toHaveLength(2);
    // a entrada já saiu: fechar a tela não pode voltar mais uma
    expect(entry.current).toBe(0);
    stop();
    win.history.back();
    expect(onBack).toHaveBeenCalledTimes(1);
  });
  it("dentro de uma folha aberta: sai só a entrada da foto", () => {
    const { win } = browser({ vitraaSheet: 1 });
    const onBack = vi.fn();
    holdBack({ current: 0 }, onBack, win);
    expect(sheetEntryDepth(win.history.state)).toBe(2);
    win.history.back();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(sheetEntryDepth(win.history.state)).toBe(1);
  });
  it("efeito repetido (modo estrito) não cria outra entrada; uma folha por cima não fecha a foto", () => {
    const { win, entries } = browser();
    const entry = { current: 0 };
    const onBack = vi.fn();
    holdBack(entry, onBack, win)();
    holdBack(entry, onBack, win);
    expect(entries).toHaveLength(3);
    win.history.pushState({ vitraaSheet: 2 }, "");
    win.history.back();
    expect(onBack).not.toHaveBeenCalled();
  });
});

describe("consulta ao vivo", () => {
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" as DocumentVisibilityState });
  const show = (v: DocumentVisibilityState) => {
    page.visibilityState = v;
    page.dispatchEvent(new Event("visibilitychange"));
  };
  beforeEach(() => {
    vi.useFakeTimers();
    page.visibilityState = "visible";
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("consulta a cada 20 s só com a aba visível, na hora ao voltar, e para", async () => {
    const check = vi.fn(async () => undefined);
    const stop = startLive(check, page as unknown as Document);
    expect(LIVE_EVERY_MS).toBe(20_000);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(check).toHaveBeenCalledTimes(2);
    show("hidden");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(check).toHaveBeenCalledTimes(2);
    show("visible");
    expect(check).toHaveBeenCalledTimes(3);
    // voltar à aba não deixa dois ciclos rodando
    await vi.advanceTimersByTimeAsync(20_000);
    expect(check).toHaveBeenCalledTimes(4);
    stop();
    show("visible");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(check).toHaveBeenCalledTimes(4);
  });

  it("uma consulta atrasada não desfaz a versão mais nova", () => {
    const old = snap();
    const now = snap({ status: "ANSWERED", updatedAt: "2026-12-25T10:00:00.001Z" });
    expect(newest(now, old)).toBe(now);
    expect(newest(old, now)).toBe(now);
    expect(newest(now, { ...now })).toBe(now);
  });

  it("só o 404 da nossa rota conta como apagado", async () => {
    const reply = (status: number, body: string) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
    reply(404, '{"error":"not_found"}');
    expect(await readQuote("q1", "a+b")).toBe("gone");
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/api/orcamento/q1?t=a%2Bb");
    reply(404, "<html>login do wi-fi</html>");
    expect(await readQuote("q1", null)).toBeNull();
    reply(500, "{}");
    expect(await readQuote("q1", null)).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("sem rede"))));
    expect(await readQuote("q1", null)).toBeNull();
  });
});

describe("lista", () => {
  const q = (id: string, account?: string) => ({ id, token: `t-${id}`, storeName: "Loja", text: "Pintar", createdAt: 1, ...(account ? { account } : {}) });

  it("do aparelho: só o que foi pedido sem conta e que a conta já não mostra", () => {
    expect(deviceQuotes([q("a"), q("b", "outra-conta"), q("c")], ["c"]).map((x) => x.id)).toEqual(["a"]);
  });

  describe("guardado depois do envio", () => {
    const sent = { id: "s1", token: "t", storeName: "Loja", text: "Pintar a sala", accountId: "conta", brandColor: "#123456" };
    beforeEach(() => {
      const saved = new Map<string, string>();
      vi.stubGlobal("window", { localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) } });
    });
    afterEach(() => void vi.unstubAllGlobals());

    it("vale o que o servidor gravou, não a conta da página: sem ligar à conta, aparece na lista do aparelho", () => {
      rememberQuote({ ...sent, linked: false });
      expect(deviceQuotes(myQuotesStore.get(), []).map((x) => x.id)).toEqual(["s1"]);
      rememberQuote({ ...sent, linked: true });
      expect(deviceQuotes(myQuotesStore.get(), [])).toEqual([]);
      // entrou na conta em outra aba: a página ainda não sabe qual é
      rememberQuote({ ...sent, id: "s2", linked: true, accountId: null });
      expect(deviceQuotes(myQuotesStore.get(), [])).toEqual([]);
    });
    it("guarda a cor da loja; registro antigo ou com cor estragada continua valendo", () => {
      rememberQuote({ ...sent, linked: false });
      expect(myQuotesStore.get()[0].brandColor).toBe("#123456");
      window.localStorage.setItem("vitraa:quotes", JSON.stringify([q("velho"), { ...q("ruim"), brandColor: 7 }]));
      expect(myQuotesStore.get().map((x) => [x.id, x.brandColor])).toEqual([["velho", undefined], ["ruim", undefined]]);
    });
  });

  it("logo sem foto: a cor da loja; em registro antigo, uma cor neutra (não a do Vitraa)", () => {
    local.list = [{ ...q("a"), brandColor: "#123456" }];
    const html = () => renderToStaticMarkup(createElement(DeviceQuotes, { title: "Orçamentos" }));
    expect(html()).toContain("background:#123456");
    local.list = [q("a")];
    expect(html()).toMatch(/background:#/);
    expect(html()).not.toContain("#EE5641");
  });

  it("o aviso de lista vazia some para quem só tem orçamento", () => {
    const empty = () => renderToStaticMarkup(createElement(UnlessDeviceQuotes, null, "Nenhum pedido por aqui"));
    local.list = [];
    expect(empty()).toBe("Nenhum pedido por aqui");
    local.list = [q("b", "outra-conta")];
    expect(empty()).toBe("Nenhum pedido por aqui");
    local.list = [q("a")];
    expect(empty()).toBe("");
  });

  it("o respondido vem primeiro, com o preço e o botão; encerrados demais ficam recolhidos", () => {
    const row = (id: string, status?: "NEW" | "ANSWERED" | "DECLINED") => ({ id, href: `/orcamento/${id}`, storeName: `Loja ${id}`, text: "Pintar", createdAt: 1, status, priceMin: 9000, priceMax: null });
    const html = nbsp(renderToStaticMarkup(createElement(QuoteSection, { title: "Orçamentos", rows: [row("d1", "DECLINED"), row("n1", "NEW"), row("d2", "DECLINED"), row("r1", "ANSWERED"), row("d3", "DECLINED"), row("d4", "DECLINED")] })));
    const at = (id: string) => html.indexOf(`/orcamento/${id}"`);
    expect(at("r1")).toBeLessThan(at("n1"));
    expect(at("n1")).toBeLessThan(at("d1"));
    expect(html).toContain("Ver e escolher");
    expect(html.slice(0, at("n1"))).toContain("R$ 90,00");
    expect(html.indexOf("<details")).toBeLessThan(at("d4"));
    expect(html.indexOf("<details")).toBeGreaterThan(at("d3"));
    expect(html).toContain("Ver mais 1 orçamento");
  });
});

describe("dia do pedido de orçamento no relógio da loja", () => {
  // 23h30 de 24/12 em Três Lagoas, 0h30 de 25/12 em Brasília
  const at = "2026-12-25T03:30:00.000Z";
  it("na tela e na lista", () => {
    const html = (tz?: "America/Campo_Grande") =>
      renderToStaticMarkup(
        createElement(QuoteTracker, {
          token: null, pushKey: null, origin: "", initial: snap(),
          quote: { id: "q1", text: "x", wishDate: "", customerName: "Ana", createdAt: at, photos: [], hasAccount: true, store: { ...shop, tz } },
        }),
      );
    expect(html("America/Campo_Grande")).toContain("Enviado em 24 de dezembro");
    expect(html()).toContain("Enviado em 25 de dezembro");
    const row = (tz?: "America/Campo_Grande") =>
      renderToStaticMarkup(createElement(QuoteSection, { title: "Orçamentos", rows: [{ id: "q", href: "/", storeName: "L", text: "x", createdAt: new Date(at), status: "NEW", tz }] }));
    expect(row("America/Campo_Grande")).toContain("24 de dez");
    expect(row()).toContain("25 de dez");
  });
});
