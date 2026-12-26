import { describe, expect, it } from "vitest";
import { menuFromDraft, menuToDraft } from "@/lib/menu-draft";
import { addSection, moveItems, renameSection } from "@/lib/menu-order";

type Item = { id: string; name: string };
type Group = { section: string; items: Item[] };
const g = (section: string, ...ids: string[]): Group => ({ section, items: ids.map((id) => ({ id, name: `Produto ${id}` })) });
const shape = (groups: Group[]) => groups.map((x) => [x.section, x.items.map((i) => i.id)]);
const banco = [g("Lanches", "a", "b"), g("Bebidas", "c", "d")];

describe("rascunho do organizar cardápio", () => {
  it("volta a ordem, a seção renomeada, o produto que mudou de seção e a seção nova ainda vazia", () => {
    let tela = renameSection(banco, "Bebidas", "Drinks");
    tela = moveItems(tela, ["b"], "Drinks");
    tela = addSection(tela, "Sobremesas", "start");
    const guardado = JSON.parse(JSON.stringify(menuToDraft(tela))) as ReturnType<typeof menuToDraft>;
    expect(shape(menuFromDraft(banco, guardado))).toEqual([
      ["Sobremesas", []],
      ["Lanches", ["a"]],
      ["Drinks", ["c", "d", "b"]],
    ]);
  });

  it("nome, foto e situação do produto vêm do banco, não do rascunho", () => {
    const antes = menuToDraft(banco);
    const agora = [{ section: "Lanches", items: [{ id: "a", name: "X-Salada novo" }, banco[0].items[1]] }, banco[1]];
    expect(menuFromDraft(agora, antes)[0].items[0].name).toBe("X-Salada novo");
    expect(JSON.stringify(antes)).not.toContain("Produto");
  });

  it("tela sem mudança: o rascunho é igual aos dados de origem", () => {
    expect(shape(menuFromDraft(banco, menuToDraft(banco)))).toEqual(shape(banco));
  });
});
