import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DeliveryZonesEditor, zonesNote } from "@/components/painel/delivery-zones";
import { deliveryFieldsOnSave } from "@/lib/store-delivery";

const form = { deliveryFee: 500, deliveryTimeMin: 30, deliveryTimeMax: 45 };
const centro = [{ neighborhood: "Centro", fee: 400 }];

describe("“Só entrego nos bairros com taxa”: a tela só promete o que é salvo", () => {
  it("marcada sem nenhum bairro com taxa: a loja continua entregando em todos, e a tela diz isso", () => {
    expect(deliveryFieldsOnSave(true, form, [], true).deliveryZonesOnly).toBe(false);
    const note = zonesNote(true, 0, "5,00");
    expect(note.others).toBe("Os outros bairros pagam a taxa padrão (R$ 5,00).");
    expect(note.warning).toBe("Coloque pelo menos um bairro com taxa. Sem isso, a loja continua entregando em todos.");
  });

  it("com um bairro com taxa: os outros ficam sem entrega, sem aviso", () => {
    expect(deliveryFieldsOnSave(true, form, centro, true).deliveryZonesOnly).toBe(true);
    expect(zonesNote(true, 1, "5,00")).toEqual({ others: "Nos outros bairros a loja não entrega.", warning: null });
  });

  it("desmarcada: taxa padrão nos outros, com o valor quando ele existe", () => {
    expect(zonesNote(false, 0, " ")).toEqual({ others: "Os outros bairros pagam a taxa padrão.", warning: null });
    expect(zonesNote(false, 3, " 6,50 ")).toEqual({ others: "Os outros bairros pagam a taxa padrão (R$ 6,50).", warning: null });
  });

  it("o editor mostra os dois textos", () => {
    const html = renderToStaticMarkup(
      createElement(DeliveryZonesEditor, { neighborhoods: ["Centro", "Vila Nova"], zones: centro, only: true, defaultFee: "5,00", onChange: () => {} }),
    );
    expect(html).toContain("Nos outros bairros a loja não entrega.");
    const src = readFileSync("src/components/painel/delivery-zones.tsx", "utf8");
    expect(src.includes("zonesNote(only, zones.length, defaultFee)")).toBe(true);
    expect(/\{note\.warning && \(\s*<p[^>]*role="status"/.test(src)).toBe(true);
  });
});
