/** Fotos da mesma peça viram uma peça só, e a pessoa pode desfazer, separar, trocar a principal e tirar. */
import { describe, expect, it } from "vitest";
import { addColor, dropColor, setQty } from "@/components/painel/pecas/grid";
import { colorOf, joinedText, joinPieces, linksOf, noteReadings, undoJoin, type Reading } from "@/components/painel/pecas/join";
import { addShots, makeMain, photoOf, removeShot, separate, shotsOf, unsent } from "@/components/painel/pecas/shots";
import { blankCommon, editPiece, gridOf, nameOf, toInput, type Common, type Piece } from "@/components/painel/pecas/work";
import { photoOfColor } from "@/lib/piece-photos";
import { presetSizes } from "@/lib/variants";

const url = (k: string) => `/api/uploads/${k}.webp`;
const list = (...keys: string[]): Piece[] => keys.map((key) => ({ key, url: url(key) }));
const read = (key: string, over: Partial<Reading> = {}): Reading => ({ key, name: "Blusa longa preta", section: "Blusas", price: null, oneSize: false, color: "preto", same: null, otherColor: null, extra: false, ...over });
/** as leituras chegam e as fotos se juntam */
const run = (pieces: Piece[], readings: Reading[], locked?: ReadonlySet<string>) => joinPieces(noteReadings(pieces, readings), linksOf(readings), locked);
/** "a+b c" = uma peça com duas fotos e outra com uma */
const shape = (pieces: readonly Piece[]) => pieces.map((p) => shotsOf(p).map((s) => s.key).join("+")).join(" ");
const common: Common = { ...blankCommon(), section: "Blusas", price: "50", sizes: presetSizes[0].sizes.slice(1, 3).map(({ id, name }) => ({ id, name })) };

describe("fotos da mesma peça", () => {
  it("em cadeia, no lugar da primeira; o aviso diz quantas", () => {
    const r = run(list("a", "b", "c", "d", "e", "f"), [read("a"), read("b", { same: "a" }), read("c", { same: "b" }), read("d"), read("e"), read("f", { same: "e" })]);
    expect(shape(r.pieces)).toBe("a+b+c d e+f");
    expect(joinedText(r)).toBe("Juntei 5 fotos em 2 peças.");
    expect(joinedText(run(list("a", "b"), [read("a"), read("b", { same: "a" })]))).toBe("Juntei 2 fotos em 1 peça.");
    expect(toInput(r.pieces[0], common)).toMatchObject({ key: "a", imageUrl: url("a"), photos: [{ url: url("b") }, { url: url("c") }] });
  });
  it("lote repetido: a foto do lote anterior liga os dois, e a leitura dela não troca", () => {
    const first = run(list("a", "b", "c", "d"), [read("a"), read("b", { same: "a", name: "Blusa preta" })]);
    const again = run(first.pieces, [read("b", { name: "Vestido" }), read("c", { same: "b" }), read("d")]);
    expect(shape(again.pieces)).toBe("a+b+c d");
    expect(again.pieces[0].more?.[0].ai?.name).toBe("Blusa preta");
    // tudo de uma vez dá no mesmo, e repetir não muda nada
    expect(run(again.pieces, [read("c", { same: "b" })])).toMatchObject({ pieces: again.pieces, keys: [] });
  });
  it("etiqueta e detalhe não são a principal se há outra, e o preço dela vale para a peça", () => {
    const r = run(list("tag", "a", "b"), [read("tag", { extra: true, name: null, color: null, price: 8990 }), read("a", { same: "tag" }), read("b")]);
    expect(shape(r.pieces)).toBe("a+tag b");
    expect(r.pieces[0]).toMatchObject({ key: "a", url: url("a") });
    expect(toInput(r.pieces[0], common)).toMatchObject({ price: 8990, name: "Blusa longa preta" });
    expect(shape(run(list("t", "u"), [read("t", { extra: true }), read("u", { extra: true, same: "t" })]).pieces)).toBe("t+u");
  });
  it("a que ainda não subiu, a que a pessoa mudou e a que ela separou ficam como estão", () => {
    const readings = [read("a"), read("b", { same: "a" }), read("c", { same: "a" })];
    const but = (patch: Partial<Piece>) => shape(run(list("a", "b", "c").map((p, i) => (i === 1 ? { ...p, ...patch } : p)), readings).pieces);
    expect(but({ url: null })).toBe("a+c b");
    expect(but({ price: "50" })).toBe("a+c b");
    expect(but({ mine: true })).toBe("a+c b");
    expect(shape(run(list("a", "b", "c"), readings, new Set(["a"])).pieces)).toBe("a b+c");
  });
  it("tirou ou publicou a primeira no meio: as outras duas ainda são a mesma peça", () => {
    const readings = [read("a"), read("b", { same: "a" }), read("c", { same: "a" }), read("d", { same: "sumiu" })];
    const r = run(list("b", "c", "d"), readings);
    expect(shape(r.pieces)).toBe("b+c d");
    expect(run([], readings)).toMatchObject({ pieces: [], keys: [] });
  });
  it("até 6 fotos: a que não cabe fica separada", () => {
    const keys = ["a", "b", "c", "d", "e", "f", "g"];
    const r = run(list(...keys), keys.map((k) => read(k, { same: k === "a" ? null : "a" })));
    expect(shape(r.pieces)).toBe("a+b+c+d+e+f g");
  });
});

