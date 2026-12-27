/** Adicionais no cadastro do item: o que a tela guarda e o que manda (components/painel/addon-draft.ts). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProductOptionsEditor } from "@/components/painel/product-options";
import { blankGroup, editable, filledGroups, fromPreset, groupInput, itemGroups, loosen, moveGroup, serialize, settle, toDraft, toggleLink, type LibraryGroup } from "@/components/painel/addon-draft";
import { copyOf } from "@/lib/addons";
import { parseOptionGroups, type OptionGroup } from "@/lib/cart";

const lib = (over: Partial<LibraryGroup> = {}): LibraryGroup => ({
  id: "loja1", name: "Adicionais", min: 0, max: 20, rev: 3, productIds: ["p1", "p2"], choices: [{ id: "bacon", name: "Bacon", price: 600 }, { id: "ovo", name: "Ovo", price: 200, off: true }], ...over,
});
const own: OptionGroup = { id: "g1", name: "Molhos", min: 2, max: 3, choices: [{ id: "a", name: "Barbecue", price: 150, minutes: 15 }, { id: "b", name: "Mostarda", price: 0, off: true }, { id: "c", name: "Alho", price: 0, was: "velho" }, { id: "d", name: "Verde", price: 0 }] };
const saved = [own, copyOf(lib())];
const again = (groups: readonly OptionGroup[], library: LibraryGroup[] = []) => filledGroups(serialize(toDraft(itemGroups(groups), groups)), groups, library);

describe("abrir e salvar sem mexer", () => {
  it("devolve o mesmo: regra, minutos, acabou, id antigo e ligação", () => {
    expect(again(saved, [lib()])).toEqual(parseOptionGroups(saved));
    for (const [min, max] of [[0, 1], [1, 1], [0, 2], [0, 4], [1, 4], [2, 2], [4, 4]]) {
      const g = { ...own, min, max };
      expect(again([g]), `${min}-${max}`).toEqual([g]);
    }
  });
  it("a chave Tem/Acabou só vai quando a pessoa mexeu nela", () => {
    const draft = toDraft(itemGroups(saved), saved);
    expect(JSON.stringify(serialize(draft))).not.toContain('"off"');
    draft[0].choices[1].off = false;
    expect(filledGroups(serialize(draft), saved, [lib()])[0].choices[1].off).toBeUndefined();
  });
  it("do grupo da loja vai só a ligação: preço mudado na loja não estraga o rascunho", () => {
    expect(itemGroups(saved)[1]).toEqual({ id: "loja1", lib: "loja1" });
    expect(filledGroups(itemGroups(saved), saved, [lib({ choices: [{ id: "bacon", name: "Bacon", price: 900 }] })])[1].choices).toEqual([{ id: "bacon", name: "Bacon", price: 900 }]);
  });
});

describe("marcar, soltar e ordenar", () => {
  const draft = toDraft(itemGroups(saved), saved);
  it("desmarcar tira; marcar de novo volta para o mesmo lugar", () => {
    const off = toggleLink([draft[1], draft[0]], "loja1", false);
    expect(serialize(off).map((g) => g.id)).toEqual(["g1"]);
    expect(serialize(toggleLink(off, "loja1", true)).map((g) => g.id)).toEqual(["loja1", "g1"]);
  });
  it("Mudar só neste manda lib null com os mesmos ids; marcar de novo troca a cópia pela da loja", () => {
    const loose = loosen(draft, { ...editable(lib()), name: "Extras" });
    const sent = serialize(loose);
    expect(sent[1]).toMatchObject({ id: "loja1", lib: null, name: "Extras" });
    const real = filledGroups(sent, saved, [lib()])[1];
    expect(real).toMatchObject({ id: "loja1", name: "Extras", choices: [{ id: "bacon" }, { id: "ovo", off: true }] });
    expect(real.lib).toBeUndefined();
    // o rascunho volta igual depois de recarregar
    expect(filledGroups(serialize(toDraft(sent, saved)), saved, [lib()])[1]).toEqual(real);
    expect(serialize(toggleLink(loose, "loja1", true))[1]).toEqual({ id: "loja1", lib: "loja1" });
  });
  it("trocar a lista só do item pela da loja: fica uma só, no mesmo lugar", () => {
    const twin = { ...own, id: "meu", name: "adicionais" };
    const mine = toDraft(itemGroups([twin, own]), [twin, own]);
    expect(serialize(toggleLink(mine, "loja1", true, "meu")).map((g) => g.id)).toEqual(["loja1", "g1"]);
    // já tinha sido marcado e desmarcado antes
    const seen = toggleLink(toggleLink(mine, "loja1", true), "loja1", false);
    expect(serialize(toggleLink(seen, "loja1", true, "meu")).map((g) => g.id)).toEqual(["loja1", "g1"]);
  });
  it("a ordem pula o que está desmarcado", () => {
    const third = blankGroup(false);
    const list = [draft[0], { ...draft[1], out: true as const }, third];
    expect(serialize(moveGroup(list, third.id, -1)).map((g) => g.id)).toEqual([third.id, "g1"]);
    expect(moveGroup(list, "g1", -1)).toEqual(list);
  });
  it("grupo apagado da loja sai; se sobrou a cópia no item, ela fica", () => {
    const link = [{ id: "loja1", lib: "loja1" }];
    expect(settle(link, [], [])).toEqual([]);
    const left = [{ ...copyOf(lib()), lib: undefined }];
    expect(filledGroups(link, left, [])[0]).toMatchObject({ id: "loja1", name: "Adicionais" });
  });
});

describe("grupo novo", () => {
  it("quantos quiser continua sendo quando entra mais uma opção; guardar para outros vai como share", () => {
    const g = fromPreset({ label: "Adicionais", min: 0, max: 3, choices: ["Bacon", "Cheddar", "Ovo"] }, true);
    expect(g.max).toBe(20);
    expect(serialize([g])[0]).toMatchObject({ share: true, name: "Adicionais" });
    expect(groupInput(g).choices).toHaveLength(3);
  });
  it("preço que não dá para ler não vira grátis", () => {
    const g = { ...blankGroup(false), name: "X", choices: [{ id: "a", name: "A", price: "1,2,3", minutes: 0 }] };
    expect(JSON.parse(JSON.stringify(serialize([g])))[0].choices[0].price).toBeNull();
  });
});

describe("tela", () => {
  const html = (over: object = {}) => renderToStaticMarkup(createElement(ProductOptionsEditor, { initial: itemGroups(saved), saved, library: [lib(), lib({ id: "loja2", name: "Borda", choices: [{ id: "x", name: "Cheddar", price: 500 }] })], productId: "p1", presets: [{ label: "Adicionais", min: 0, max: 3, choices: ["Bacon"] }, { label: "Tamanho", min: 1, max: 1, choices: ["P"] }], ...over }));
  it("grupos da loja são caixas de marcar; o do item fica embaixo; modelo com nome repetido não aparece", () => {
    const h = html();
    expect(h.match(/type="checkbox"/g)).toHaveLength(2);
    expect(h.match(/type="checkbox" class="sr-only" checked=""|checked=""/g)).toHaveLength(1);
    for (const t of ["Da sua loja", "Escolha quantos quiser · 2 opções", "Acabou: Ovo", "Só deste item", "Acabou: Mostarda", "Criar novo", "+ Tamanho", "Ordem em que o cliente vê"]) expect(h, t).toContain(t);
    expect(h).not.toContain("+ Adicionais");
  });
  it("com 8 grupos: não deixa pôr outro e diz por quê", () => {
    const eight = Array.from({ length: 8 }, (_, i) => ({ ...own, id: `g${i}`, choices: own.choices.map((c) => ({ ...c, id: `${c.id}${i}` })) }));
    const h = html({ initial: eight, saved: eight });
    expect(h).toContain("que é o máximo");
    expect(h).not.toContain("Criar novo");
    expect(h.match(/disabled=""[^>]*class="sr-only"|class="sr-only"[^>]*disabled=""/g)).toHaveLength(2);
  });
});
