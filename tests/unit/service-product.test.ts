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

import { pickSuggestions, readStoreServiceFields } from "@/lib/service-product";

describe("readStoreServiceFields (ramo e agenda da loja)", () => {
  it("limpa a agenda (99 vira 20) e o ramo desconhecido vira null", () => {
    const r = readStoreServiceFields(form({ serviceKind: "hack", serviceAgenda: JSON.stringify({ "1": { MORNING: 99 } }) }));
    expect(r).toEqual({ serviceKind: null, serviceAgenda: { "1": { MORNING: 20 } } });
  });
  it("ramo válido passa; campos ausentes não mexem", () => {
    expect(readStoreServiceFields(form({ serviceKind: "auto" }))).toEqual({ serviceKind: "auto" });
    expect(readStoreServiceFields(form({}))).toEqual({});
    expect(readStoreServiceFields(form({ serviceAgenda: "{" }))).toEqual({ serviceAgenda: {} });
  });
});

describe("readStoreServiceFields (horário marcado)", () => {
  it("limpa o horário marcado do formulário", () => {
    const booking = JSON.stringify({ mode: "TIME", step: 15, pros: [{ id: "ana", name: "  Ana ", days: [6, 8] }, { id: "x", name: "", days: [1] }] });
    expect(readStoreServiceFields(form({ booking }))).toEqual({ booking: { mode: "TIME", step: 15, pros: [{ id: "ana", name: "Ana", days: [6] }] } });
  });
  it("campo quebrado volta para período; ausente não mexe", () => {
    expect(readStoreServiceFields(form({ booking: "{" }))).toEqual({ booking: { mode: "PERIOD", step: 30, pros: [] } });
    expect(readStoreServiceFields(form({}))).not.toHaveProperty("booking");
  });
});

describe("pickSuggestions (serviços sugeridos)", () => {
  it("só cria nomes que existem no ramo e que a loja ainda não tem", () => {
    const r = pickSuggestions("auto", ["Lavagem simples", "Polimento", "Hackeado", "Polimento"], { count: 0, max: null, existing: ["polimento"] });
    expect(r.map((s) => s.name)).toEqual(["Lavagem simples"]);
  });
  it("respeita o limite de produtos do plano", () => {
    const names = ["Lavagem simples", "Lavagem completa", "Polimento"];
    expect(pickSuggestions("auto", names, { count: 14, max: 15, existing: [] }).map((s) => s.name)).toEqual(["Lavagem simples"]);
    expect(pickSuggestions("auto", names, { count: 15, max: 15, existing: [] })).toEqual([]);
  });
});