describe("leituras que se contradizem ficam separadas", () => {
  const two = (a: Partial<Reading>, b: Partial<Reading>, kind: "same" | "otherColor" = "same") => shape(run(list("a", "b"), [read("a", a), read("b", { color: kind === "same" ? "preto" : "rosa", [kind]: "a", ...b })]).pieces);
  it.each(["same", "otherColor"] as const)("tipo, preço de etiqueta ou seção diferente (%s)", (kind) => {
    expect(two({ name: "Vestido preto" }, { name: "Bolsa preta" }, kind)).toBe("a b");
    expect(two({ price: 5990 }, { price: 18990 }, kind)).toBe("a b");
    expect(two({ section: "Blusas" }, { section: "Vestidos" }, kind)).toBe("a b");
    // só uma sabe, ou as duas dizem o mesmo
    expect(two({ price: 5990 }, { price: null }, kind)).toBe("a+b");
    expect(two({ price: 5990 }, { price: 5990 }, kind)).toBe("a+b");
    expect(two({ name: "Blusa preta" }, { name: "Blusa longa rosa" }, kind)).toBe("a+b");
  });
  it("o preço da etiqueta conta para a peça inteira: preta e branca com etiquetas diferentes", () => {
    const tag = { name: null, color: null, extra: true };
    const r = run(list("a", "ta", "b", "tb"), [read("a"), read("ta", { ...tag, same: "a", price: 5990 }), read("b", { otherColor: "a", color: "branco" }), read("tb", { ...tag, same: "b", price: 18990 })]);
    expect(shape(r.pieces)).toBe("a+ta b+tb");
    expect(r.pieces.map((p) => toInput(p, common).price)).toEqual([5990, 18990]);
  });
  it("uma ligação recusada não leva as outras junto", () => {
    const r = run(list("a", "b", "c", "d"), [read("a", { name: "Vestido" }), read("b", { name: "Bolsa", same: "a" }), read("c", { name: "Bolsa", same: "b" }), read("d", { name: "Vestido", same: "a" })]);
    expect(shape(r.pieces)).toBe("a+d b+c");
  });
});

describe("a foto lida de novo no outro lote", () => {
  it("completa a leitura que veio vazia: a etiqueta não vira a principal, e o preço dela vale", () => {
    const tag = { name: null, section: null, color: null, extra: true };
    const first = noteReadings(list("tag", "a"), [read("tag", tag)]);
    const again = [read("tag", { ...tag, price: 12990 }), read("a", { same: "tag" })];
    const r = joinPieces(noteReadings(first, again), linksOf(again));
    expect(shape(r.pieces)).toBe("a+tag");
    expect(toInput(r.pieces[0], common)).toMatchObject({ imageUrl: url("a"), price: 12990 });
    // vazia de novo: não apaga o que já se sabia
    expect(noteReadings(first, [read("tag", { ...tag, extra: false })])[0].ai).toEqual({ extra: true });
  });
  it("agora deu para ver a peça: vale só a leitura nova, sem o que sobrou do palpite", () => {
    const first = noteReadings(list("a", "b"), [read("a", { name: null, section: "Vestidos", color: "azul", extra: true })]);
    const again = [read("a", { color: null }), read("b", { same: "a" })];
    expect(noteReadings(first, again)[0].ai).toEqual({ name: "Blusa longa preta", section: "Blusas" });
    expect(shape(joinPieces(noteReadings(first, again), linksOf(again)).pieces)).toBe("a+b");
  });
});

