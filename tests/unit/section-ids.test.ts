/** Duas seções da loja com nomes parecidos não podem dividir o mesmo endereço na página: a aba da segunda levava à primeira. */
import { describe, expect, it, vi } from "vitest";
import { sectionIds } from "@/lib/section-ids";
import { groupMenu } from "@/components/site/store/menu";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {}, push() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

describe("endereço de cada seção", () => {
  it("nomes que viram o mesmo endereço ganham um número; o primeiro fica como estava", () => {
    expect(sectionIds(["Pizzas", "pizzas", "Bebidas", "Pizzas!"], "sec-")).toEqual(["sec-pizzas", "sec-pizzas-2", "sec-bebidas", "sec-pizzas-3"]);
  });
  it("o número não bate com outra seção que já se chama assim", () => {
    const ids = sectionIds(["Combo", "Combo 2", "combo"], "sec-");
    expect(new Set(ids).size).toBe(3);
    expect(ids.slice(0, 2)).toEqual(["sec-combo", "sec-combo-2"]);
  });
  it("nomes só de símbolo não se misturam", () => {
    expect(new Set(sectionIds(["🍕", "🍔", ""], "sec-")).size).toBe(3);
  });
  it("o cardápio da loja usa esses endereços", () => {
    const item = (id: string, section: string) => ({ id, section, name: id, description: "", available: true, featured: false, topRank: null });
    const { sections } = groupMenu([item("a", "Açaí"), item("b", "Acai")] as unknown as Parameters<typeof groupMenu>[0]);
    expect(sections.map((s) => s.id)).toEqual(["sec-acai", "sec-acai-2"]);
  });
});
