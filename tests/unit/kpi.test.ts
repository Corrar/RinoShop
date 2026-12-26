import { Clock } from "lucide-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoreQuality, type QualityItem } from "@/components/painel/store-quality";
import { contactRate, delta } from "@/lib/kpi";

describe("variação contra o período anterior", () => {
  it("nada mudou: sem seta nem cor (antes aparecia um +0% verde)", () => {
    expect(delta(5, 5)).toBeNull();
    expect(delta(0, 0)).toBeNull();
  });
  it("mudança pequena demais, que arredonda para 0%, também não tem lado", () => {
    expect(delta(1000, 1003)).toBeNull();
    expect(delta(1003, 1000)).toBeNull();
  });
  it("subiu, caiu ou começou agora", () => {
    expect(delta(6, 5)).toEqual({ up: true, text: "+20%" });
    expect(delta(4, 5)).toEqual({ up: false, text: "-20%" });
    expect(delta(0, 5)).toEqual({ up: false, text: "-100%" });
    expect(delta(3, 0)).toEqual({ up: true, text: "novo" });
  });
});

describe("taxa de contato", () => {
  it("nunca passa de 100%: numa visita só, a pessoa pode ligar e chamar no WhatsApp", () => {
    expect(contactRate(3, 2)).toBe(1);
    expect(contactRate(1, 4)).toBe(0.25);
  });
  it("sem visitas é zero", () => expect(contactRate(2, 0)).toBe(0));
});

describe("qualidade da vitrine", () => {
  const items = (pending: number): QualityItem[] =>
    [0, 1, 2, 3].map((i) => ({ key: `k${i}`, icon: Clock, label: `Item ${i}`, section: "sobre", done: i >= pending }) as unknown as QualityItem);
  const html = (pending: number) => renderToStaticMarkup(createElement(StoreQuality, { items: items(pending), onOpen: () => undefined }));

  it("um item só: Falta 1 item", () => {
    expect(html(1)).toContain("Falta 1 item pra sua loja chamar mais atenção.");
    expect(html(3)).toContain("Faltam 3 itens pra sua loja chamar mais atenção.");
  });
});