describe("mesmo modelo em outra cor", () => {
  const readings = [read("a", { name: "Blusa preta" }), read("b", { same: "a" }), read("c", { otherColor: "a", color: "vinho", name: "Blusa vinho" }), read("d", { same: "c", otherColor: "a", color: null, extra: true })];
  it("uma peça com as cores, 1 de cada tamanho em cada cor, cada foto com a sua, e o nome sem a cor", () => {
    const r = run(list("a", "b", "c", "d"), readings);
    expect([shape(r.pieces), joinedText(r)]).toEqual(["a+b+c+d", "Juntei 4 fotos em 1 peça."]);
    const [p] = r.pieces;
    expect([p.colors, shotsOf(p).map((s) => s.c)]).toEqual([[{ id: "cor_preto", name: "Preto" }, { id: "cor_vinho", name: "Vinho" }], ["cor_preto", "cor_preto", "cor_vinho", "cor_vinho"]]);
    expect(nameOf(p, common)).toBe("Blusa");
    const sent = toInput(p, common);
    // a cor da principal não vai nas outras: tocar em "Preto" na loja leva à principal, e não às costas nem à etiqueta
    expect(sent.photos?.map((x) => x.c)).toEqual([undefined, "cor_vinho", "cor_vinho"]);
    const at = (c: string) => photoOfColor(sent.photos!, c, sent.colors.map((x) => x.id));
    expect([at("cor_preto"), at("cor_vinho")]).toEqual([0, 2]);
    const swapped = toInput(makeMain(p, "c"), common);
    expect([swapped.imageUrl, photoOfColor(swapped.photos!, "cor_vinho", ["cor_preto", "cor_vinho"])]).toEqual([url("c"), 0]);
    expect(sent.variants.map((v) => v.q)).toEqual([1, 1, 1, 1]);
    // sem tamanho ainda: as cores esperam
    expect(gridOf(p, blankCommon())).toMatchObject({ sizes: [], colors: p.colors });
  });
  it("os ids são os dos botões de cor", () => {
    expect(["rosa", "azul", "colorido", "azul-marinho", "lilás"].map((w) => colorOf(w))).toEqual([
      { id: "cor_rosa", name: "Rosa" }, { id: "cor_azul", name: "Azul" }, { id: "cor_estampado", name: "Estampado" }, { id: "cor_azul_marinho", name: "Azul-marinho" }, { id: "cor_lilas", name: "Lilás" },
    ]);
    expect(colorOf(undefined)).toBeNull();
  });
  it("cor que não deu para ler, ou repetida, não entra", () => {
    const with3 = (color: string | null) => shape(run(list("a", "b", "c"), [read("a"), read("b", { otherColor: "a", color }), read("c", { otherColor: "a", color: "rosa" })]).pieces);
    expect(with3(null)).toBe("a+c b");
    expect(with3("preto")).toBe("a+c b");
  });
  it("outra foto de uma das cores chega depois e leva a cor dela", () => {
    const one = run(list("a", "c", "e"), [read("a"), read("c", { otherColor: "a", color: "rosa" })]);
    const two = run(one.pieces, [read("e", { same: "c", color: null })]);
    expect([shape(two.pieces), shotsOf(two.pieces[0]).map((s) => s.c), two.pieces[0].colors?.length]).toEqual(["a+c+e", ["cor_preto", "cor_rosa", "cor_rosa"], 2]);
  });
});

