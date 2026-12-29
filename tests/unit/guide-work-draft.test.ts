/** Assistente → cadastro de trabalho: o rascunho que abre o cadastro preenchido. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { keepWorkDraft, openWorkDraft, readWorkDraft, takeWorkDraft } from "@/lib/store-guide/work-draft";

const work = { title: "Sala pintada", kind: "BEFORE_AFTER" as const, text: "Pintura de sala em dois dias.", shots: ["A parede antes", "O mesmo canto pronto"] };

describe("o que foi guardado é conferido", () => {
  it("vai e volta", () => expect(readWorkDraft(JSON.stringify(work))).toEqual({ ...work, taken: false }));
  it("formato estranho não vira rascunho", () => {
    for (const raw of [null, "", "{", "[]", "3", '{"title":3}', '{"title":"  "}', "x".repeat(9000)]) expect(readWorkDraft(raw), String(raw).slice(0, 20)).toBeNull();
  });
  it("cabe no cadastro: título de 60, texto de 240, até 3 fotos curtas, sem letra de controle", () => {
    const d = readWorkDraft(JSON.stringify({ title: `  ${"a".repeat(80)}`, kind: "OUTRO", text: `b\u0000${"b".repeat(400)}`, shots: ["", 3, "c".repeat(200), "d", "e", "f"] }))!;
    expect(d.kind).toBe("GALLERY");
    expect([d.title.length, d.text.length]).toEqual([60, 240]);
    expect(d.text).not.toContain("\u0000");
    expect(d.shots).toEqual(["c".repeat(90), "d", "e"]);
  });
  it("sem o texto e as fotos, valem vazios", () => expect(readWorkDraft('{"title":"Bolo"}')).toEqual({ title: "Bolo", kind: "GALLERY", text: "", shots: [], taken: false }));
});

describe("é usado uma vez", () => {
  it("abre preenchido; na segunda vez, a tela de sempre", () => {
    const raw = JSON.stringify(work);
    const first = openWorkDraft(raw, false);
    expect(first.draft).toEqual(work);
    expect(openWorkDraft(first.keep, false)).toEqual({ draft: null, keep: null });
  });
  it("a página recarregou no meio (câmera, ligação): volta preenchido", () => {
    const { keep } = openWorkDraft(JSON.stringify(work), false);
    expect(openWorkDraft(keep, true)).toEqual({ draft: work, keep });
  });
});

describe("na aba", () => {
  const box = new Map<string, string>();
  beforeEach(() => {
    box.clear();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) });
  });
  it("guarda e entrega uma vez", () => {
    keepWorkDraft({ ...work, tip: "Luz do dia." });
    expect(takeWorkDraft()).toEqual(work);
    expect(takeWorkDraft()).toBeNull();
    expect(box.size).toBe(0);
  });
  it("aba sem permissão: segue sem rascunho", () => {
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("não"); }, setItem: () => { throw new Error("não"); } });
    expect(() => keepWorkDraft({ ...work, tip: "" })).not.toThrow();
    expect(takeWorkDraft()).toBeNull();
  });
});
