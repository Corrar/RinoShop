import { describe, expect, it } from "vitest";
import { cleanAnswers, cleanDuration, durationText, parseQuestions, type ServiceQuestion } from "@/lib/service-questions";

const car: ServiceQuestion = { id: "q1", label: "Modelo do carro", kind: "text", required: true };
const size: ServiceQuestion = { id: "q2", label: "Porte", kind: "choice", required: false, choices: ["P", "M", "G"] };
const stand: ServiceQuestion = { id: "q3", label: "Já tem o suporte?", kind: "yesno", required: true };

describe("parseQuestions", () => {
  it("descarta o inválido e corta em 3", () => {
    const qs = parseQuestions([
      { id: "a", label: "", kind: "text", required: true },
      { id: "b", label: "Cor", kind: "choice", required: false, choices: ["Azul"] },
      { id: "c", label: "Algo", kind: "magia", required: false },
      car,
      size,
      stand,
      { id: "z", label: "Quarta", kind: "text", required: false },
    ]);
    expect(qs.map((q) => q.id)).toEqual(["q1", "q2", "q3"]);
  });
  it("lixo vira lista vazia", () => {
    expect(parseQuestions("lixo")).toEqual([]);
    expect(parseQuestions(null)).toEqual([]);
    expect(parseQuestions([null, 3, "x"])).toEqual([]);
  });
  it("limita tamanhos e opções", () => {
    const [q] = parseQuestions([{ id: "x", label: "L".repeat(200), kind: "choice", required: true, choices: ["a", "b", "c", "d", "e", "f", "g", "h"] }]);
    expect(q.label.length).toBe(60);
    expect(q.choices).toHaveLength(6);
  });
  it("sem id, gera um; ids repetidos ficam de fora", () => {
    const qs = parseQuestions([{ label: "A", kind: "text" }, { id: "k", label: "B", kind: "yesno" }, { id: "k", label: "C", kind: "yesno" }]);
    expect(qs).toHaveLength(2);
    expect(qs[0].id).toMatch(/^[a-z0-9]+$/);
    expect(qs[0].required).toBe(false);
  });
});

describe("duração", () => {
  it("só de 15 em 15, até 8h", () => {
    expect(cleanDuration(45)).toBe(45);
    expect(cleanDuration("60")).toBe(60);
    expect(cleanDuration(50)).toBeNull();
    expect(cleanDuration(0)).toBeNull();
    expect(cleanDuration(495)).toBeNull();
    expect(cleanDuration("")).toBeNull();
  });
  it("texto curto", () => {
    expect(durationText(30)).toBe("≈ 30 min");
    expect(durationText(60)).toBe("≈ 1h");
    expect(durationText(90)).toBe("≈ 1h30");
    expect(durationText(null)).toBe("");
  });
});

describe("cleanAnswers", () => {
  const qs = [car, size, stand];
  it("obrigatória faltando", () => {
    expect(cleanAnswers(qs, { q3: "Sim" })).toEqual({ ok: false, missing: "Modelo do carro" });
  });
  it("escolha fora da lista falha", () => {
    expect(cleanAnswers(qs, { q1: "Gol", q2: "XG", q3: "Não" }).ok).toBe(false);
  });
  it("sim/não só aceita Sim ou Não", () => {
    expect(cleanAnswers(qs, { q1: "Gol", q3: "talvez" }).ok).toBe(false);
  });
  it("texto é limpo e cortado em 80; opcional vazia fica de fora", () => {
    const r = cleanAnswers(qs, { q1: `  ${"a".repeat(200)}  `, q3: "Sim" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.answers).toHaveLength(2);
      expect(r.answers[0]).toEqual({ q: "Modelo do carro", a: "a".repeat(80) });
    }
  });
  it("mesmas respostas, mesma chave; diferentes, chave diferente", () => {
    const a = cleanAnswers(qs, { q1: "Gol", q2: "M", q3: "Sim" });
    const b = cleanAnswers(qs, { q3: "Sim", q2: "M", q1: " Gol " });
    const c = cleanAnswers(qs, { q1: "Uno", q2: "M", q3: "Sim" });
    expect(a.ok && b.ok && c.ok).toBe(true);
    if (a.ok && b.ok && c.ok) {
      expect(a.key).toBe(b.key);
      expect(a.key).not.toBe(c.key);
    }
  });
  it("sem perguntas: ok, vazio e chave vazia", () => {
    expect(cleanAnswers([], { x: "y" })).toEqual({ ok: true, answers: [], key: "" });
  });
});
