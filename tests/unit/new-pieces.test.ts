/** Novas peças: o que segue "Igual para todas", o que falta, o que vai para o servidor e o rascunho. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addColor, dropColor, qtyAt, setQty, sizesText, toggleSize, totalQty } from "@/components/painel/pecas/grid";
import { photoFlow, type PhotoState } from "@/components/painel/pecas/flow";
import { uploadQueue } from "@/components/painel/pecas/queue";
import { forgetPieces, keepPieces, openPieces, piecesWaiting } from "@/components/painel/pecas/saved";
import { barOf, blankCommon, editPiece, gridOf, issueOf, nameOf, newPiece, nextMissing, partly, priceOf, sectionOf, tabFor, toInput, type Common, type Piece } from "@/components/painel/pecas/work";
import { presetSizes } from "@/lib/variants";

const bare = (i: number) => presetSizes[i].sizes.map(({ id, name }) => ({ id, name }));
const letters = bare(0);
const [P, M, G] = [letters[1], letters[2], letters[3]];
const common = (over: Partial<Common> = {}): Common => ({ ...blankCommon(), section: "Vestidos", price: "89,90", sizes: [P, M], ...over });
const piece = (over: Partial<Piece> = {}): Piece => ({ ...newPiece(), url: "/api/uploads/00000000-0000-4000-8000-000000000001.webp", ...over });

describe("Igual para todas", () => {
  it("vale para o que a pessoa não mudou à mão", () => {
    const [a, b] = [piece(), piece({ price: "120", own: setQty(gridOf(piece(), common()), G, "", 2) })];
    const after = common({ price: "59,90", sizes: [M] });
    expect([priceOf(a, after), sizesText(gridOf(a, after))]).toEqual(["59,90", "M"]);
    expect([priceOf(b, after), sizesText(gridOf(b, after))]).toEqual(["120", "P · M · G (2)"]);
  });
  it("o nome: o digitado, o sugerido, ou a seção no singular", () => {
    expect(nameOf(piece(), common())).toBe("Vestido");
    expect(nameOf(piece({ ai: "Vestido azul" }), common())).toBe("Vestido azul");
    expect(nameOf(piece({ ai: "Vestido azul", name: "Vestido Lua" }), common())).toBe("Vestido Lua");
  });
  it("cada peça pode ter a sua seção, e o nome acompanha", () => {
    const p = piece({ section: "Calças" });
    expect([sectionOf(p, common()), nameOf(p, common()), sectionOf(piece(), common())]).toEqual(["Calças", "Calça", "Vestidos"]);
    expect(toInput(p, common())).toMatchObject({ section: "Calças", name: "Calça" });
    expect(editPiece(p, { section: "" }).section).toBeUndefined();
    expect(gridOf(p, common()).sizes).toHaveLength(2);
  });
  it("apagar o campo volta a seguir", () => {
    const p = editPiece(piece({ price: "120", name: "Lua" }), { price: "", name: "  " });
    expect([p.price, p.name, "price" in p]).toEqual([undefined, undefined, false]);
  });
  it("tocar num tamanho de outra numeração troca, em vez de misturar", () => {
    const n38 = bare(1)[2];
    expect(toggleSize([P, M], n38)).toEqual([n38]);
    expect(toggleSize([M], P)).toEqual([P, M]);
    expect(toggleSize([P, M], M)).toEqual([P]);
    const other = { id: "tam_x_plus", name: "Plus" };
    expect(toggleSize([P, other], M)).toEqual([P, M, other]);
  });
  it("a seção escolhe a numeração que abre", () => {
    expect([tabFor("Calçados"), tabFor("Tênis"), tabFor("Infantil"), tabFor("Vestidos"), tabFor("", "calcados"), tabFor("Bolsas")]).toEqual(["calcado", "calcado", "infantil", "letras", "calcado", "unico"]);
  });
});

describe("quantidades e cores", () => {
  const base = gridOf(piece(), common());
  it("a primeira cor leva as quantidades; a seguinte começa com 1 em cada tamanho", () => {
    const az = addColor(setQty(base, P, "", 3), { id: "cor_azul", name: "Azul" });
    expect([qtyAt(az, P.id, "cor_azul"), qtyAt(az, P.id, ""), totalQty(az)]).toEqual([3, 0, 4]);
    const two = addColor(az, { id: "cor_preto", name: "Preto" });
    expect([qtyAt(two, P.id, "cor_preto"), qtyAt(two, M.id, "cor_preto"), sizesText(two)]).toEqual([1, 1, "P (4) · M (2) · 2 cores"]);
    const back = dropColor(dropColor(two, "cor_preto"), "cor_azul");
    expect(sizesText({ sizes: [bare(4)[0]], colors: [], q: { "tam_unico|": 1 } })).toBe("1 unidade");
    expect([back.colors, qtyAt(back, P.id, ""), totalQty(back)]).toEqual([[], 3, 4]);
  });
  it("quantidade fica entre 0 e 999", () => {
    expect([qtyAt(setQty(base, P, "", -2), P.id, ""), qtyAt(setQty(base, P, "", 5000), P.id, "")]).toEqual([0, 999]);
  });
});

describe("o que falta", () => {
  it("diz o primeiro problema de cada peça", () => {
    const c = common();
    expect(issueOf(piece(), c)).toBeNull();
    expect(issueOf(piece(), common({ price: "" }))).toBe("price");
    expect(issueOf(piece(), common({ price: "0" }))).toBe("price");
    expect(issueOf(piece(), common({ sizes: [] }))).toBe("sizes");
    expect(issueOf(piece({ promo: "89,90" }), c)).toBe("promo");
    expect(issueOf(piece({ promo: "79" }), c)).toBeNull();
    expect(issueOf(piece({ url: null }), c)).toBe("photo");
    expect(issueOf(piece({ name: "V" }), c)).toBe("name");
    // sem seção a peça entraria com o nome "Peça"
    expect(issueOf(piece(), common({ section: " " }))).toBe("section");
    expect(issueOf(piece({ section: "Saias" }), common({ section: "" }))).toBeNull();
  });
  it("a barra: publica as prontas e diz o que falta nas outras", () => {
    const c = common({ price: "" });
    const list = [piece({ price: "50" }), piece({ price: "60" }), piece(), piece(), piece()];
    expect(barOf(list, c)).toMatchObject({ ready: 2, publish: "Publicar 2 peças", missing: { text: "Pôr os preços (3)", key: list[2].key, field: "price" } });
    expect(barOf([piece({ price: "1" }), piece()], c)).toMatchObject({ publish: "Publicar 1 peça", missing: { text: "Pôr 1 preço" } });
    expect(barOf([piece()], common())).toMatchObject({ publish: "Publicar 1 peça", missing: null });
    expect(barOf([piece(), piece()], common({ sizes: [] })).missing).toMatchObject({ text: "Escolher os tamanhos", field: "sizes", key: null });
    expect(barOf([piece({ url: null }), piece()], common()).missing).toMatchObject({ text: "Enviar 1 foto", field: "photo" });
    expect(barOf([piece({ url: null }), piece({ url: null }), piece()], common()).missing).toMatchObject({ text: "Enviar as que faltam (2)", field: "photo" });
    // a seção vem antes do preço: ela é uma vez só
    expect(barOf([piece(), piece()], common({ section: "", price: "" })).missing).toMatchObject({ text: "Escolher a seção", field: "section", key: null });
  });
  it("a linha só diz o que falta quando falta em algumas: em todas, o botão já diz", () => {
    const c = common({ price: "", sizes: [] });
    expect([...partly([piece(), piece()], c)]).toEqual([]);
    expect([...partly([piece({ price: "50" }), piece()], c)]).toEqual(["price"]);
    expect([...partly([piece()], common())]).toEqual([]);
  });
  it("anda pelas que faltam, e volta ao começo", () => {
    const c = common({ price: "" });
    const list = [piece(), piece({ price: "60" }), piece()];
    expect(nextMissing(list, c, list[0].key)).toBe(list[2].key);
    expect(nextMissing(list, c, list[2].key)).toBe(list[0].key);
    expect(nextMissing([list[0], list[1]], c, list[0].key)).toBeNull();
  });
});

describe("o que vai para o servidor", () => {
  it("só o tamanho com unidade, com a grade", () => {
    const own = setQty(gridOf(piece(), common()), P, "", 0);
    expect(toInput(piece({ own, promo: "79,90", name: " Vestido  Lua " }), common())).toMatchObject({ name: "Vestido Lua", price: 8990, promo: 7990, section: "Vestidos", sizes: [M], colors: [], variants: [{ s: M.id, c: "", q: 1 }], stock: null });
  });
  it("tamanho único é só estoque; com cor, a quantidade é por cor", () => {
    const only = bare(4)[0];
    const c = common({ sizes: [only] });
    expect(toInput(piece(), c)).toMatchObject({ sizes: [], colors: [], variants: [], stock: 1 });
    const own = addColor(setQty(gridOf(piece(), c), only, "", 2), { id: "cor_preto", name: "Preto" });
    expect(toInput(piece({ own }), c)).toMatchObject({ sizes: [], colors: [{ id: "cor_preto", name: "Preto" }], variants: [{ s: "", c: "cor_preto", q: 2 }], stock: null });
  });
});

describe("fotos subindo aos poucos", () => {
  const tick = () => new Promise((r) => setTimeout(r));
  it("três por vez, e uma que falha não para as outras", async () => {
    const open = new Map<string, { ok: (v: string) => void; no: (e: Error) => void }>();
    const log: string[] = [];
    const q = uploadQueue<string, string>({ size: 3, run: (k) => new Promise((ok, no) => open.set(k, { ok, no })), onStart: (k) => log.push(`>${k}`), onDone: (k, v) => log.push(`${k}=${v}`), onFail: (k) => (log.push(`!${k}`), false) });
    for (const k of ["a", "b", "c", "d", "e"]) q.add(k, k);
    expect(log).toEqual([">a", ">b", ">c"]);
    open.get("b")!.no(new Error("x"));
    await tick();
    expect(log.slice(3)).toEqual(["!b", ">d"]);
    q.drop("e");
    for (const k of ["a", "c", "d"]) open.get(k)!.ok("ok");
    await tick();
    expect(log.slice(5)).toEqual(["a=ok", "c=ok", "d=ok"]);
    expect(q.left()).toBe(0);
  });
  it("limite do servidor: as que esperavam param juntas", async () => {
    const failed: string[] = [];
    const q = uploadQueue<string, string>({ size: 2, run: async () => { throw new Error("limite"); }, onDone: () => {}, onFail: (k) => (failed.push(k), true) });
    for (const k of ["a", "b", "c", "d"]) q.add(k, k);
    await tick();
    expect(failed.sort()).toEqual(["a", "b", "c", "d"]);
  });
  it("tirada da lista no meio do envio: o resultado não volta", async () => {
    const done: string[] = [];
    let ok: (v: string) => void = () => {};
    const q = uploadQueue<string, string>({ size: 1, run: () => new Promise((r) => (ok = r)), onDone: (k) => done.push(k), onFail: () => false });
    q.add("a", "a");
    q.drop("a");
    ok("x");
    await tick();
    expect(done).toEqual([]);
  });
});

describe("a internet caiu no meio", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("quando ela volta, as fotos que faltam sobem sozinhas", async () => {
    let up = false;
    vi.stubGlobal("navigator", { onLine: false });
    vi.stubGlobal("createImageBitmap", async () => { throw new Error("sem imagem no teste"); });
    vi.stubGlobal("fetch", async () => {
      if (!up) throw new TypeError("rede");
      return Response.json({ url: "/api/uploads/x.webp" });
    });
    const state: Record<string, PhotoState> = {};
    const got: string[] = [];
    const flow = photoFlow({ photo: (k, p) => (state[k] = { ...state[k], ...p }), uploaded: (k) => got.push(k), named: () => {} });
    const file = (n: string) => new File([new Uint8Array(20)], `${n}.jpg`, { type: "image/jpeg" });
    for (const k of ["a", "b"]) flow.add(k, file(k));
    await vi.waitFor(() => expect([state.a?.error, state.b?.error]).toEqual(["Sem internet.", "Sem internet."]));
    flow.drop("b");
    up = true;
    flow.resume();
    await vi.waitFor(() => expect(got).toEqual(["a"]));
    expect(state.a).toMatchObject({ busy: false, error: undefined });
    // nada a repetir
    flow.resume();
    expect(state.a.busy).toBe(false);
  });
});

describe("rascunho no aparelho", () => {
  let disk: Map<string, string>;
  let n = 0;
  const shop = () => `boutique-${n++}`;
  beforeEach(() => {
    disk = new Map();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it("volta com tudo, só na loja dela; publicar tudo apaga", () => {
    const [a, b] = [shop(), shop()];
    const list = [piece({ ai: "Vestido azul" }), piece({ price: "120", section: "Saias" })];
    keepPieces(a, common(), list);
    expect(openPieces(a)).toEqual({ common: common(), pieces: list, lost: 0 });
    expect(openPieces(b)).toBeNull();
    forgetPieces(a);
    expect(openPieces(a)).toBeNull();
    keepPieces(a, common(), []);
    expect(disk.size).toBe(0);
  });
  it("foto que não chegou a subir não volta (o arquivo ficou para trás), a não ser que a pessoa tenha mexido nela", () => {
    const a = shop();
    const typed = piece({ url: null, name: "Vestido Lua" });
    keepPieces(a, common(), [piece({ url: null }), typed]);
    expect(openPieces(a)).toMatchObject({ pieces: [{ key: typed.key }], lost: 1 });
    // a lista "Peças" avisa quantas esperam
    expect(piecesWaiting(a)).toBe(1);
  });
  it("vence em 7 dias, e o que está estragado não abre", () => {
    vi.useFakeTimers();
    const [a, b] = [shop(), shop()];
    keepPieces(a, common(), [piece()]);
    vi.advanceTimersByTime(8 * 86_400_000);
    expect(openPieces(a)).toBeNull();
    expect(piecesWaiting(a)).toBe(0);
    disk.set(`vitraa:novas-pecas:${b}`, JSON.stringify({ at: Date.now(), common: { price: 3 }, pieces: [{ key: 1 }, null] }));
    expect(openPieces(b)).toBeNull();
  });
});
