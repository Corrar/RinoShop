/** O que a loja lê e manda quando o pedido anda: quem recebe sozinho e a mensagem pronta de quem não recebe. */
import { describe, expect, it } from "vitest";
import type { BoardOrder } from "@/lib/orders";
import { inviteHref, readyHref } from "@/components/painel/order-tell";
import { readyMessage, reachText, tellHref, tellMessage, toldText } from "@/components/painel/order-board-text";

const o = {
  status: "READY" as BoardOrder["status"], number: 7, mode: "PICKUP", customerName: "Ana Souza", customerPhone: "18999990000", trackPath: "/pedido/abc?t=seg%2Bredo",
  leadTimeDays: null as number | null, etaMinutes: null as number | null, acceptedAt: "2026-12-28T15:00:00.000Z", preferredSlot: null as string | null, slotMinutes: null as number | null,
  professionalName: null, cancelReason: null as string | null, tz: "America/Sao_Paulo" as const, reach: null,
};
const say = (over: Partial<typeof o>, service = false) => tellMessage({ ...o, trackPath: "", ...over }, "Doceria", { service });
const HI = "Olá, Ana! Aqui é Doceria. ";

describe("a loja sabe se o cliente recebe sozinho", () => {
  it("no pedido", () => {
    expect(reachText("device")).toBe("Cliente recebe os avisos");
    expect(reachText("whatsapp")).toBe("Cliente recebe os avisos");
    expect(reachText("email")).toBe("Cliente avisado por e-mail");
    expect(reachText(null)).toBe("Cliente sem avisos");
  });
  it("na confirmação de cada passo", () => {
    expect(toldText({ ...o, status: "ACCEPTED" }, "device")).toBe("Pedido #0007 aceito. O cliente foi avisado.");
    expect(toldText({ ...o, mode: "DELIVERY" }, "whatsapp")).toBe("Pedido #0007: saiu para entrega. O cliente foi avisado.");
    expect(toldText(o, "email")).toBe("Pedido #0007: pronto para retirar. O cliente foi avisado por e-mail.");
    expect(toldText({ ...o, mode: "DELIVERY" }, "device", { service: true })).toBe("Pedido #0007: profissional a caminho. O cliente foi avisado.");
    expect(toldText({ ...o, status: "CANCELLED" }, "email")).toBe("Pedido #0007 cancelado. O cliente foi avisado por e-mail.");
    expect(toldText(o, null)).toBe("Pedido #0007: pronto para retirar. O cliente não foi avisado.");
  });
  it("no aceite não sai e-mail: diz quando ele vai", () => {
    expect(toldText({ ...o, status: "ACCEPTED" }, null, { later: true })).toBe("Pedido #0007 aceito. O cliente recebe um e-mail quando ficar pronto.");
    expect(toldText({ ...o, status: "ACCEPTED", mode: "DELIVERY" }, null, { later: true })).toBe("Pedido #0007 aceito. O cliente recebe um e-mail quando sair para entrega.");
    expect(toldText({ ...o, status: "ACCEPTED" }, null, { later: true, service: true })).toBe("Pedido #0007 aceito. O cliente recebe um e-mail quando for a vez dele.");
    expect(toldText({ ...o, status: "ACCEPTED", mode: "DELIVERY" }, null, { later: true, service: true })).toBe("Pedido #0007 aceito. O cliente recebe um e-mail quando o profissional estiver a caminho.");
  });
});

