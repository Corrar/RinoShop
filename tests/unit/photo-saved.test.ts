/** A lista lida da foto fica no aparelho, por loja: fechar a aba não perde o trabalho. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetList, keepList, openList, waitingText } from "@/components/painel/photo/saved";
import { askNow, emptyWork, fromDraft, toDraft, type Work } from "@/components/painel/photo/work";
import type { PhotoRow } from "@/lib/product-photo/rows";

const row = (key: string, name: string, section = "Lanches"): PhotoRow => ({ key, name, price: "20,00", priceType: "FIXED", description: "", section, unsure: false });
const work = (...items: PhotoRow[]): Work => ({ ...emptyWork(), items });
const OLD = "vitraa:rascunho:ler-cardapio:";
const DAY = 86_400_000;

let disk: Map<string, string>;
let tab: Map<string, string>;
let full: boolean;
const storage = (m: Map<string, string>, limit = false) => ({
  getItem: (k: string) => m.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (limit && full) throw new Error("QuotaExceededError");
    m.set(k, v);
  },
  removeItem: (k: string) => void m.delete(k),
});
let n = 0;
/** cada teste com a própria loja: a leitura do aparelho é lembrada na página */
const shop = () => `teste-${n++}`;

beforeEach(() => {
  disk = new Map();
  tab = new Map();
  full = false;
  vi.stubGlobal("window", { localStorage: storage(disk, true), sessionStorage: storage(tab) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("lista guardada no aparelho", () => {
  it("volta em outra aba, só na loja dela, e sai ao gravar", () => {
    const [a, b] = [shop(), shop()];
    const w = { ...work(row("r0", "Lanche da casa")), gone: ["Suco"] };
    expect(keepList(a, w)).toBe(true);
    expect(openList(a, "food")).toEqual(w);
    expect(openList(b, "food")).toBeNull();
    forgetList(a);
    expect([openList(a, "food"), disk.size]).toEqual([null, 0]);
  });
  it("lista vazia não fica guardada", () => {
    const a = shop();
    keepList(a, work(row("r0", "Lanche")));
    expect(keepList(a, emptyWork())).toBe(true);
    expect(disk.size).toBe(0);
  });
  it("vence em 7 dias sem mexer", () => {
    vi.useFakeTimers();
    const w = work(row("r0", "Lanche"));
    const [a, b] = [shop(), shop()];
    keepList(a, w);
    keepList(b, w);
    vi.advanceTimersByTime(6 * DAY);
    expect(openList(a, "food")).toEqual(w);
    vi.advanceTimersByTime(2 * DAY);
    expect(openList(b, "food")).toBeNull();
  });
  it("grande demais ou aparelho cheio: diz que não guardou e não deixa a lista velha no lugar", () => {
    const a = shop();
    keepList(a, work(row("r0", "Lanche")));
    expect(keepList(a, work({ ...row("r0", "Lanche"), description: "x".repeat(600_000) }))).toBe(false);
    expect(openList(a, "food")).toBeNull();
    full = true;
    expect(keepList(a, work(row("r1", "Outro")))).toBe(false);
    expect(openList(a, "food")).toBeNull();
  });
  it("o que está guardado errado não abre", () => {
    for (const bad of ["{", "[]", '{"at":1}', `{"at":${Date.now()},"rows":[{"key":"r0"}]}`, `{"at":${Date.now()},"rows":"x"}`]) {
      const a = shop();
      disk.set(`vitraa:ler-cardapio:${a}`, bad);
      expect(openList(a, "food")).toBeNull();
    }
  });
  it("a página Produtos sabe quantos itens esperam", () => {
    expect(waitingText(toDraft(work(row("r0", "Lanche"), row("r1", "Outro"))))).toBe("2 itens lidos esperando você");
    expect(waitingText(toDraft(work(row("r0", "Lanche"))))).toBe("1 item lido esperando você");
    expect(waitingText(toDraft({ ...emptyWork(), groups: [{ key: "g0", name: "Molhos", min: 0, max: 20, choices: [], unsure: false }] }))).toBe("Adicionais lidos esperando você");
    expect(waitingText(null)).toBeNull();
  });
});

describe("lista guardada antes desta versão", () => {
  const rows = [row("r0", "Batata da casa", "Batatas"), row("r1", "Adicional milho", "Adicionais"), row("r2", "Adicional bacon", "Adicionais")];
  it("a da aba, só com os itens, pergunta dos adicionais antes de gravar", () => {
    const a = shop();
    tab.set(OLD + a, JSON.stringify({ base: '{"rows":[]}', values: { rows } }));
    const w = openList(a, "food")!;
    expect(w.items).toEqual(rows);
    expect(askNow(w).map((q) => q.kind)).toEqual(["addon"]);
    expect(tab.size).toBe(0);
  });
  it("a que já tinha grupos volta com o que a pessoa respondeu", () => {
    const w = { ...work(...rows), done: ["addon:r1"] };
    expect(fromDraft(JSON.parse(JSON.stringify(toDraft(w))), "food")).toEqual(w);
  });
});
