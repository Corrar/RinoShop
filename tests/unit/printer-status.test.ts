import { describe, expect, it } from "vitest";
import { readEscpos, readTspl } from "@/lib/printer/status";

describe("o que a impressora de cupom responde", () => {
  it("tudo certo", () => {
    expect(readEscpos(0x12, 0x12, 0x12)).toEqual({ problem: null, low: false });
    // o pino da gaveta muda este bit e não quer dizer nada
    expect(readEscpos(0x16, 0x12, 0x12)).toEqual({ problem: null, low: false });
  });
  it("sem papel, tampa aberta e papel acabando", () => {
    expect(readEscpos(0x1a, 0x32, 0x72)?.problem).toBe("paper");
    expect(readEscpos(0x1a, 0x16, 0x72)?.problem).toBe("cover");
    expect(readEscpos(0x12, 0x12, 0x1e)).toEqual({ problem: null, low: true });
  });
  it("só um dos dois sinais de falta de papel não basta", () => {
    expect(readEscpos(0x12, 0x12, 0x32)?.problem).toBeNull();
  });
  it("ruído ou resposta de outra coisa é não sei, nunca problema", () => {
    for (const b of [0x00, 0xff, 0x55, 0x14, 0x20]) expect(readEscpos(b, 0x72, 0x72)).toBeNull();
    expect(readEscpos(0x12, 0xff, 0xff)).toEqual({ problem: null, low: false });
  });
  it("fora do ar sem dizer por quê não segura o pedido", () => {
    expect(readEscpos(0x1a, 0x12, 0x12)?.problem).toBeNull();
  });
});

describe("o que a impressora de etiqueta responde", () => {
  it("lê a tabela do fabricante", () => {
    expect(readTspl(0x00)?.problem).toBeNull();
    expect(readTspl(0x20)?.problem).toBeNull();
    expect(readTspl(0x01)?.problem).toBe("cover");
    expect(readTspl(0x05)?.problem).toBe("cover");
    expect(readTspl(0x04)?.problem).toBe("paper");
    expect(readTspl(0x02)?.problem).toBe("jam");
    expect(readTspl(0x10)?.problem).toBe("pause");
  });
  it("falta de fita não impede: etiqueta térmica não usa", () => {
    expect(readTspl(0x08)?.problem).toBeNull();
    expect(readTspl(0x0c)?.problem).toBe("paper");
  });
  it("número fora da tabela é não sei", () => {
    for (const b of [0x80, 0x12, 0x40, 0xff, 0x30]) expect(readTspl(b)).toBeNull();
  });
});
