import { describe, expect, it } from "vitest";
import { pushSheetEntry, releaseSheetEntry, sheetEntryDepth, shouldCloseOnPop } from "@/lib/sheet-history";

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