describe("mensagem pronta", () => {
  it("comida e produto: aceito, pronto, saiu para entrega e cancelado", () => {
    expect(say({ status: "ACCEPTED" })).toBe(`${HI}Seu pedido #0007 foi aceito e já está sendo preparado.`);
    expect(say({ status: "ACCEPTED", etaMinutes: 30 })).toBe(`${HI}Seu pedido #0007 foi aceito e já está sendo preparado. Previsão: cerca de 30 min.`);
    expect(say({})).toBe(`${HI}Seu pedido #0007 está pronto. Já pode retirar.`);
    expect(say({ mode: "DELIVERY" })).toBe(`${HI}Seu pedido #0007 saiu para entrega.`);
    expect(say({ status: "CANCELLED", cancelReason: "Item em falta" })).toBe(`${HI}Seu pedido #0007 foi cancelado. Motivo: Item em falta.`);
    // o motivo escrito pela loja pode já vir com ponto
    expect(say({ status: "CANCELLED", cancelReason: "Acabou o gás." })).toBe(`${HI}Seu pedido #0007 foi cancelado. Motivo: Acabou o gás.`);
  });
  it("a combinar: não manda retirar", () => {
    expect(say({ mode: null as unknown as string })).toBe(`${HI}Seu pedido #0007 está pronto.`);
  });
  it("encomenda", () => {
    expect(say({ status: "ACCEPTED", leadTimeDays: 2, etaMinutes: 2880 })).toMatch(/^Olá, Ana! Aqui é Doceria\. Sua encomenda #0007 foi confirmada\. Previsão: .+\.$/);
    expect(say({ leadTimeDays: 2 })).toBe(`${HI}Sua encomenda #0007 está pronta. Já pode retirar.`);
    expect(say({ leadTimeDays: 2, mode: "DELIVERY" })).toBe(`${HI}Sua encomenda #0007 saiu para entrega.`);
    expect(say({ leadTimeDays: 2, status: "CANCELLED" })).toBe(`${HI}Sua encomenda #0007 foi cancelada.`);
  });
  // com a data: a mensagem pode ser lida no dia seguinte
  it("agendado e atendimento marcado dizem o dia e a hora", () => {
    expect(say({ status: "ACCEPTED", preferredSlot: "2026-12-29|18:30" })).toBe(`${HI}Seu pedido #0007 está confirmado para terça, 29/12, às 18:30.`);
    expect(say({ status: "ACCEPTED", preferredSlot: "2026-12-29|18:30", slotMinutes: 60 }, true)).toBe(`${HI}Seu pedido #0007 está confirmado para terça, 29/12, às 18:30.`);
  });
  it("serviço não é preparado nem retirado", () => {
    expect(say({ status: "ACCEPTED" }, true)).toBe(`${HI}Seu pedido #0007 foi confirmado.`);
    expect(say({}, true)).toBe(`${HI}Já podemos atender você. Pedido #0007.`);
    expect(say({ mode: "DELIVERY" }, true)).toBe(`${HI}O profissional está a caminho. Pedido #0007.`);
  });
  it("pesado: leva o total", () => {
    expect(readyMessage({ ...o, trackPath: null }, "Doceria", { total: "total R$ 218,50" })).toBe(`${HI}Seu pedido #0007 está pronto: total R$ 218,50. Já pode retirar.`);
    expect(readyMessage({ ...o, trackPath: null, mode: "DELIVERY" }, "Doceria", { total: "total R$ 218,50" })).toBe(`${HI}Seu pedido #0007 saiu para entrega: total R$ 218,50.`);
  });
  it("o botão do pedido já pesado também leva o total", () => {
    const measure = { unit: "kg" as const, asked: 2000, amount: 2150, rate: 6000, weigh: true, done: true };
    const items = [{ productId: "b", name: "Bolo", qty: 1, unitPrice: 12900, note: "", options: [], measure }];
    expect(tellMessage({ ...o, trackPath: null, items, total: 12900, deliveryCharged: null }, "Doceria").replace(/\u00a0/g, " ")).toBe(`${HI}Seu pedido #0007 está pronto: total R$ 129,00. Já pode retirar.`);
  });
  it("com o link, o cliente passa a receber sozinho; no cancelado não há aviso a ligar", () => {
    expect(tellMessage(o, "Doceria")).toMatch(/Já pode retirar\.\n\nAcompanhe e ligue os avisos: https?:\/\/[^ ]+\/pedido\/abc\?t=seg%2Bredo$/);
    const off = tellMessage({ ...o, status: "CANCELLED" }, "Doceria");
    expect(off).toMatch(/\n\nVeja o pedido: https?:\/\/[^ ]+\/pedido\/abc\?t=seg%2Bredo$/);
    expect(tellMessage({ ...o, trackPath: null }, "Doceria")).not.toContain("http");
  });
  it("abre a conversa do cliente; sem telefone, sem botão", () => {
    const url = new URL(tellHref(o, "Doceria")!);
    expect(url.pathname).toBe("/5518999990000");
    expect(url.searchParams.get("text")).toBe(tellMessage(o, "Doceria"));
    expect(tellHref({ ...o, customerPhone: "" }, "Doceria")).toBeNull();
  });
});

describe("cliente sem avisos com o pedido em preparo", () => {
  const board = (over: object = {}) => ({ ...o, status: "ACCEPTED", ...over }) as unknown as BoardOrder;
  it("a loja manda o link para ele ativar, sem esperar ficar pronto", () => {
    const href = decodeURIComponent(inviteHref(board(), "Doceria", false)!);
    expect(href).toContain("5518999990000");
    expect(href).toContain("Acompanhe e ligue os avisos");
    expect(href).toContain("já está sendo preparado");
  });
  it("mandado no meio do preparo: não repete os minutos do aceite, que já correram; a data da encomenda fica", () => {
    expect(decodeURIComponent(inviteHref(board({ etaMinutes: 30 }), "Doceria", false)!)).not.toContain("min.");
    expect(decodeURIComponent(inviteHref(board({ etaMinutes: 2880 }), "Doceria", false)!)).toContain("30/12");
  });
  it("não aparece para quem já recebe, no pedido que a loja ainda não aceitou, sem link nem sem telefone", () => {
    for (const over of [{ reach: "device" }, { reach: "email" }, { status: "NEW" }, { trackPath: null }, { customerPhone: "" }]) expect(inviteHref(board(over), "Doceria", false), JSON.stringify(over)).toBeNull();
  });
  it("pronto: a mensagem é a de pronto, uma só", () => {
    expect(inviteHref(board({ status: "READY" }), "Doceria", false)).toBeNull();
    expect(readyHref(board({ status: "READY" }), "Doceria", false)).toContain("wa.me");
  });
});
