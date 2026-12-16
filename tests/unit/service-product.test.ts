import { describe, expect, it } from "vitest";
import { readServiceFields } from "@/lib/service-product";

const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};

describe("readServiceFields (formulário do serviço)", () => {
  it("limpa perguntas hostis e duração fora do passo", () => {
    const qs = JSON.stringify([{ id: "a", label: "Modelo do carro", kind: "text", required: true }, { label: "<b>", kind: "hack" }, "x"]);
    const r = readServiceFields(form({ durationMin: "50", questions: qs }), true);
    expect(r.durationMin).toBeNull();
    expect(r.questions).toEqual([{ id: "a", label: "Modelo do carro", kind: "text", required: true }]);
    expect(r.clearStock).toBe(true);
  });
  it("JSON quebrado ou enorme vira lista vazia", () => {
    expect(readServiceFields(form({ questions: "{" }), true).questions).toEqual([]);
    expect(readServiceFields(form({ questions: `[${"1,".repeat(6000)}1]` }), true).questions).toEqual([]);
  });
  it("campo ausente não mexe no que está gravado", () => {
    const r = readServiceFields(form({}), false);
    expect(r).toEqual({ clearStock: false });
  });
  it("duração válida passa", () => {
    expect(readServiceFields(form({ durationMin: "90" }), true).durationMin).toBe(90);
    expect(readServiceFields(form({ durationMin: "" }), true).durationMin).toBeNull();
  });
});
