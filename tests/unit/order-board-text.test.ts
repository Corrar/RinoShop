import { describe, expect, it } from "vitest";
import { boardOrder, boardTitle, bookedNote, contactText, etaPrompt, keepTitle } from "@/components/painel/order-board-text";

describe("título da aba do quadro", () => {
  it("conta os pedidos novos; sem nenhum, é o título da página", () => {
    expect(boardTitle(4, "Sabor da Praça")).toEqual({ base: "Pedidos · Painel Vitraa", mine: "(4) Novo pedido! · Sabor da Praça" });
    expect(boardTitle(0, "Sabor da Praça")).toEqual({ base: "Pedidos · Painel Vitraa", mine: "Pedidos · Painel Vitraa" });
    expect(boardTitle(0, "Sabor da Praça", true).mine).toBe("Pedidos · Equipe Vitraa");
  });
  it("a página atualizada regrava o título dela: o aviso volta; o título de outra tela fica", () => {
    const { base, mine } = boardTitle(4, "Loja");
    expect(keepTitle(base, mine, base)).toBe(mine);
    expect(keepTitle(mine, mine, base)).toBeNull();
    expect(keepTitle("Produtos · Painel Vitraa", mine, base)).toBeNull();
    // sem pedido novo não há o que regravar (senão o vigia do título nunca pararia)
    expect(keepTitle(base, base, base)).toBeNull();
  });
});

describe("pergunta da previsão ao aceitar", () => {
  it("só fala em entrega quando é entrega", () => {
    expect(etaPrompt({ lead: false, mode: "DELIVERY", service: false })).toBe("Entrega em");
    expect(etaPrompt({ lead: false, mode: "PICKUP", service: false })).toBe("Pronto em");
    expect(etaPrompt({ lead: false, mode: null, service: false })).toBe("Pronto em");
  });
  it("serviço não é entrega nem fica pronto; encomenda pede o prazo", () => {
    for (const mode of ["DELIVERY", "PICKUP"]) {
      expect(etaPrompt({ lead: false, mode, service: true })).toBe("Atender em");
      expect(etaPrompt({ lead: true, mode, service: false })).toBe("Pronta em");
    }
  });
});

describe("atendimento marcado no quadro", () => {
  const o = { status: "ACCEPTED", createdAt: "2026-12-20T12:00:00.000Z", acceptedAt: "2026-12-20T12:00:01.000Z", preferredSlot: "2026-12-28|09:00", slotMinutes: 60, tz: "America/Sao_Paulo" as const };
  const at = (hhmm: string, day = "2026-12-28") => new Date(`${day}T${hhmm}:00-03:00`);
  it("confirmado sozinho não conta tempo de espera", () => {
    expect(bookedNote(o, at("10:00", "2026-12-26"))).toEqual({ text: "Confirmado sozinho", late: false });
    expect(bookedNote({ ...o, acceptedAt: "2026-12-20T13:00:00.000Z" }, at("10:00", "2026-12-26"))).toEqual({ text: "Confirmado", late: false });
    expect(bookedNote(o, at("09:30"))).toEqual({ text: "Atendendo agora", late: false });
    expect(bookedNote(o, at("10:05"))).toEqual({ text: "Falta concluir", late: true });
  });
  it("só vale para atendimento aceito com hora e duração", () => {
    expect(bookedNote({ ...o, status: "NEW" }, at("09:30"))).toBeNull();
    expect(bookedNote({ ...o, slotMinutes: null }, at("09:30"))).toBeNull();
    expect(bookedNote({ ...o, preferredSlot: "2026-12-28|MORNING" }, at("09:30"))).toBeNull();
  });
  it("na coluna, o próximo atendimento vem primeiro; o resto segue pela chegada", () => {
    const later = { ...o, preferredSlot: "2026-12-29|09:00", createdAt: "2026-12-19T12:00:00.000Z" };
    const walkIn = { ...o, preferredSlot: null, slotMinutes: null, createdAt: "2026-12-27T12:00:00.000Z" };
    expect([later, o, walkIn].sort((a, b) => boardOrder(a) - boardOrder(b))).toEqual([walkIn, o, later]);
  });
  it("só com o período, vale o dia e a parte do dia, e não quem pediu antes", () => {
    const by = (slot: string, createdAt: string) => ({ ...o, slotMinutes: null, preferredSlot: slot, createdAt });
    const [night, morning, tomorrow] = [by("2026-12-28|EVENING", "2026-12-20T10:00:00.000Z"), by("2026-12-28|MORNING", "2026-12-21T10:00:00.000Z"), by("2026-12-29|MORNING", "2026-12-19T10:00:00.000Z")];
    expect([tomorrow, night, morning].sort((a, b) => boardOrder(a) - boardOrder(b))).toEqual([morning, night, tomorrow]);
    // novo ainda é fila: quem espera resposta há mais tempo vem antes
    expect(boardOrder({ ...night, status: "NEW" })).toBe(new Date(night.createdAt).getTime());
  });
});

describe("conversa aberta pelo cartão", () => {
  const o = { customerName: "Ana Souza", number: 7, preferredSlot: null, tz: "America/Sao_Paulo" as const };
  it("diz quem é a loja e de que pedido fala, com a palavra dela", () => {
    expect(contactText(o, "Doceria", "encomenda")).toBe("Olá, Ana! Aqui é Doceria, sobre a sua encomenda #0007.");
    expect(contactText({ ...o, preferredSlot: "2026-12-28|15:00" }, "Barbearia", "agendamento")).toBe("Olá, Ana! Aqui é Barbearia, sobre o seu agendamento de segunda, 28/12, às 15:00.");
  });
});
