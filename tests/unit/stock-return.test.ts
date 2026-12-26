import { describe, expect, it } from "vitest";
import { availableAfterStock, availableNow, type StockChoice } from "@/lib/stock-return";

const soldOut = { available: false, stock: 0 };
const typed = (v: string, lead: number | null = null): StockChoice => ({ typed: v, lead });
/** o que o formulário mostra em "À venda" depois de cada mudança, na ordem */
const after = (saved: { available: boolean; stock: number | null }, steps: StockChoice[], start = saved.available) => {
  let prev = typed(saved.stock == null ? "" : String(saved.stock));
  let now = start;
  for (const s of steps) {
    now = availableAfterStock(saved, prev, s, now);
    prev = s;
  }
  return now;
};

describe("availableAfterStock: produto que saiu de venda porque o estoque zerou", () => {
  it("estoque novo liga À venda", () => {
    expect(after(soldOut, [typed("20")])).toBe(true);
    // digitando número por número, como no celular
    expect(after(soldOut, [typed(""), typed("2"), typed("20")])).toBe(true);
  });

  it("sem controle de estoque ou sob encomenda também volta à venda", () => {
    expect(after(soldOut, [typed("")])).toBe(true);
    expect(after(soldOut, [typed("0", 3)])).toBe(true);
  });

  it("voltou para zero: continua esgotado", () => {
    expect(after(soldOut, [typed("0")])).toBe(false);
    expect(after(soldOut, [typed("5"), typed("0")])).toBe(false);
    expect(after(soldOut, [typed("0", 3), typed("0")])).toBe(false);
  });

  it("a loja desligou À venda na mão: digitar mais números não liga de novo", () => {
    const off = false;
    expect(availableAfterStock(soldOut, typed("2"), typed("20"), off)).toBe(false);
    expect(availableAfterStock(soldOut, typed("20"), typed("20", 3), off)).toBe(false);
  });

  it("produto que a loja tirou de venda com estoque não volta sozinho", () => {
    expect(after({ available: false, stock: 5 }, [typed("10")])).toBe(false);
    expect(after({ available: false, stock: null }, [typed("10"), typed("", 3)])).toBe(false);
  });

  it("produto à venda segue como está", () => {
    expect(after({ available: true, stock: 3 }, [typed("0"), typed("8")])).toBe(true);
    expect(after({ available: true, stock: null }, [typed("8")])).toBe(true);
  });
});

describe("availableNow: a loja salvou sem mexer no estoque", () => {
  it("estoque zerado continua esgotado (só mudou o preço)", () => {
    expect(availableNow({ chosen: false, opened: false }, soldOut)).toBe(false);
    expect(availableNow({ chosen: true, opened: true }, soldOut)).toBe(false);
  });

  it("não mexeu em À venda: vale o de agora, não o de quando abriu a tela", () => {
    // pedido cancelado devolveu o item enquanto a tela estava aberta
    expect(availableNow({ chosen: false, opened: false }, { available: true, stock: 1 })).toBe(true);
    // a equipe tirou de venda enquanto a tela estava aberta
    expect(availableNow({ chosen: true, opened: true }, { available: false, stock: 4 })).toBe(false);
  });

  it("mexeu em À venda: vale a escolha", () => {
    expect(availableNow({ chosen: true, opened: false }, { available: false, stock: 4 })).toBe(true);
    expect(availableNow({ chosen: false, opened: true }, { available: true, stock: null })).toBe(false);
  });

  it("tela aberta antes desta versão (sem o valor de abertura): vale o que veio marcado", () => {
    expect(availableNow({ chosen: false, opened: null }, { available: true, stock: 4 })).toBe(false);
    expect(availableNow({ chosen: true, opened: null }, { available: false, stock: 4 })).toBe(true);
  });
});

describe("availableNow: a loja digitou outro estoque, ou é serviço ou encomenda (sem estoque)", () => {
  const opened = { chosen: true, opened: true };

  it("a equipe marcou Esgotado com a tela aberta: salvar não põe de volta à venda", () => {
    expect(availableNow(opened, { available: false, stock: null }, { stock: null })).toBe(false);
    expect(availableNow(opened, { available: false, stock: 5 }, { stock: 8 })).toBe(false);
  });

  it("mexeu na chave: vale a escolha", () => {
    expect(availableNow({ chosen: true, opened: false }, { available: false, stock: null }, { stock: null })).toBe(true);
    expect(availableNow({ chosen: false, opened: true }, { available: true, stock: 5 }, { stock: 8 })).toBe(false);
  });

  it("estava com estoque zerado e chegou mais (ou virou encomenda): vale o que a tela mostra", () => {
    expect(availableNow(opened, { available: false, stock: 0 }, { stock: 10 })).toBe(true);
    expect(availableNow(opened, { available: false, stock: 0 }, { stock: null })).toBe(true);
    expect(availableNow({ chosen: false, opened: false }, { available: false, stock: 0 }, { stock: 10 })).toBe(false);
  });

  it("estoque novo zero não vende", () => {
    expect(availableNow(opened, { available: true, stock: 5 }, { stock: 0 })).toBe(false);
  });
});
