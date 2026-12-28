/** A tela Minha agenda: o que aparece da conta, do aparelho e quando não há nada. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MyAgendaItem, MyAgendaView } from "@/lib/my-agenda";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, replace() {}, back() {} }), usePathname: () => "/agenda" }));
const { AgendaScreen } = await import("@/components/site/agenda/agenda-screen");
const { AgendaRow } = await import("@/components/site/agenda/agenda-row");
const { AgendaLink } = await import("@/components/site/agenda/agenda-link");

const store = { id: "s1", slug: "studio-exemplo", name: "Studio Exemplo", logoUrl: null, brandColor: "#DE48AD", address: "Rua A, 1", open: true };
const item = (o: Partial<MyAgendaItem> = {}): MyAgendaItem => ({ orderId: "o1", enrollmentId: null, day: "2026-12-30", time: "11:00", period: null, minutes: 60, tz: "America/Sao_Paulo", store, services: "Manicure", productId: "p1", lines: 1, professional: "Ana", status: "ACCEPTED", mode: "PICKUP", ...o });
const nowIso = "2026-12-29T12:00:00.000Z";
const screen = (own: MyAgendaItem[], o: { view?: MyAgendaView; signedIn?: boolean } = {}) => renderToStaticMarkup(createElement(AgendaScreen, { own, signedIn: true, view: "mes", nowIso, site: "https://exemplo.test", ...o }));

describe("a tela", () => {
  it("destaca o próximo, separa os outros por dia e recolhe o que passou", () => {
    const html = screen([item(), item({ orderId: "o2", day: "2027-01-02", time: "15:00" }), item({ orderId: "velho", day: "2026-11-05" })]);
    expect(html).toContain("Próximo horário");
    expect(html).toContain("Amanhã");
    expect(html).toContain("Sábado, 2 de janeiro");
    expect(html).toContain("Já passaram");
    expect(html).toContain('href="/pedido/o2"');
    expect(html).not.toContain('href="/pedido/velho"');
    // o próximo não se repete na lista
    expect(html.match(/href="\/pedido\/o1"/g)).toHaveLength(1);
    expect(html).toContain("Quarta, 30 de dezembro, 1 horário: Studio Exemplo");
  });
  it("só com passado, ele já vem aberto, com Marcar de novo", () => {
    const html = screen([item({ day: "2026-11-05", status: "COMPLETED" })]);
    expect(html).toContain("Nenhum horário marcado.");
    expect(html).toContain('href="/loja/studio-exemplo?produto=p1"');
  });
  it("na conta sem nada, ou sem conta: espera o aparelho dizer o que guarda antes de dizer que está livre", () => {
    expect(screen([])).toContain("Carregando sua agenda");
    expect(screen([], { signedIn: false })).not.toContain("Sua agenda está livre");
  });
});

describe("mês e semana", () => {
  it("no mês, cada horário é uma etiqueta com a hora e a loja; o terceiro vira mais 1", () => {
    const html = screen([item(), item({ orderId: "o2", time: "09:00" }), item({ orderId: "o3", time: null, minutes: null, period: "AFTERNOON" }), item({ orderId: "o4", day: "2026-12-10", status: "COMPLETED" })]);
    const tags = [...html.matchAll(/data-agenda="\d"[^>]*>([^<]+)<span[^>]*> Studio Exemplo/g)].map((m) => m[1]);
    expect(tags).toEqual(["11:00", "09:00", "11:00"]);
    expect(html).toContain("mais 1");
  });
  it("na semana, o bloco diz serviço, loja, hora e situação; só com período, fica escrito no alto do dia", () => {
    const html = screen([item({ status: "NEW" }), item({ orderId: "o2", day: "2026-12-31", time: null, minutes: null, period: "AFTERNOON" })], { view: "semana" });
    expect(html).toContain('aria-label="Manicure, Studio Exemplo, das 11:00 às 12:00, A confirmar"');
    expect(html).toContain("Abrir Quinta, 31 de dezembro, Tarde: Manicure, Studio Exemplo");
    // o servidor manda os 3 dias do celular e a semana inteira do computador
    expect(html).toContain("29 a 31 de dezembro");
    expect(html).toContain("27 de dez a 2 de jan");
  });
  it("na lista, sem calendário", () => {
    expect(screen([item()], { view: "lista" })).not.toContain("Dezembro de 2026");
  });
});

describe("a linha", () => {
  const row = (o: Partial<MyAgendaItem>, now: string, token: string | null = null) => renderToStaticMarkup(createElement(AgendaRow, { item: item(o), tone: 7, token, now: new Date(now), onAdd: () => {} }));
  it("por vir: situação e o botão de pôr na agenda; sem hora marcada, sem o botão", () => {
    expect(row({ status: "NEW" }, nowIso)).toContain("A confirmar");
    expect(row({}, nowIso)).toContain("Pôr na minha agenda: Manicure, Amanhã");
    expect(row({ time: null, minutes: null, period: "AFTERNOON" }, nowIso)).not.toContain("Pôr na minha agenda");
    expect(row({}, "2026-12-30T13:15:00Z")).toContain("em 45 min");
  });
  it("passado: marcar de novo, que some com a loja fora do ar", () => {
    const after = "2027-01-05T12:00:00Z";
    expect(row({}, after)).toContain("Marcar de novo");
    expect(row({ store: { ...store, open: false } }, after)).not.toContain("Marcar de novo");
  });
  it("aula: abre a matrícula, sem o botão de pôr na agenda, que é de pedido", () => {
    const aula = { orderId: "aula1", enrollmentId: "m1", services: "Conversação", productId: null };
    expect(row(aula, nowIso, "k1")).toContain('href="/matricula/m1?t=k1"');
    expect(row(aula, nowIso)).not.toContain("Pôr na minha agenda");
    expect(row(aula, "2027-01-05T12:00:00Z")).not.toContain("Marcar de novo");
    const html = screen([item(aula)]);
    expect(html).toContain("Próximo horário");
    expect(html).toContain('href="/matricula/m1"');
    expect(html).not.toContain("Pôr na minha agenda");
  });
  it("do aparelho: o link leva a chave", () => {
    expect(row({}, nowIso, "k1")).toContain('href="/pedido/o1?t=k1"');
  });
});

it("a entrada em Meus pedidos some para quem nunca marcou", () => {
  const link = (own: MyAgendaItem[]) => renderToStaticMarkup(createElement(AgendaLink, { own, nowIso }));
  expect(link([])).toBe("");
  expect(link([item()])).toContain("Amanhã, às 11:00 · Studio Exemplo");
});
