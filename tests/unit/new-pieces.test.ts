/** Novas peças: o que segue "Igual para todas", o que falta, o que vai para o servidor e o rascunho. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addColor, dropColor, qtyAt, setQty, sizesText, toggleSize, totalQty } from "@/components/painel/pecas/grid";
import { photoFlow, type PhotoState } from "@/components/painel/pecas/flow";
import { uploadQueue } from "@/components/painel/pecas/queue";
import { forgetPieces, keepPieces, openPieces, piecesWaiting } from "@/components/painel/pecas/saved";
import type { Reading } from "@/components/painel/pecas/join";
import { allPlaced, barOf, blankCommon, editPiece, fromTag, gridOf, holdText, issueOf, nameOf, newPiece, nextMissing, partly, priceOf, sectionOf, tabFor, toInput, type Common, type Piece } from "@/components/painel/pecas/work";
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
    expect(nameOf(piece({ ai: { name: "Vestido azul" } }), common())).toBe("Vestido azul");
    expect(nameOf(piece({ ai: { name: "Vestido azul" }, name: "Vestido Lua" }), common())).toBe("Vestido Lua");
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
    expect(["a", "c", "d", "e"].some(q.has)).toBe(false);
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

describe("o que o ajudante leu", () => {
  const seen = (ai: Piece["ai"], over: Partial<Piece> = {}) => piece({ ai, ...over });
  it("seção: da peça, de todas, do ajudante", () => {
    const p = seen({ name: "Saia midi", section: "Saias" });
    const free = common({ section: "" });
    expect([sectionOf(p, free), sectionOf(p, common()), sectionOf({ ...p, section: "Moda" }, common())]).toEqual(["Saias", "Vestidos", "Moda"]);
    // só falta a seção se alguma ficou sem
    expect(barOf([p, p], free).missing).toBeNull();
    const none = seen({});
    expect(barOf([p, none], free).missing).toMatchObject({ text: "Pôr 1 seção", key: none.key });
  });
  it("preço: da peça, da etiqueta, de todas", () => {
    const p = seen({ price: 129990 });
    expect([priceOf(p, common()), priceOf({ ...p, price: "50" }, common()), priceOf(piece(), common())]).toEqual(["1299,90", "50", "89,90"]);
    expect([fromTag(p), fromTag({ ...p, price: "50" }), fromTag(piece())]).toEqual([true, false, false]);
    expect(toInput(p, common())).toMatchObject({ price: 129990 });
  });
  it("tamanho único entra com 1; o que a pessoa pôs manda", () => {
    const p = seen({ oneSize: true });
    expect(toInput(p, common({ sizes: [] }))).toMatchObject({ sizes: [], variants: [], stock: 1 });
    expect(toInput(p, common())).toMatchObject({ stock: 1 });
    expect(toInput({ ...p, own: gridOf(piece(), common()) }, common())).toMatchObject({ stock: null, sizes: [P, M] });
  });
  it("tamanho único vem da mesma foto que deu o nome", () => {
    const url = piece().url;
    const p = seen({}, { more: [{ key: "x", url, ai: { name: "Bolsa", oneSize: true } }] });
    expect([nameOf(p, common()), sizesText(gridOf(p, common()))]).toEqual(["Bolsa", "1 unidade"]);
  });
  it("calçado não recebe tamanho de roupa, nem roupa o de calçado: a peça pede o dela", () => {
    const shoes = common({ section: "", sizes: bare(2).slice(2, 4) });
    const letters = common({ section: "" });
    const [dress, sandal] = [seen({ name: "Vestido preto", section: "Vestidos" }), seen({ name: "Sandália de salto", section: "Calçados" })];
    expect([dress, sandal].map((p) => sizesText(gridOf(p, letters)))).toEqual(["P · M", ""]);
    expect([dress, sandal].map((p) => sizesText(gridOf(p, shoes)))).toEqual(["", "35 · 36"]);
    // os de todas já estão marcados: falta só naquela
    expect(barOf([dress, sandal], letters)).toMatchObject({ ready: 1, missing: { text: "Pôr 1 tamanho", field: "sizes", key: sandal.key } });
    expect([...partly([dress, sandal], letters)]).toEqual(["sizes"]);
    // sem leitura, vale a seção que a pessoa pôs na peça
    expect(["Tênis", "Calçados", "Roupas e calçados", "Camisas de botão"].map((section) => sizesText(gridOf(piece({ section }), letters)))).toEqual(["", "", "P · M", "P · M"]);
    expect(sizesText(gridOf({ ...sandal, section: "Vestidos" }, letters))).toBe("P · M");
    // o que não dá para saber, meia, tamanho único e tamanho escrito à mão seguem os de todas
    expect(sizesText(gridOf(piece(), shoes))).toBe("35 · 36");
    expect(sizesText(gridOf(seen({ name: "Meia" }), shoes))).toBe("35 · 36");
    for (const size of [bare(4)[0], { id: "tam_x_plus", name: "Plus" }]) expect(gridOf(sandal, common({ sizes: [size] })).sizes).toEqual([size]);
    expect(gridOf({ ...sandal, own: gridOf(piece(), common()) }, letters).sizes).toEqual([P, M]);
  });
  it("com a seção de cada uma já escolhida, a de todas não é pendência", () => {
    const [a, none] = [seen({ name: "Saia midi", section: "Saias" }), seen({})];
    expect([allPlaced([a, piece({ section: "Moda" })], common({ section: "" })), allPlaced([a, none], common({ section: "" })), allPlaced([], blankCommon())]).toEqual([true, false, false]);
  });
  it("enquanto ele lê, a barra só diz isso; demorou, volta ao normal", () => {
    const now = { reading: true, late: false, rising: 0, ties: 0 };
    expect(holdText(now)).toBe("Lendo as fotos");
    expect(holdText({ ...now, rising: 3 })).toBe("Enviando fotos");
    expect(holdText({ ...now, late: true })).toBeNull();
    // demorou, e um lote já chegou: continua livre
    expect(holdText({ ...now, late: true, ties: 2 })).toBeNull();
    // leu tudo e vai juntar agora
    expect(holdText({ ...now, reading: false, ties: 2 })).toBe("Lendo as fotos");
    expect(holdText({ ...now, reading: false, rising: 2 })).toBeNull();
  });
  it("as outras fotos vão junto, com a cor só quando ela vai para a loja; foto subindo segura a peça", () => {
    const url = "/api/uploads/00000000-0000-4000-8000-000000000002.webp";
    const colors = [{ id: "cor_preto", name: "Preto" }, { id: "cor_rosa", name: "Rosa" }];
    const p = piece({ colors, more: [{ key: "x", url, c: "cor_rosa" }] });
    expect(toInput(p, common())).toMatchObject({ photos: [{ url, c: "cor_rosa" }], colors, variants: [{ s: P.id, c: "cor_preto", q: 1 }, { s: P.id, c: "cor_rosa", q: 1 }, { s: M.id, c: "cor_preto", q: 1 }, { s: M.id, c: "cor_rosa", q: 1 }] });
    expect(toInput({ ...p, own: dropColor(gridOf(p, common()), "cor_rosa") }, common()).photos).toEqual([{ url }]);
    const rising = { ...p, more: [{ key: "x", url: null }] };
    expect(issueOf(rising, common())).toBe("photo");
    expect(barOf([rising], common({ price: "" }), new Set([p.key])).missing).toMatchObject({ field: "price" });
  });
});

describe("a leitura das fotos", () => {
  afterEach(() => vi.unstubAllGlobals());
  type Ask = { photos: string[]; sections: string[] };
  /** envio e leitura falsos: `slow` segura o envio daquela foto */
  function setup(answer: (b: Ask) => unknown, on = true) {
    const asked: Ask[] = [];
    const hold = new Map<string, () => void>();
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("createImageBitmap", async (f: File) => ({ width: 10, height: 10, close() {}, name: f.name }));
    vi.stubGlobal("document", { createElement: () => { let name = ""; return { getContext: () => ({ fillRect() {}, drawImage: (b: { name: string }) => (name = b.name) }), toDataURL: () => name }; } });
    vi.stubGlobal("fetch", async (url: string, init: { body: unknown }) => {
      if (url === "/api/upload") {
        const name = ((init.body as FormData).get("file") as File).name;
        if (name.startsWith("slow")) await new Promise<void>((ok) => hold.set(name, ok));
        return Response.json({ url: `/api/uploads/${name}` });
      }
      const body = JSON.parse(init.body as string) as Ask;
      asked.push(body);
      return Response.json(await answer(body));
    });
    const got: Reading[] = [];
    const state: boolean[] = [];
    const late: boolean[] = [];
    const flow = photoFlow({ photo() {}, uploaded() {}, read: (r) => got.push(...r), reading: (on, slow) => (state.push(on), late.push(slow)) }, ["Blusas"], on);
    const add = (k: string, plain?: boolean) => flow.add(k, new File([new Uint8Array(20)], k, { type: "image/jpeg" }), plain);
    return { asked, hold, got, state, late, flow, add };
  }
  const item = (over = {}) => ({ name: "Blusa", section: "Blusas", price: null, oneSize: false, color: null, same: null, otherColor: null, extra: false, ...over });

  it("lotes na ordem da lista, com a última foto de um no começo do outro; a leitura volta com as chaves", async () => {
    const { asked, hold, got, state, add } = setup((b) => ({ items: b.photos.map((_, i) => item(i === 1 ? { same: 0 } : {})) }));
    const keys = ["slow0", ...Array.from({ length: 11 }, (_, i) => `f${i + 1}`)];
    for (const k of keys) add(k);
    add("minha", true);
    // a primeira segura a fila: as outras não passam na frente
    await vi.waitFor(() => expect(hold.has("slow0")).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    expect(asked).toEqual([]);
    hold.get("slow0")!();
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    expect(asked[0]).toEqual({ photos: keys.slice(0, 10), sections: ["Blusas"] });
    expect(asked[1].photos).toEqual(["f9", "f10", "f11"]);
    await vi.waitFor(() => expect(state.at(-1)).toBe(false));
    expect(got.find((r) => r.key === "f1")).toMatchObject({ same: "slow0", name: "Blusa" });
    expect(got.find((r) => r.key === "f10")).toMatchObject({ same: "f9" });
  });
  it("sem o ajudante, não pede de novo", async () => {
    const { asked, got, state, add } = setup(() => ({ items: [], off: true }));
    add("a");
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    await vi.waitFor(() => expect(state.at(-1)).toBe(false));
    add("b");
    await new Promise((r) => setTimeout(r, 20));
    expect([asked.length, got]).toEqual([1, []]);
  });
  it("a loja está sem o ajudante: nem pede", async () => {
    const { asked, state, add } = setup(() => ({ items: [] }), false);
    add("a");
    await new Promise((r) => setTimeout(r, 20));
    expect([asked, state.includes(true)]).toEqual([[], false]);
  });
  it("conta como lendo desde a escolha das fotos até a última leitura, também entre um lote e outro", async () => {
    const { hold, state, add } = setup((b) => ({ items: b.photos.map(() => null) }));
    for (let i = 0; i < 10; i++) add(`f${i}`);
    add("slow");
    expect(state.at(-1)).toBe(true);
    // o primeiro lote já voltou, e a última foto ainda sobe
    await vi.waitFor(() => expect(hold.has("slow")).toBe(true));
    await new Promise((r) => setTimeout(r, 30));
    expect(state).not.toContain(false);
    hold.get("slow")!();
    await vi.waitFor(() => expect(state.at(-1)).toBe(false));
    // foto que a pessoa pôs numa peça não é lida
    add("minha", true);
    expect(state.at(-1)).toBe(false);
  });
  it("a foto que falha não segura a barra", async () => {
    const { state, add } = setup(() => ({ items: [] }));
    vi.stubGlobal("fetch", async () => { throw new TypeError("rede"); });
    add("a");
    await vi.waitFor(() => expect(state.at(-1)).toBe(false));
  });
  it("20 s sem novidade: avisa que demorou; foto nova volta a esperar", async () => {
    vi.useFakeTimers();
    try {
      let answer: (v: unknown) => void = () => {};
      const { got, state, late, add } = setup(() => new Promise((ok) => (answer = ok)));
      add("a");
      await vi.advanceTimersByTimeAsync(19_000);
      expect([state.at(-1), late.at(-1)]).toEqual([true, false]);
      await vi.advanceTimersByTimeAsync(2_000);
      expect([state.at(-1), late.at(-1)]).toEqual([true, true]);
      add("b");
      expect([state.at(-1), late.at(-1)]).toEqual([true, false]);
      await vi.advanceTimersByTimeAsync(21_000);
      expect(late.at(-1)).toBe(true);
      // a que chega depois ainda vale
      answer({ items: [item()] });
      await vi.advanceTimersByTimeAsync(10);
      expect([got.map((r) => r.key), late.at(-1)]).toEqual([["a"], true]);
      answer({ items: [item(), item()] });
      await vi.advanceTimersByTimeAsync(10);
      expect([state.at(-1), late.at(-1)]).toEqual([false, false]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("a foto que falhou e subiu depois é lida com as vizinhas, na ordem da lista", async () => {
    const { asked, got, state, flow, add } = setup((b) => ({ items: b.photos.map((_, i) => item(i === 1 ? { same: 0 } : {})) }));
    const net = globalThis.fetch;
    let down = true;
    vi.stubGlobal("fetch", async (url: string, init: { body: unknown }) => {
      if (down && url === "/api/upload" && ((init.body as FormData).get("file") as File).name === "frente") throw new TypeError("rede");
      return net(url, init as RequestInit);
    });
    for (const k of ["antes", "frente", "costas", "outra"]) add(k);
    await vi.waitFor(() => expect(asked.map((b) => b.photos)).toEqual([["antes", "costas", "outra"]]));
    await vi.waitFor(() => expect(state.at(-1)).toBe(false));
    down = false;
    flow.retry("frente");
    await vi.waitFor(() => expect(asked[1]?.photos).toEqual(["antes", "frente", "costas"]));
    await vi.waitFor(() => expect(got.filter((r) => r.key === "costas")).toHaveLength(2));
  });
  it("tirar a foto que segurava a fila libera as outras; tela fechada não pede mais", async () => {
    const { asked, hold, flow, add } = setup((b) => ({ items: b.photos.map(() => null) }));
    add("slow0");
    add("a");
    await vi.waitFor(() => expect(hold.has("slow0")).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    flow.drop("slow0");
    await vi.waitFor(() => expect(asked.map((b) => b.photos)).toEqual([["a"]]));
    add("slow1");
    await vi.waitFor(() => expect(hold.has("slow1")).toBe(true));
    flow.stop();
    hold.get("slow1")!();
    await new Promise((r) => setTimeout(r, 20));
    expect(asked).toHaveLength(1);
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
    const flow = photoFlow({ photo: (k, p) => (state[k] = { ...state[k], ...p }), uploaded: (k) => got.push(k), read: () => {}, reading: () => {} });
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
    const list = [piece({ ai: { name: "Vestido azul" } }), piece({ price: "120", section: "Saias" })];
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
  it("guarda o que o ajudante leu e as fotos juntas; rascunho antigo, que só tinha o nome, continua abrindo", () => {
    const [a, b, bad] = [shop(), shop(), shop()];
    const url = piece().url;
    const joined = piece({ ai: { name: "Blusa preta", section: "Blusas", price: 8990, oneSize: true, color: "preto" }, c: "cor_preto", shot: "outra", colors: [{ id: "cor_preto", name: "Preto" }], mine: true, more: [{ key: "x", url, c: "cor_rosa", joined: true, ai: { extra: true } }] });
    keepPieces(a, common(), [joined]);
    disk.set(`vitraa:novas-pecas:${b}`, disk.get(`vitraa:novas-pecas:${a}`)!);
    expect(openPieces(b)).toEqual({ common: common(), pieces: [joined], lost: 0 });
    disk.set(`vitraa:novas-pecas:${bad}`, JSON.stringify({ at: Date.now(), common: common(), pieces: [{ key: "k", url, ai: "Vestido azul" }, { key: "m", url, ai: { price: -5, name: 3 }, more: [null, { key: 2 }, "x"], colors: "x" }] }));
    expect(openPieces(bad)?.pieces).toEqual([{ key: "k", url, ai: { name: "Vestido azul" } }, { key: "m", url }]);
  });
  it("guarda as ligações que ele ainda não juntou; as estragadas não voltam", () => {
    const [a, b] = [shop(), shop()];
    const [x, y] = [piece(), piece()];
    const ties = [{ a: x.key, b: y.key, kind: "same" as const }];
    keepPieces(a, common(), [x, y], ties);
    const raw = JSON.parse(disk.get(`vitraa:novas-pecas:${a}`)!);
    expect(raw.ties).toEqual(ties);
    disk.set(`vitraa:novas-pecas:${b}`, JSON.stringify({ ...raw, ties: [...ties, null, "x", { a: 1, b: "y", kind: "same" }, { a: "x", b: "y", kind: "outra" }] }));
    expect(openPieces(b)?.ties).toEqual(ties);
    disk.set(`vitraa:novas-pecas:${b}`, JSON.stringify({ ...raw, ties: "x" }));
    // outra leitura do aparelho: o endereço da loja muda
    expect(openPieces(b)?.pieces).toHaveLength(2);
  });
  it("foto extra que não subiu não volta, e a peça fica; sem a principal, entra outra", () => {
    const [a, url] = [shop(), piece().url];
    const [one, two] = [piece({ more: [{ key: "x", url: null }] }), piece({ url: null, more: [{ key: "y", url, joined: true }] })];
    keepPieces(a, common(), [one, two]);
    const { more: _more, ...first } = one;
    void _more;
    expect(openPieces(a)).toEqual({ common: common(), pieces: [first, { key: two.key, url, shot: "y" }], lost: 1 });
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
