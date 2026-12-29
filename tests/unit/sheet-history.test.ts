import { describe, expect, it } from "vitest";
import { isNavigationClick, linkOverSheet, popOutcome, pushSheetEntry, releaseSheetEntry, sheetEntryDepth, shouldCloseOnPop } from "@/lib/sheet-history";

/** histórico de mentira: pushState e back (síncrono aqui) com o estado de cada entrada */
function fakeHistory() {
  const entries: unknown[] = [{ __NA: true }];
  let i = 0;
  const h = {
    get state() {
      return entries[i];
    },
    pushState(data: unknown) {
      entries.splice(i + 1);
      entries.push(data);
      i++;
    },
    back() {
      if (i > 0) i--;
    },
    get length() {
      return entries.length;
    },
  };
  return h;
}

describe("janela da loja e o Voltar do Android", () => {
  it("abrir a janela cria uma entrada; Voltar fecha a janela e fica na loja", () => {
    const h = fakeHistory();
    const d = pushSheetEntry(h);
    expect(d).toBe(1);
    expect(h.length).toBe(2);
    h.back(); // Voltar do sistema
    expect(shouldCloseOnPop(d, h.state)).toBe(true);
    // a janela fechou pelo Voltar: não volta de novo (sairia da loja)
    releaseSheetEntry(h, d);
    expect(sheetEntryDepth(h.state)).toBe(0);
    expect(h.length).toBe(2);
  });

  it("fechar pelo X tira a entrada (o próximo Voltar sai da loja normalmente)", () => {
    const h = fakeHistory();
    const d = pushSheetEntry(h);
    releaseSheetEntry(h, d);
    expect(sheetEntryDepth(h.state)).toBe(0);
  });

  it("produto aberto por cima da sacola: Voltar fecha só o produto", () => {
    const h = fakeHistory();
    const cart = pushSheetEntry(h);
    const product = pushSheetEntry(h);
    expect([cart, product]).toEqual([1, 2]);
    h.back();
    expect(shouldCloseOnPop(product, h.state)).toBe(true);
    expect(shouldCloseOnPop(cart, h.state)).toBe(false);
    // fechar o produto pelo X também não fecha a sacola
    const again = pushSheetEntry(h);
    releaseSheetEntry(h, again);
    expect(shouldCloseOnPop(cart, h.state)).toBe(false);
  });

  it("a janela fechou porque a página mudou: não mexe no histórico", () => {
    const h = fakeHistory();
    const d = pushSheetEntry(h);
    h.pushState({ __NA: true }); // o Next foi para outra página
    releaseSheetEntry(h, d);
    expect(h.length).toBe(3);
    expect(sheetEntryDepth(h.state)).toBe(0);
  });

  it("guarda o estado do Next na entrada nova", () => {
    const h = fakeHistory();
    pushSheetEntry(h);
    expect(h.state).toMatchObject({ __NA: true });
  });
});

describe("link dentro da janela (ex.: Acompanhar pedido)", () => {
  function withReplace() {
    const h = fakeHistory() as ReturnType<typeof fakeHistory> & { replaceState(d: unknown, u: string): void; backs: number };
    const back = h.back.bind(h);
    h.backs = 0;
    h.back = () => {
      h.backs++;
      back();
    };
    h.replaceState = function (d: unknown) {
      // troca o estado da entrada atual sem mexer na posição
      Object.defineProperty(h, "state", { value: d, configurable: true });
    };
    return h;
  }

  it("fechar porque um link foi tocado não volta no histórico (não cancela a navegação)", () => {
    const h = withReplace();
    const d = pushSheetEntry(h);
    releaseSheetEntry(h, d, { navigating: true });
    expect(h.backs).toBe(0);
    expect(sheetEntryDepth(h.state)).toBe(0);
  });

  it("fechar pelo X continua voltando uma entrada", () => {
    const h = withReplace();
    const d = pushSheetEntry(h);
    releaseSheetEntry(h, d);
    expect(h.backs).toBe(1);
  });

  it("isNavigationClick: só link interno, clique simples, sem nova aba", () => {
    const origin = "https://vitraa.com.br";
    const a = (href: string, target = "") => ({ href, target, hasAttribute: (n: string) => n === "download" && false }) as unknown as HTMLAnchorElement;
    const ev = (o: Partial<MouseEvent> = {}) => ({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false, ...o }) as MouseEvent;
    expect(isNavigationClick(ev(), a(`${origin}/pedido/abc?t=1`), origin)).toBe(true);
    expect(isNavigationClick(ev(), a("https://wa.me/5518", "_blank"), origin)).toBe(false);
    expect(isNavigationClick(ev(), a("https://wa.me/5518"), origin)).toBe(false);
    expect(isNavigationClick(ev({ ctrlKey: true }), a(`${origin}/pedido/abc`), origin)).toBe(false);
    expect(isNavigationClick(ev({ button: 1 }), a(`${origin}/pedido/abc`), origin)).toBe(false);
    expect(isNavigationClick(ev(), a(`${origin}/loja/x#avaliacoes`), origin)).toBe(true);
  });
});

