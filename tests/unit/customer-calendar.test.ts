/** "Pôr na minha agenda": o link do Google e o arquivo .ics do cliente, sem dado pessoal e no relógio da loja. */
import { describe, expect, it } from "vitest";
import { customerGoogleLink, customerIcs, eventPage } from "@/lib/customer-calendar";
import type { MyAgendaItem } from "@/lib/my-agenda";

const base: MyAgendaItem = {
  enrollmentId: null, orderId: "abc123", day: "2026-12-31", time: "23:30", period: null, minutes: 60, tz: "America/Campo_Grande",
  store: { id: "s1", slug: "studio-exemplo", name: "Studio Exemplo", logoUrl: null, brandColor: "#DE48AD", address: "Rua das Flores, 10, Centro, Três Lagoas/MS", open: true },
  services: "Manicure; <b>unha</b>", productId: "p1", lines: 1, professional: "Ana", status: "ACCEPTED", mode: "PICKUP",
};
const PAGE = "https://exemplo.test/pedido/abc123";
const now = new Date("2026-12-28T12:00:00Z");

describe("endereço que vai no evento", () => {
  it("da conta, o pedido; sem conta, a agenda do aparelho: a chave nunca vai", () => {
    expect(eventPage("https://exemplo.test", "abc123", true)).toBe(PAGE);
    expect(eventPage("https://exemplo.test", "abc123", false)).toBe("https://exemplo.test/agenda");
  });
});

describe("Google Agenda", () => {
  it("hora da loja em UTC, virando o ano", () => {
    const u = new URL(customerGoogleLink(base, PAGE)!);
    expect(u.origin + u.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(u.searchParams.get("dates")).toBe("20270101T033000Z/20270101T043000Z");
    expect(u.searchParams.get("ctz")).toBe("America/Campo_Grande");
    expect(u.searchParams.get("text")).toBe("Manicure; ‹b›unha‹/b› · Studio Exemplo");
    expect(u.searchParams.get("location")).toBe("Studio Exemplo, Rua das Flores, 10, Centro, Três Lagoas/MS");
    expect(u.searchParams.get("details")).toContain(PAGE);
  });
  it("sem hora marcada não há o que pôr", () => {
    expect(customerGoogleLink({ ...base, time: null, minutes: null, period: "MORNING" }, PAGE)).toBeNull();
    expect(customerIcs({ ...base, time: null, minutes: null, period: "MORNING" }, PAGE, now)).toBeNull();
  });
});

describe("arquivo .ics", () => {
  const text = (o: Partial<MyAgendaItem> = {}) => customerIcs({ ...base, ...o }, PAGE, now)!.replace(/\r\n /g, "");
  it("um evento, com o que o cliente precisa", () => {
    const ics = text();
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    for (const l of ["UID:horario-abc123@vitraa.com.br", "DTSTART:20270101T033000Z", "DTEND:20270101T043000Z", `SEQUENCE:${now.getTime() / 60_000}`, "STATUS:CONFIRMED", `URL:${PAGE}`]) expect(ics).toContain(`\r\n${l}\r\n`);
    expect(ics).toContain("SUMMARY:Manicure\\; ‹b›unha‹/b› · Studio Exemplo");
    expect(ics).toContain("LOCATION:Studio Exemplo\\, Rua das Flores\\, 10");
    expect(customerIcs(base, PAGE, now)!.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
  it("esperando a loja fica como provisório; no endereço do cliente, nenhum endereço sai", () => {
    expect(text({ status: "NEW" })).toContain("STATUS:TENTATIVE");
    expect(text({ mode: "DELIVERY" })).not.toContain("LOCATION");
    expect(customerGoogleLink({ ...base, mode: "DELIVERY" }, PAGE)).not.toContain("location=");
  });
  it("não leva o nome de ninguém", () => {
    expect(text()).not.toContain("Ana");
    expect(decodeURIComponent(customerGoogleLink(base, PAGE)!)).not.toContain("Ana");
  });
});
