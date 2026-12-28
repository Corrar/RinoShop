/**
 * O que a sacola mostra quando o servidor confirma o pedido. No reenvio (a primeira resposta se perdeu) ele
 * devolve o pedido que já existia, e a loja pode já ter aceitado, concluído ou cancelado: "Pedido enviado!"
 * com a sacola vazia deixaria o cliente esperando um pedido que ninguém vai preparar.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { placedOutcome } from "@/components/site/cart/placed-outcome";
import { PlacedView, type Placed } from "@/components/site/cart/placed-view";

vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ({ store: { id: "s1", name: "Loja X", kind: "food", source: "DIRECT" }, closeCart: () => undefined }) }));

const at = (status?: "ACCEPTED" | "READY" | "COMPLETED" | "CANCELLED", changed = false) => placedOutcome({ status, changed, storeName: "Loja X", number: "#12" });

describe("placedOutcome", () => {
  it("pedido novo: enviado, WhatsApp aberto e sacola limpa", () => {
    expect(at()).toMatchObject({ title: "Pedido enviado!", lead: "Loja X já recebeu", notice: null, live: true, waiting: true, keepBag: false, openWhatsApp: true });
    expect(at().toast).toBe("Pedido #12 enviado! Loja X já recebeu.");
  });

  it("já tinha chegado e a sacola mudou: a sacola fica e o WhatsApp não abre com os itens novos", () => {
    const o = at(undefined, true);
    expect(o).toMatchObject({ title: "Pedido enviado!", live: true, waiting: true, keepBag: true, openWhatsApp: false });
    expect(o.notice).toContain("sem as mudanças que você fez depois");
    expect(o.notice).toContain("cancele esse e envie de novo");
    expect(o.toast).toBe("Loja X já tinha recebido o pedido #12. Confira como ele ficou.");
  });

  it("cancelado: não diz que foi enviado, guarda a sacola e não abre o WhatsApp", () => {
    for (const o of [at("CANCELLED"), at("CANCELLED", true)]) {
      expect(o).toMatchObject({ title: "Pedido cancelado", live: false, waiting: false, keepBag: true, openWhatsApp: false });
      expect(o.notice).toContain("sua sacola continua aqui");
      expect(o.toast).toContain("foi cancelado");
      // o cliente pode ter cancelado pelo link do pedido: a tela não sabe quem foi
      expect(JSON.stringify(o)).not.toMatch(/enviado!|já recebeu|pela loja/);
    }
  });

  it("concluído: também não é um pedido novo", () => {
    const o = at("COMPLETED");
    expect(o).toMatchObject({ title: "Pedido concluído", live: false, waiting: false, keepBag: true, openWhatsApp: false });
    expect(o.toast).toContain("foi concluído");
    expect(JSON.stringify(o)).not.toMatch(/enviado!|já recebeu/);
  });

  it("já aceito: com a mesma sacola, está tudo certo; com ela mudada, fica guardada e só a loja muda o pedido", () => {
    for (const status of ["ACCEPTED", "READY"] as const) {
      expect(at(status)).toMatchObject({ title: "Pedido aceito", lead: "Loja X já aceitou", live: true, waiting: false, keepBag: false, openWhatsApp: false });
      const changed = at(status, true);
      expect(changed).toMatchObject({ lead: "Loja X já aceitou", live: true, waiting: false, keepBag: true, openWhatsApp: false });
      expect(changed.notice).toContain("fale com a loja");
      // depois do aceite o cliente não cancela mais sozinho
      expect(changed.notice).not.toContain("cancele");
    }
  });
});

describe("horário marcado que confirma sozinho", () => {
  const booked = (o: object) => placedOutcome({ storeName: "Studio Exemplo", number: "#12", when: "amanhã, às 15:00 · com Ana", ...o });
  it("nasceu confirmado: diz o dia e a hora, limpa a sacola e não chama a loja no WhatsApp", () => {
    const o = booked({ auto: true });
    expect(o).toMatchObject({ title: "Horário confirmado!", lead: "Amanhã, às 15:00 · com Ana", notice: null, live: true, waiting: false, keepBag: false, openWhatsApp: false });
    expect(o.toast).toBe("Horário confirmado: amanhã, às 15:00 · com Ana. Studio Exemplo já recebeu.");
  });
  it("reenvio do mesmo pedido: continua confirmado e explica que já tinha chegado", () => {
    const o = booked({ status: "ACCEPTED" });
    expect(o).toMatchObject({ title: "Horário confirmado!", lead: "Amanhã, às 15:00 · com Ana", keepBag: false });
    expect(o.notice).toContain("Não precisa enviar de novo");
  });
  it("a sacola mudou depois: a hora da tela pode não ser a do pedido", () => {
    const o = booked({ status: "ACCEPTED", changed: true });
    expect(o.title).toBe("Pedido aceito");
    expect(JSON.stringify(o)).not.toContain("15:00");
  });
  it("esperando a loja: segue como todo pedido", () => {
    expect(booked({})).toMatchObject({ title: "Pedido enviado!", waiting: true, openWhatsApp: true });
  });
});

describe("tela do pedido", () => {
  const show = (placed: Partial<Placed>, back = false) =>
    renderToStaticMarkup(createElement(PlacedView, { titleId: "t", placed: { number: 12, href: "/pedido/p1?t=x", whatsapp: null, ...placed }, ...(back ? { onBack: () => undefined } : {}) }));

  it("cancelado: título verdadeiro, volta para a sacola e nada de 'assim que a loja aceitar' nem convite", () => {
    const h = show({ outcome: at("CANCELLED"), guest: { id: "p1", token: "x" } }, true);
    expect(h).toContain("Pedido cancelado");
    expect(h).toContain("Voltar para a sacola");
    expect(h).toContain('href="/pedido/p1?t=x"');
    expect(h).not.toMatch(/Pedido enviado|já recebeu|Assim que a loja aceitar|\/cadastro|WhatsApp/);
  });

  it("horário confirmado: diz até quando muda, sem falar em esperar a loja", () => {
    const h = show({
      outcome: placedOutcome({ auto: true, when: "amanhã, às 15:00", storeName: "Loja X", number: "#12" }),
      booked: { note: "Dá para remarcar ou cancelar pelo app até amanhã, às 03:00.", reminder: "Lembramos 2 horas antes." },
    });
    expect(h).toContain("Horário confirmado!");
    expect(h).toContain("até amanhã, às 03:00");
    expect(h).toContain("Ver meu horário");
    expect(h).not.toMatch(/Assim que a loja|WhatsApp|combinar o atendimento/);
  });

  it("aceito: acompanha por aqui, sem esperar um aceite que já veio", () => {
    const h = show({ outcome: at("ACCEPTED") }, true);
    expect(h).toContain("Loja X já aceitou");
    expect(h).toContain("Acompanhar pedido");
    expect(h).not.toMatch(/Assim que a loja aceitar|Voltar para a sacola/);
  });
});
