/** Loja no ar sem nenhum produto: o convite para falar com ela. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { emptyStoreCopy } from "@/lib/empty-store";
import { EmptyStore } from "@/components/site/store/empty-store";

const WA = "https://wa.me/5518999990000?text=Oi";
const TEL = "tel:+5518999990000";
const base = { storeId: "s1", source: "DIRECT" as const, storeName: "Loja X", kind: "retail" as const, health: false, closed: false, whatsapp: WA, phone: TEL };
const html = (over: Partial<Parameters<typeof EmptyStore>[0]> = {}) => renderToStaticMarkup(createElement(EmptyStore, { ...base, ...over }));

describe("emptyStoreCopy", () => {
  const copy = (kind: "food" | "fashion" | "service" | "retail", channel: "whatsapp" | "phone" | null, health = false) => emptyStoreCopy({ kind, storeName: "Loja X", channel, health });
  it("fala do que a loja vende", () => {
    expect(copy("food", "whatsapp").text).toContain("cardápio");
    expect(copy("retail", "whatsapp").text).toContain("catálogo");
    expect(copy("service", "whatsapp").title).toBe("Peça um orçamento");
    // consulta não é orçamento
    expect(copy("service", "whatsapp", true).title).toBe("Marque seu atendimento");
  });
  it("só promete conversa quando há contato", () => {
    for (const kind of ["food", "fashion", "service", "retail"] as const) {
      const none = copy(kind, null);
      expect(`${none.title} ${none.text}`).not.toMatch(/WhatsApp|[Cc]hame|[Ll]igue|[Pp]eça|sacola/);
      expect(copy(kind, "phone").text).not.toMatch(/WhatsApp|sacola/);
    }
  });
});

describe("EmptyStore", () => {
  it("com WhatsApp: um botão grande, sem o telefone", () => {
    const h = html();
    expect(h).toContain(`href="${WA}"`);
    expect(h).toContain("bg-[#25D366]");
    expect(h).toContain("Chamar no WhatsApp");
    expect(h).not.toContain("tel:");
  });
  it("sem WhatsApp: telefone; sem os dois: só o texto", () => {
    expect(html({ whatsapp: null })).toContain(`href="${TEL}"`);
    expect(html({ whatsapp: null, phone: null })).not.toContain("<a ");
  });
  it("não promete o que não sabemos", () => {
    for (const kind of ["food", "fashion", "service", "retail"] as const) expect(html({ kind, whatsapp: null, phone: null })).not.toMatch(/em breve/i);
  });
  it("loja fechada continua com o botão e avisa da demora", () => {
    const h = html({ closed: true });
    expect(h).toContain(`href="${WA}"`);
    expect(h).toContain("fechada agora");
    expect(html({ closed: true, whatsapp: null, phone: null })).not.toContain("fechada agora");
  });
  it("com orçamento pelo app: ele é o principal e o contato vira a segunda opção", () => {
    const quote = createElement("button", null, "Pedir orçamento");
    const h = html({ kind: "service", quote });
    expect(h).toContain("Peça um orçamento");
    expect(h.indexOf("Pedir orçamento</button>")).toBeLessThan(h.indexOf("Chamar no WhatsApp"));
    expect(h).not.toContain("bg-[#25D366]");
    expect(html({ quote, whatsapp: null })).toContain(`href="${TEL}"`);
  });
  it("com orçamento e sem contato nenhum: não é beco sem saída", () => {
    const quote = createElement("button", null, "Pedir orçamento");
    for (const kind of ["food", "fashion", "service", "retail"] as const) {
      const h = html({ kind, quote, whatsapp: null, phone: null, closed: true });
      expect(h).toContain("Pedir orçamento</button>");
      expect(h).toContain("preço por aqui");
      expect(h).toContain("fechada agora");
      expect(h).not.toMatch(/em breve|WhatsApp|<a /);
    }
  });
});
