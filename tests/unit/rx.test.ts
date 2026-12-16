import { describe, expect, it } from "vitest";
import { rxContactText, rxOrderable } from "@/lib/rx";

describe("remédio com receita só por consulta", () => {
  it("não vai para a sacola, mesmo com a loja recebendo pedidos", () => {
    expect(rxOrderable({ requiresPrescription: true }, true)).toBe(false);
    expect(rxOrderable({ requiresPrescription: false }, true)).toBe(true);
    expect(rxOrderable({ requiresPrescription: false }, false)).toBe(false);
  });

  it("mensagem pronta para o WhatsApp da farmácia cita o remédio e o Vitraa", () => {
    expect(rxContactText("Losartana 50 mg", "Drogaria Central")).toBe(
      "Olá, Drogaria Central! Vi no Vitraa o Losartana 50 mg. Tenho a receita: vocês têm? Qual o valor?",
    );
  });
});