describe("separar e desfazer", () => {
  const readings = [read("a", { extra: true }), read("b", { same: "a" }), read("x"), read("c", { otherColor: "a", color: "rosa", name: "Blusa rosa" })];
  const before = list("a", "b", "x", "c");
  it("desfazer devolve cada foto ao seu lugar, e ele não junta de novo", () => {
    const r = run(before, readings);
    expect(shape(r.pieces)).toBe("b+a+c x");
    const back = undoJoin(r.pieces, r.keys, before.map((p) => p.key));
    expect(back.map((p) => p.key)).toEqual(["a", "b", "x", "c"]);
    expect(back[3]).toEqual({ key: "c", url: url("c"), ai: { name: "Blusa rosa", section: "Blusas", color: "rosa" }, mine: true });
    expect(back.some((p) => p.colors || p.c || p.more)).toBe(false);
    expect(run(back, readings).keys).toEqual([]);
  });
  it("desfazer depois de publicar a junta, ou com fotos novas na lista", () => {
    const r = run(before, readings);
    const now = [...r.pieces.filter((p) => p.key !== "b"), ...list("n")];
    expect(shape(undoJoin(now, r.keys, before.map((p) => p.key)))).toBe("x n");
  });
  it("o que a pessoa escreveu e a foto que ela pôs ficam na primeira", () => {
    const [p] = run(before, readings).pieces;
    const own = addColor(gridOf(p, common), { id: "cor_verde", name: "Verde" });
    const mine = addShots(editPiece(p, { price: "70", own }), [{ key: "n", url: url("n") }]);
    const [stay, ...rest] = separate(mine);
    expect([shape([stay]), stay.price, stay.own?.colors.map((c) => c.id)]).toEqual(["b+n", "70", ["cor_preto", "cor_verde"]]);
    expect([shape(rest), rest.some((x) => x.price)]).toEqual(["a c", false]);
    // sem outra cor, a quantidade volta a ser da peça
    expect(separate(editPiece(p, { own: gridOf(p, common) }))[0].own).toEqual({ sizes: common.sizes, colors: [], q: { "tam_p|": 1, "tam_m|": 1 } });
  });
  it("a cor da principal já não estava na peça: ela não fica com a quantidade da outra cor", () => {
    const [p] = run(before, readings).pieces;
    const own = setQty(dropColor(gridOf(p, common), "cor_preto"), common.sizes[0], "cor_rosa", 5);
    const [stay] = separate(editPiece(p, { own }));
    expect([stay.key, stay.own]).toEqual(["b", undefined]);
    // sem nenhuma cor, a quantidade já era da peça
    const plain = setQty(dropColor(own, "cor_rosa"), common.sizes[0], "", 4);
    expect(separate(editPiece(p, { own: plain }))[0].own).toEqual(plain);
  });
  it("com a principal trocada, nenhuma chave se repete", () => {
    const [p] = run(before, readings).pieces;
    const swapped = makeMain(p, "c");
    expect([swapped.key, shape([swapped]), swapped.url, swapped.c, swapped.mine]).toEqual(["b", "c+b+a", url("c"), "cor_rosa", true]);
    const parts = separate(swapped);
    expect([parts.map((x) => x.key), shape(parts)]).toEqual([["b", "c", "a"], "c b a"]);
  });
});

describe("trocar e tirar fotos", () => {
  it("tirar a principal: entra a que mostra a peça, com a mesma chave", () => {
    const p: Piece = { key: "a", url: url("a"), more: [{ key: "t", url: url("t"), ai: { extra: true }, joined: true }, { key: "s", url: null }, { key: "b", url: url("b"), joined: true }] };
    const next = removeShot(p, "a");
    expect([next.key, shape([next]), next.mine]).toEqual(["a", "b+t+s", true]);
    // a única não sai
    expect(removeShot(list("a")[0], "a")).toEqual(list("a")[0]);
    expect(removeShot(p, "nada")).toBe(p);
  });
  it("a cor que veio com a foto sai com ela", () => {
    const [p] = run(list("a", "b", "c"), [read("a"), read("b", { otherColor: "a", color: "rosa" }), read("c", { otherColor: "a", color: "azul" })]).pieces;
    const two = removeShot(p, "c");
    expect(two.colors?.map((c) => c.id)).toEqual(["cor_preto", "cor_rosa"]);
    const one = removeShot(two, "b");
    expect([one.colors, one.c, one.more]).toEqual([undefined, undefined, undefined]);
  });
  it("até 5 além da principal, e a linha mostra o envio de todas", () => {
    const p = addShots(list("a")[0], Array.from({ length: 7 }, (_, i) => ({ key: `n${i}`, url: null })));
    expect(p.more).toHaveLength(5);
    const photos = { a: { thumb: "t" }, n0: { busy: true }, n1: { error: "Sem internet." } };
    expect(photoOf(p, photos)).toEqual({ thumb: "t", busy: true, error: "Sem internet.", blocked: undefined });
    expect(unsent(p, photos).map((s) => s.key)).toEqual(["n1", "n2", "n3", "n4"]);
  });
});
