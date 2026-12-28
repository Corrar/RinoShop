/** Letra grande no celular do motoboy: botão e linha de combinado crescem em vez de cortar, e os títulos seguem a ordem da tela. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DayView } from "@/lib/courier/deal-view";
import type { DealRow as Deal } from "@/lib/courier/queries-courier";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/(site)/motoboys/actions", () => new Proxy({ __esModule: true }, { get: (_, k) => (k === "then" ? undefined : () => {}), has: () => true }));
const { DayCard } = await import("@/components/motoboy/day-card");
const { DealRow } = await import("@/components/motoboy/lists");
const { inkButton, softButton } = await import("@/components/motoboy/ui");

const NOW = "2027-01-09T18:00:00.000Z";
const tz = "America/Sao_Paulo" as const;
const day = {
  id: "d", start: "2027-01-09T21:00:00.000Z", end: "2027-01-10T02:00:00.000Z", when: "", stage: "PAY", open: true, goingAt: null, arrivedAt: null, doorOkAt: null, endedAt: null, openOrders: 0, courierGone: false, bike: null,
  settle: null, pay: { cents: 16000, late: false, dueAt: NOW, paidAt: NOW, receivedAt: null }, unpaid: null, noShow: null, cancelled: null, replaceAsked: null, can: { received: true, unpaid: true },
} as unknown as DayView;
const card = (more = {}) => renderToStaticMarkup(createElement(DayCard, { day, place: { storeName: "Loja X", slug: null, phone: null, mapHref: null }, terms: null, tz, now: NOW, ...more }));

describe("letra grande", () => {
  it("o botão tem altura mínima, não fixa", () => {
    for (const b of [inkButton, softButton]) {
      expect(b.split(" ")).toEqual(expect.arrayContaining(["min-h-11", "sm:min-h-12"]));
      expect(b).not.toMatch(/(^|[\s:])h-\d/);
    }
  });
  it("na linha do combinado, a etiqueta desce quando não cabe ao lado do nome", () => {
    const deal = { id: "c", storeName: "Pizzaria de Exemplo", state: "WAITING", expiresAt: "2027-01-10T18:00:00.000Z", next: null, terms: { tz }, summary: { when: "sábado, 09/01, das 18h às 23h", pay: "R$ 80" } } as unknown as Deal;
    const html = renderToStaticMarkup(createElement(DealRow, { deal, now: NOW }));
    expect(html).toMatch(/<span class="[^"]*grid-cols-\[minmax\(0,1fr\)\][^"]*"><span class="[^"]*flex-wrap[^"]*"><b/);
  });
});

it("título do cartão do dia: h3 dentro de um grupo, h2 direto na tela", () => {
  expect(card()).toMatch(/<h3[^>]*>Loja X marcou que pagou/);
  expect(card({ heading: "h2" })).toMatch(/<h2[^>]*>Loja X marcou que pagou/);
});
