/** Loja de saúde: quem é, o que o aviso na tela bloqueada diz e o que sai para a agenda de fora. */
import { describe, expect, it } from "vitest";
import { buildCalendar, eventDescription, googleCalendarLink, type CalendarOrder } from "@/lib/calendar-feed";
import { discreetStore } from "@/lib/discreet-store";
import { discreetStatusPush } from "@/lib/push";

const store = (over = {}) => ({ name: "Estúdio Exemplo", tagline: "", trade: null, serviceKind: null, categoryOther: null, category: { slug: "servicos" }, extraCategory: null, ...over });

describe("loja de saúde", () => {
  it("pela categoria, pelo ramo ou pela profissão, mesmo cadastrada em Serviços", () => {
    expect(discreetStore(store())).toBe(false);
    expect(discreetStore(store({ category: { slug: "farmacias" } }))).toBe(true);
    expect(discreetStore(store({ extraCategory: { slug: "saude" } }))).toBe(true);
    expect(discreetStore(store({ serviceKind: "health" }))).toBe(true);
    expect(discreetStore(store({ trade: "nutri" }))).toBe(true);
    expect(discreetStore(store({ name: "Lívia Ramos Nutricionista" }))).toBe(true);
    expect(discreetStore(store({ name: "Nutrição Animal", category: { slug: "petshop" } }))).toBe(false);
  });
  it("ramo de saúde esquecido em loja que deixou de prestar serviço não conta: a pizzaria volta a receber os itens no aviso", () => {
    const pizza = { serviceKind: "health", category: { slug: "pizzarias" } };
    expect(discreetStore(store({ ...pizza, offersServices: false }))).toBe(false);
    expect(discreetStore(store({ ...pizza, offersServices: true }))).toBe(true);
    // sem saber se presta serviço, fica o cuidado
    expect(discreetStore(store(pizza))).toBe(true);
    expect(discreetStore(store({ serviceKind: "health", offersServices: false }))).toBe(true);
  });
  it("a profissão gravada no cadastro também é de saúde, mesmo com outro ramo marcado", () => {
    expect(discreetStore(store({ trade: "fono", serviceKind: "other" }))).toBe(true);
    expect(discreetStore(store({ trade: "eletricista", serviceKind: "install" }))).toBe(false);
    expect(discreetStore(store({ trade: "constructor" }))).toBe(false);
  });
});

describe("aviso na tela bloqueada", () => {
  const say = (status: string, over = {}) => discreetStatusPush({ status, mode: "PICKUP", service: true, visit: true, corrected: false, ...over });
  it("consulta", () => {
    expect(say("ACCEPTED")).toEqual({ title: "Vitraa", body: "Sua consulta foi confirmada." });
    expect(say("READY")).toEqual({ title: "Vitraa", body: "Já é a sua vez." });
    expect(say("READY", { mode: "DELIVERY" }).body).toBe("O profissional está a caminho.");
    expect(say("COMPLETED").body).toBe("Sua consulta foi concluída.");
    expect(say("CANCELLED").body).toBe("Sua consulta foi cancelada. Toque para ver.");
  });
  it("farmácia", () => {
    const buy = { service: false, visit: false };
    expect(say("ACCEPTED", buy).body).toBe("Seu pedido foi confirmado.");
    expect(say("READY", buy).body).toBe("Seu pedido está pronto.");
    expect(say("READY", { ...buy, mode: "DELIVERY" }).body).toBe("Seu pedido saiu para entrega.");
    expect(say("READY", { ...buy, corrected: true }).body).toBe("O valor do seu pedido mudou.");
  });
});

describe("agenda de fora", () => {
  const o: CalendarOrder = {
    id: "ord1", number: 12, preferredSlot: "2026-12-19|09:00", slotMinutes: 60, customerName: "Ana", customerPhone: "18990001122", address: "", mode: "PICKUP", updatedAt: new Date("2026-12-16T12:00:00Z"), discreet: true,
    items: [{ name: "Consulta", qty: 1, note: "tenho diabetes", options: [], answers: [{ q: "Toma remédio?", a: "Insulina" }] }],
  };
  it("saúde: sem resposta, observação nem WhatsApp, no arquivo e no link", () => {
    for (const text of [eventDescription(o, "https://x"), buildCalendar("Loja", [o], "https://x").replace(/\r\n /g, ""), decodeURIComponent(googleCalendarLink(o, "https://x")!)]) {
      expect(text).not.toMatch(/diabetes|Insulina|remédio|99000|WhatsApp/);
      expect(text).toContain("Ana");
    }
    const open = eventDescription({ ...o, discreet: false }, "https://x");
    for (const part of ["diabetes", "Insulina", "WhatsApp"]) expect(open).toContain(part);
  });
});
