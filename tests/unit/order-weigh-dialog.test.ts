/** "Quanto pesou?": o cartão de cada item, como a loja vê (telas 9 e 13). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { measureOption, measuredPrice, type ItemMeasure } from "@/lib/measure";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
const { WeighCard } = await import("@/components/painel/order-weigh-dialog");

type Props = Parameters<typeof WeighCard>[0];
const m: ItemMeasure = { unit: "kg", asked: 2000, amount: 2000, rate: 6000, weigh: true };
const item = (options: Props["item"]["options"] = [], name = "Bolo de brigadeiro"): Props["item"] => ({ name, qty: 1, unitPrice: measuredPrice(m.rate, options, m.amount), priceType: "ABOUT", options: [measureOption(m), ...options], measure: m });
const card = (over: Partial<Props>) => renderToStaticMarkup(createElement(WeighCard, { index: 0, item: item(), typed: "2,150", amount: 2150, total: "Total final", seen: null, onType: () => {}, ...over })).replace(/\u00a0/g, " ");
/** só o texto que se lê, sem as marcas */
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

describe("quanto pesou", () => {
  it("item sem escolhas: o pedido, o valor aproximado e o total com o peso digitado", () => {
    const html = card({});
    expect(text(html)).toContain("O cliente pediu 2 kg · R$ 60,00 o kg");
    expect(text(html)).toContain("Quanto pesou?");
    expect(html).toContain('value="2,150"');
    expect(html).toContain('inputMode="decimal"');
    expect(text(html)).toContain("Valor aproximado (2 kg)|R$ 120,00|Total final|R$ 129,00");
  });
  it("com sabor, material e topo: cada parte da conta e o que o cliente viu", () => {
    const options = [
      { id: "s", group: "Sabor", name: "Leitinho com morango", price: 1500, per: true },
      { id: "a", group: "Acabamento", name: "Pasta americana", price: 1500, per: true },
      { id: "t", group: "Quer adicionar?", name: "Topo personalizado", price: 2500 },
    ];
    const t = text(card({ item: item(options, "Bolo de festa"), seen: 20500 }));
    expect(t).toContain("Bolo de festa · 2 kg|Leitinho com morango, Pasta americana, Topo personalizado");
    expect(t).toContain("Leitinho com morango · R$ 75,00 /kg|R$ 161,25|Pasta americana · R$ 15,00 /kg|R$ 32,25|Topo personalizado|R$ 25,00|Total final|R$ 218,50|O cliente viu cerca de R$ 205,00 ao pedir.");
  });
  it("número que não dá para ler: sem total, e o erro diz como escrever", () => {
    expect(text(card({ typed: "", amount: null }))).toContain("Total final|—");
    const html = card({ typed: "2,,1", amount: null, bad: true });
    expect(html).toContain('aria-invalid="true"');
    expect(text(html)).toContain("Escreva o peso em kg, como 2,15.");
  });
});
