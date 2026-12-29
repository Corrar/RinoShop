/** Produtos › Conferir: o cartão de cada item, o "fica assim" ao vivo, o aviso da lista e a mensagem do admin. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }) }));
vi.mock("@/app/painel/produtos/check-actions", () => ({ applyItemFix: vi.fn(), undoItemFix: vi.fn(), keepItem: vi.fn(), checkMenu: vi.fn() }));

import { ItemCheckBoard } from "@/components/painel/item-check/board";
import { ItemCheckNotice } from "@/components/painel/item-check/notice";
import { answeredLook } from "@/lib/item-check/live";
import { checkRules } from "@/lib/item-check/rules";
import { completeFix, draftOf, itemLook, lookAfter, type ItemRow, type ItemWrong } from "@/lib/item-check/types";
import { itemsMessage } from "@/lib/store-readiness";

const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("\u00a0", " ").replaceAll("&amp;", "&");
const view = (row: ItemRow) => {
  const draft = draftOf(row, "food");
  const verdict = checkRules(draft).verdict as ItemWrong;
  expect(verdict.ok).toBe(false);
  return { id: row.name, name: row.name, imageUrl: null, digest: "d", verdict, before: itemLook(draft), after: lookAfter(draft, verdict.fix), loses: null };
};
const slice = view({ name: "Fatias de bolo", description: "Bolos de vários sabores", price: 2300, priceType: "QUOTE", options: [], questions: [{ id: "q1", label: "Qual é o tema?", kind: "text", required: false }] });
const sweets = view({ name: "Brigadeiros", description: "No cento, você escolhe até 3 sabores\nPedido mínimo de 25 unidades", price: 0, priceType: "QUOTE", options: [] });
const board = (over: object = {}) => renderToStaticMarkup(createElement(ItemCheckBoard, { items: [slice, sweets], pending: 0, word: "cardápio", category: { slug: "lanches" }, serviceKind: null, ...over }));

describe("o depois acompanha o que a loja digita", () => {
  const live = (v: typeof slice, answers = {}) => answeredLook(v.after, v.verdict, answers);
  const flat = (s: string) => s.replaceAll("\u00a0", " ");

  it("fatia: o preço que já estava escrito aparece, e a lista entra com a vírgula", () => {
    expect(slice.after.price).toBe("");
    expect(flat(live(slice).price)).toBe("R$ 23,00");
    expect(live(slice).choices).toEqual([{ title: "Sabor", names: [], max: 1 }]);
    expect(live(slice, { flavors: "Chocolate, ninho, chocolate" }).choices[0].names).toEqual(["Chocolate", "ninho"]);
    expect(flat(live(slice, { price: "12,5" }).price)).toBe("R$ 12,50");
    // apagou: volta a faltar, e não vira "Grátis"
    expect(live(slice, { price: "" }).price).toBe("");
  });

  it("brigadeiro: o preço de cada quantidade, e a que a loja não vende some", () => {
    const now = live(sweets, { "pack:25": "30", "pack:100": "110", flavors: "ao leite, coco, limão, café" });
    expect(now.packs.map((p) => [p.name, flat(p.price)])).toEqual([["25 unidades", "R$ 30,00"], ["Cento", "R$ 110,00"]]);
    expect(flat(now.price)).toMatch(/^a partir de R\$ 30,00/);
    expect(now.choices[0]).toMatchObject({ max: 3, names: ["ao leite", "coco", "limão", "café"] });
    expect(live(sweets, { "pack:50": "60" }).packs.map((p) => p.name)).toContain("Meio cento");
  });

  it("tamanho com preço: cada um aparece com o dele", () => {
    const juice = view({ name: "Suco natural", description: "300 ml R$ 8,00 / 500 ml R$ 12,00", price: 800, options: [] });
    expect(live(juice).choices[0].names.map(flat)).toEqual(["300 ml · R$ 8,00", "500 ml · R$ 12,00"]);
  });

  it("igual ao que o servidor grava", () => {
    for (const [v, answers] of [[slice, { flavors: "a, b" }], [sweets, { "pack:25": "30", "pack:100": "110", flavors: "a, b, c, d" }]] as const) {
      const done = completeFix(v.verdict.fix, v.verdict.asks, answers);
      expect(done.ok && live(v, answers).packs.length).toBe(done.ok && (done.fix.packs?.length ?? 0));
      expect(done.ok && live(v, answers).choices[0].names).toEqual(done.ok && done.fix.flavors!.items.map((i) => i.name));
    }
  });
});

describe("página", () => {
  it("cada item: motivo, hoje e depois, só as perguntas que faltam e os dois botões", () => {
    const html = board();
    const t = text(html);
    for (const s of ["Fatias de bolo", slice.verdict.reason, "Hoje", "Fica assim", "Qual é o tema?", "Quais são os sabores?", "R$ 23,00 é o preço de uma fatia?", "Arrumar", "Está certo assim"]) expect(t, s).toContain(s);
    expect(html).toContain('value="23,00"');
    expect(t).toContain("Qual é o preço de 25 unidades?");
    expect(html).toMatch(/href="\/painel\/produtos\/Fatias de bolo"/);
    expect(t).not.toContain("Tudo certo por aqui");
    // sem nada para a IA olhar, não oferece um botão que não faria nada
    expect(t).not.toContain("Conferir o cardápio todo");
  });

  it("falta olhar: o botão do cardápio todo, com a palavra da loja", () => {
    expect(text(board({ pending: 12 }))).toMatch(/Conferir o cardápio todo/);
    expect(text(board({ pending: 12 }))).toContain("12 itens");
    expect(text(board({ pending: 1, word: "catálogo" }))).toMatch(/Conferir o catálogo todo/);
    // ainda falta olhar: não diz que está tudo certo
    expect(text(board({ items: [], pending: 3 }))).not.toContain("Tudo certo por aqui");
  });

  it("nada a conferir: tudo certo", () => {
    expect(text(board({ items: [] }))).toContain("Tudo certo por aqui");
  });
});

describe("aviso em Produtos", () => {
  const notice = (count: number, pending = 0) => renderToStaticMarkup(createElement(ItemCheckNotice, { count, pending }));
  it("some quando não há nada", () => expect(notice(0)).toBe(""));
  it("conta e leva a Conferir", () => {
    expect(text(notice(2))).toContain("2 itens podem ficar melhores");
    expect(text(notice(1))).toContain("1 item pode ficar melhor");
    expect(notice(2)).toContain('href="/painel/produtos/conferir"');
    expect(text(notice(2))).toContain("Conferir");
  });
  it("só falta olhar: não diz que há algo a melhorar", () => {
    expect(text(notice(0, 4))).toContain("4 itens");
    expect(text(notice(0, 4))).not.toContain("melhor");
  });
});

describe("mensagem do admin para a loja", () => {
  it("ensina o caminho, sem culpar, sem travessão e com o link", () => {
    const m = itemsMessage("Loja Exemplo", 2, "https://exemplo.test");
    expect(m).toContain("Oi, Loja Exemplo!");
    expect(m).toContain("2 itens");
    expect(m).toContain("Painel › Produtos › Conferir");
    expect(m).toContain("https://exemplo.test/painel/produtos/conferir");
    expect(m).not.toMatch(/errad|erro|—|–/i);
    expect(itemsMessage("Loja", 1, "x")).toMatch(/1 item .*pode ficar/);
  });
});
