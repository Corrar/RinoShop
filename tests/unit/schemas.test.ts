import { describe, expect, it } from "vitest";
import { z } from "zod";
import { intField, moneyField } from "@/components/painel/schemas";

// campo escondido/desabilitado não vai no FormData: a chave falta no objeto
describe("moneyField/intField com a chave ausente", () => {
  const s = z.object({
    fee: moneyField(),
    mins: intField({ max: 600 }),
    price: moneyField({ required: true, label: "o preço" }),
  });
  it("opcionais viram null", () => {
    const r = s.safeParse({ price: "10,00" });
    expect(r.success).toBe(true);
    expect(r.data).toEqual({ fee: null, mins: null, price: 1000 });
  });
  it("obrigatório ausente pede o valor", () => {
    const r = s.safeParse({});
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toEqual(["Informe o preço."]);
  });
});