describe("janela ocupada (pedido sendo enviado) e o Voltar", () => {
  const free = { busy: false, samePage: true };
  const busy = { busy: true, samePage: true };

  it("livre: o Voltar fecha; ocupada: segura a janela aberta", () => {
    const h = fakeHistory();
    const d = pushSheetEntry(h);
    h.back();
    expect(popOutcome(d, h.state, free)).toBe("close");
    expect(popOutcome(d, h.state, busy)).toBe("hold");
  });

  it("de volta à própria entrada (depois de segurar): continua aberta", () => {
    const h = fakeHistory();
    const d = pushSheetEntry(h);
    expect(popOutcome(d, h.state, busy)).toBe("stay");
    expect(popOutcome(d, h.state, free)).toBe("stay");
  });

  it("o Voltar já saiu para outra página: não segura", () => {
    const h = fakeHistory();
    const d = pushSheetEntry(h);
    h.back();
    expect(popOutcome(d, h.state, { busy: true, samePage: false })).toBe("close");
  });

  it("janela em passos: o Voltar volta um passo e só fecha no primeiro; a de cima fechando não conta", () => {
    const h = fakeHistory();
    const d = pushSheetEntry(h);
    const top = pushSheetEntry(h);
    let at = 1;
    const step = () => at > 0 && (at--, true);
    h.back();
    expect(popOutcome(top, h.state, free)).toBe("close");
    expect(popOutcome(d, h.state, { ...free, step })).toBe("stay");
    expect(at).toBe(1);
    h.back();
    expect(popOutcome(d, h.state, { ...free, step })).toBe("hold");
    expect(popOutcome(d, h.state, { ...free, step })).toBe("close");
    // saiu para outra página: nada de voltar passo
    at = 1;
    expect(popOutcome(d, h.state, { busy: false, samePage: false, step })).toBe("close");
    expect(at).toBe(1);
  });

  it("janela de cima fechando não mexe na ocupada de baixo", () => {
    const h = fakeHistory();
    const below = pushSheetEntry(h);
    const top = pushSheetEntry(h);
    h.back();
    expect(popOutcome(top, h.state, free)).toBe("close");
    expect(popOutcome(below, h.state, busy)).toBe("stay");
  });
});

describe("menu do painel aberto (Mais, Criar) e o link tocado nele", () => {
  const here = { href: "https://vitraa.com.br/painel/pedidos?aba=historico" };

  it("outra página: vai para ela, e a folha fecha quando a página troca", () => {
    expect(linkOverSheet("https://vitraa.com.br/painel/cupons", here)).toEqual({ closes: false, go: "/painel/cupons" });
    expect(linkOverSheet("https://vitraa.com.br/painel/cupons?novo=1#lista", here)).toEqual({ closes: false, go: "/painel/cupons?novo=1#lista" });
  });

  it("a aba da própria página: só fecha a folha (antes não acontecia nada)", () => {
    expect(linkOverSheet(here.href, here)).toEqual({ closes: true, go: null });
  });

  it("a mesma página com outra parte depois do ?: fecha e vai", () => {
    expect(linkOverSheet("https://vitraa.com.br/painel/pedidos", here)).toEqual({ closes: true, go: "/painel/pedidos" });
  });

  it("a página nova entra no lugar da folha: o Voltar cai na anterior, sem parada repetida", () => {
    const entries: unknown[] = [{ __NA: true, page: "/painel" }];
    let i = 0;
    const h = {
      get state() {
        return entries[i];
      },
      pushState: (d: unknown) => void entries.splice(++i, entries.length, d),
      replaceState: (d: unknown) => void (entries[i] = d),
      back: () => void i--,
    };
    const d = pushSheetEntry(h);
    h.replaceState({ __NA: true, page: "/painel/cupons" }); // router.replace do Next
    releaseSheetEntry(h, d, { navigating: true });
    expect(entries).toHaveLength(2);
    expect(h.state).toMatchObject({ page: "/painel/cupons" });
    h.back();
    expect(h.state).toEqual({ __NA: true, page: "/painel" });
  });
});
