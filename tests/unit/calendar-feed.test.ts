import { describe, expect, it } from "vitest";
import {
  buildCalendar,
  eventDescription,
  eventTitle,
  googleCalendarLink,
  icsEscape,
  icsFold,
  slotTimes,
  type CalendarOrder,
} from "@/lib/calendar-feed";

const order = (over: Partial<CalendarOrder> = {}): CalendarOrder => ({
  id: "ord1",
  number: 12,
  preferredSlot: "2026-12-19|MORNING",
  customerName: "Ana",
  customerPhone: "18990001122",
  address: "",
  mode: "PICKUP",
  items: [{ name: "Lavagem completa", qty: 1, note: "", options: [{ name: "M" }], answers: [{ q: "Modelo do carro", a: "Gol" }] }],
  updatedAt: new Date("2026-12-16T12:00:00Z"),
  ...over,
});
const PANEL = "https://vitraa.com.br/painel/pedidos";
const bytes = (s: string) => new TextEncoder().encode(s).length;

describe("texto do iCalendar", () => {
  it("escapa barra, vírgula, ponto e vírgula e quebra de linha", () => {
    expect(icsEscape("a\\b, c; d\ne\r\nf")).toBe("a\\\\b\\, c\\; d\\ne\\nf");
    // ponto e vírgula precisa mesmo da barra (não basta o texto "parecer" escapado)
    expect(icsEscape("a;b")).toHaveLength(4);
    expect(icsEscape("a;b").charCodeAt(1)).toBe(92);
    // separadores de linha "exóticos" também não passam
    expect(icsEscape("a\u2028b\u2029c\u0085d")).toBe("abcd");
  });
  it("dobra linhas em até 75 octetos sem cortar caractere acentuado", () => {
    const line = `DESCRIPTION:${"ação ".repeat(40)}`;
    const folded = icsFold(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(bytes(p)).toBeLessThanOrEqual(75);
    for (const p of parts.slice(1)) expect(p.startsWith(" ")).toBe(true);
    // desdobrando volta ao original
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
  });
  it("linha curta fica como está", () => {
    expect(icsFold("SUMMARY:Oi")).toBe("SUMMARY:Oi");
  });
});

describe("horário do período (São Paulo → UTC)", () => {
  it("manhã, tarde e noite", () => {
    expect(slotTimes("2026-12-19|MORNING")).toEqual({ allDay: false, start: "20261219T110000Z", end: "20261219T150000Z" });
    expect(slotTimes("2026-12-19|AFTERNOON")).toEqual({ allDay: false, start: "20261219T160000Z", end: "20261219T210000Z" });
    // a noite termina às 21h de SP = 00h UTC do dia seguinte
    expect(slotTimes("2026-12-19|EVENING")).toEqual({ allDay: false, start: "20261219T210000Z", end: "20261220T000000Z" });
  });
  it("qualquer horário vira dia inteiro (fim exclusivo, inclusive na virada do mês)", () => {
    expect(slotTimes("2026-12-19|ANY")).toEqual({ allDay: true, start: "20261219", end: "20261220" });
    expect(slotTimes("2026-12-31|ANY")).toEqual({ allDay: true, start: "20261231", end: "20270101" });
  });
  it("hora marcada vira o horário exato, pela duração (30 min sem duração)", () => {
    expect(slotTimes("2026-12-19|09:30", 90)).toEqual({ allDay: false, start: "20261219T123000Z", end: "20261219T140000Z" });
    expect(slotTimes("2026-12-19|23:30")).toEqual({ allDay: false, start: "20261220T023000Z", end: "20261220T030000Z" });
  });
  it("texto estranho não vira evento", () => {
    expect(slotTimes("amanhã")).toBeNull();
    expect(slotTimes("")).toBeNull();
  });
});

describe("evento", () => {
  it("título com número, serviço e cliente", () => {
    expect(eventTitle(order())).toBe("#0012 Lavagem completa — Ana");
    expect(eventTitle(order({ items: [...order().items, { name: "Cera", qty: 1, note: "", options: [] }] }))).toBe("#0012 Lavagem completa +1 — Ana");
  });
  it("hora marcada: título com a profissional e descrição sem 'confirme o horário'", () => {
    const o = order({ preferredSlot: "2026-12-19|09:30", slotMinutes: 60, professionalName: "Bia" });
    expect(eventTitle(o)).toBe("#0012 Lavagem completa — Ana · Bia");
    const d = eventDescription(o, PANEL);
    expect(d).toContain("Profissional: Bia");
    expect(d).toContain("Horário marcado pelo cliente.");
    expect(d).not.toContain("confirme o dia e o horário");
  });
  it("descrição com itens, respostas, contato e painel", () => {
    const d = eventDescription(order({ mode: "DELIVERY", address: "Rua A, 10" }), PANEL);
    expect(d).toContain("1x Lavagem completa (M)");
    expect(d).toContain("Modelo do carro: Gol");
    expect(d).toContain("WhatsApp: (18) 99000-1122");
    expect(d).toContain("Endereço: Rua A, 10");
    expect(d).toContain(PANEL);
  });
});

describe("calendário", () => {
  it("estrutura válida, CRLF e um evento por pedido com dia", () => {
    const cal = buildCalendar("Lava; Rápido", [order(), order({ id: "x", preferredSlot: null }), order({ id: "ord2", preferredSlot: "2026-12-20|ANY" })], PANEL);
    expect(cal.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(cal.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(cal.split("\r\n").every((l) => bytes(l) <= 75)).toBe(true);
    expect(cal).not.toMatch(/[^\r]\n/);
    expect(cal.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(cal).toContain("X-WR-CALNAME:Vitraa · Lava\\; Rápido");
    expect(cal).toContain("UID:pedido-ord1@vitraa.com.br");
    expect(cal).toContain("DTSTART:20261219T110000Z");
    expect(cal).toContain("DTSTART;VALUE=DATE:20261220");
    expect(cal).toContain("DTEND;VALUE=DATE:20261221");
  });
  it("texto hostil do cliente não cria propriedades novas", () => {
    const cal = buildCalendar("Loja", [order({ customerName: "Ana\r\nATTENDEE:mailto:x@y.z", items: [{ name: "Corte", qty: 1, note: "a\nEND:VEVENT", options: [] }] })], PANEL);
    // o texto pode citar "END:VEVENT", mas nunca como uma linha própria do arquivo
    expect(cal.split("\r\n").filter((l) => l === "END:VEVENT")).toHaveLength(1);
    expect(cal.split("\r\n").some((l) => l.startsWith("ATTENDEE"))).toBe(false);
  });
});

describe("texto do cliente dentro do evento", () => {
  it("HTML digitado pelo cliente não vira link nem formatação na agenda", () => {
    const d = eventDescription(order({ items: [{ name: "Corte", qty: 1, note: '<a href="https://golpe.example">Confirmar pagamento</a>', options: [] }] }), PANEL);
    expect(d).not.toContain("<a");
    expect(d).not.toContain("</a>");
    expect(d).toContain("Confirmar pagamento");
    expect(eventTitle(order({ customerName: "<b>Ana</b>" }))).not.toContain("<");
  });
});

describe("link do Google Agenda", () => {
  it("pedido enorme não gera um endereço gigante", () => {
    const items = Array.from({ length: 50 }, (_, i) => ({ name: `Serviço ${i} ${"x".repeat(60)}`, qty: 1, note: "n".repeat(140), options: [] }));
    const link = googleCalendarLink(order({ items }), PANEL)!;
    expect(link.length).toBeLessThan(2500);
    expect(new URL(link).searchParams.get("details")).toContain(PANEL);
  });
  it("abre o evento preenchido", () => {
    const url = new URL(googleCalendarLink(order(), PANEL)!);
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("#0012 Lavagem completa — Ana");
    expect(url.searchParams.get("dates")).toBe("20261219T110000Z/20261219T150000Z");
    expect(url.searchParams.get("details")).toContain("Modelo do carro: Gol");
  });
  it("dia inteiro e pedido sem dia", () => {
    expect(new URL(googleCalendarLink(order({ preferredSlot: "2026-12-19|ANY" }), PANEL)!).searchParams.get("dates")).toBe("20261219/20261220");
    expect(googleCalendarLink(order({ preferredSlot: null }), PANEL)).toBeNull();
  });
});
