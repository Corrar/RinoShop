/** Agenda de quem tem fichas: a folha de marcar, o detalhe da consulta e a consulta do app. Sem fichas, tudo como antes. */
import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-dom", async (load) => ({ ...(await load<object>()), createPortal: (node: ReactNode) => node }));
vi.stubGlobal("document", { body: {} });
vi.mock("next/navigation", async (load) => ({ ...(await load<object>()), useRouter: () => ({ replace: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams() }));
const { ItemSheet } = await import("@/components/painel/agenda/event-sheets");
const { ItemRow } = await import("@/components/painel/agenda/item-row");
const { VisitSheet, personOf } = await import("@/components/painel/agenda/visit-sheet");
const agendaModule = await import("@/components/painel/agenda/agenda-view");
type AgendaItem = ComponentProps<typeof ItemSheet>["i"];

const NOW = new Date("2027-03-08T10:00:00-03:00");
const item = (over: Partial<AgendaItem> = {}): AgendaItem => ({
  kind: "visit", id: "visita-0001", orderId: null, enrollmentId: null, clientId: "ficha-0001", number: null, day: "2027-03-08", time: "15:00", minutes: 60, name: "Maria Souza", phone: "18990000000",
  services: "Primeira consulta", proId: null, proName: null, status: "BOOKED", reminded: false, canNotify: false, remindText: "Oi", ...over,
});
const people = { one: "Paciente", clients: [{ id: "ficha-0001", name: "Maria Souza", seen: true }, { id: "ficha-0002", name: "João Lima", seen: false }], matches: {} as Record<string, { id: string; name: string }[]> };
const acts = { onMove: () => {}, onStatus: () => {}, onAgain: () => {}, onLink: () => {} };
const sheet = (i: AgendaItem, p: typeof people | null = people) => renderToStaticMarkup(createElement(ItemSheet, { i, now: NOW, tz: "America/Sao_Paulo", tone: 1, people: p, ...acts, onClose: () => {} }));
const words = (html: string) => html.replace(/<[^>]+>/g, "|");

describe("detalhe da consulta", () => {
  it("antes da hora: avaliar, ficha, remarcar, cancelar e lembrar; faltar só depois que começou", () => {
    const html = sheet(item());
    expect(html).toContain('href="/painel/pacientes/ficha-0001"');
    expect(html).toContain('href="/painel/pacientes/ficha-0001/avaliar?visita=visita-0001"');
    for (const t of ["Remarcar", "Cancelar", "Lembrar no WhatsApp"]) expect(words(html)).toContain(t);
    expect(words(html)).not.toContain("Faltou");
    expect(words(sheet(item({ time: "09:30" })))).toMatch(/Faltou/);
  });
  it("consulta de outro dia ainda não tem o que avaliar; a que já passou tem", () => {
    const ahead = [item({ day: "2027-03-09", time: "08:00" }), item({ kind: "order", id: "pedido-0001", orderId: "pedido-0001", status: "ACCEPTED", day: "2027-03-15" })];
    for (const i of ahead) {
      expect(sheet(i)).not.toContain("avaliar?");
      expect(sheet(i)).toContain('href="/painel/pacientes/ficha-0001"');
    }
    expect(sheet(item({ day: "2027-03-05" }))).toContain("avaliar?visita=visita-0001");
  });
  it("faltou: nada de avaliar; oferece marcar de novo", () => {
    const html = sheet(item({ status: "MISSED", time: "08:00" }));
    expect(html).not.toContain("avaliar?");
    expect(words(html)).toContain("Marcar de novo");
    expect(words(html)).not.toContain("Remarcar");
  });
  it("sem as fichas (profissão trocada), não leva a uma porta fechada", () => {
    const html = sheet(item(), null);
    expect(html).not.toContain("/painel/pacientes");
    expect(words(html)).not.toContain("Remarcar");
  });
});

describe("consulta que veio do app", () => {
  const order = (over: Partial<AgendaItem> = {}) => item({ kind: "order", id: "pedido-0001", orderId: "pedido-0001", clientId: null, number: 7, status: "ACCEPTED", services: "Consulta", canNotify: true, ...over });
  it("ligada: ficha e avaliar pelo pedido", () => {
    const html = sheet(order({ clientId: "ficha-0001" }));
    expect(html).toContain('href="/painel/pacientes/ficha-0001/avaliar?pedido=pedido-0001"');
    expect(html).toContain('href="/painel/pacientes/ficha-0001"');
    expect(words(html)).toContain("Abrir pedido");
  });
  it("ligada à pessoa errada: dá para desligar; sem ficha, consulta da loja ou loja sem fichas, não aparece", () => {
    const linked = { clientId: "ficha-0001" };
    expect(words(sheet(order(linked)))).toContain("Não é esta pessoa");
    for (const html of [sheet(order()), sheet(item()), sheet(order(linked), null)]) expect(words(html)).not.toContain("Não é esta pessoa");
  });
  it("faltou: só com ficha, aceita e depois da hora", () => {
    const linked = { clientId: "ficha-0001", time: "09:00" };
    expect(words(sheet(order(linked)))).toContain("Faltou");
    // concluir e remarcar continuam no pedido
    expect(words(sheet(order(linked)))).not.toMatch(/Concluir|Remarcar|Cancelar/);
    for (const i of [order({ ...linked, time: "15:00" }), order({ ...linked, clientId: null }), order({ ...linked, status: "NEW" }), order({ ...linked, status: "COMPLETED" })]) expect(words(sheet(i))).not.toContain("Faltou");
    expect(words(sheet(order(linked), null))).not.toContain("Faltou");
  });
  it("mesmo telefone: pergunta; ninguém parecido: cria a ficha", () => {
    const html = sheet(order(), { ...people, matches: { "pedido-0001": [{ id: "ficha-0001", name: "Maria Souza" }] } });
    expect(words(html)).toContain("É Maria Souza?");
    expect(html).toContain('href="/painel/pacientes/novo?pedido=pedido-0001"');
    expect(words(sheet(order()))).toContain("Criar ficha");
    expect(words(sheet(order()))).not.toContain("É ");
  });
  it("loja sem fichas: a folha de sempre", () => {
    const html = sheet(order(), null);
    expect(html).not.toContain("/painel/pacientes");
    expect(words(html)).toContain("Abrir pedido");
    expect(words(html)).toContain("Pedido nº 7");
  });
});

describe("lista", () => {
  const row = (i: AgendaItem, onOpen?: () => void) => renderToStaticMarkup(createElement(ItemRow, { i, now: NOW, tz: "America/Sao_Paulo", tone: 1, showPro: false, onOpen }));
  it("com fichas o toque abre a folha; sem, o pedido continua um link", () => {
    expect(row(item(), () => {})).toContain('<button type="button"');
    expect(row(item({ kind: "order", orderId: "pedido-0001" }))).toMatch(/<a [^>]*pedido-0001/);
  });
});

describe("marcar consulta", () => {
  const seed = { day: "2027-03-08", start: 900, end: 930, proId: null };
  const draw = (over: Partial<ComponentProps<typeof VisitSheet>> = {}) =>
    renderToStaticMarkup(createElement(VisitSheet, { people, seed, client: null, clash: () => [], today: "2027-03-08", pros: [], onDraft: () => {}, onClose: () => {}, onSave: async () => null, onBlock: () => {}, ...over }));
  const picked = (html: string) => [...html.matchAll(/aria-checked="true"[^>]*>([^<]+)</g)].map((m) => m[1]);
  it("começa pelo paciente; primeira consulta é de 1 h; dá para só bloquear", () => {
    const html = draw();
    expect(html).toContain('placeholder="Nome do paciente"');
    expect(picked(html)).toEqual(["Primeira", "1h"]);
    expect(words(html)).toContain("Só bloquear o horário");
    // a lista só aparece quando se digita: nome de paciente não fica à vista no balcão
    expect(html).not.toContain("João Lima");
  });
  it("paciente que já veio: retorno de 30 min; ficha sem consulta: primeira", () => {
    expect(picked(draw({ client: people.clients[0] }))).toEqual(["Retorno", "30 min"]);
    expect(picked(draw({ client: people.clients[1] }))).toEqual(["Primeira", "1h"]);
  });
  it("com consulta sobrando no pacote: já vem do pacote, com o tempo dele, e dá para trocar", () => {
    const withPlan = (plan: number | null) => ({ ...people, clients: [{ ...people.clients[0], plan }] });
    const html = (p: ReturnType<typeof withPlan>) => draw({ people: p, client: p.clients[0] });
    expect(picked(html(withPlan(60)))).toEqual(["Do pacote", "1h"]);
    expect(words(html(withPlan(60)))).toContain("Retorno");
    // 45 min não está nos botões: o fim aparece escrito
    expect(picked(html(withPlan(45)))).toEqual(["Do pacote", "Outro"]);
    expect(html(withPlan(45))).toContain('value="15:45"');
    // pacote sem tempo cadastrado
    expect(picked(html(withPlan(null)))).toEqual(["Do pacote", "30 min"]);
    expect(words(draw({ client: people.clients[0] }))).not.toContain("Do pacote");
  });
  it("marcar de novo para quem faltou à primeira: continua sendo a primeira", () => {
    expect(picked(draw({ client: personOf(people, item({ clientId: "ficha-0002", name: "João Lima", status: "MISSED" })) }))).toEqual(["Primeira", "1h"]);
    expect(picked(draw({ client: personOf(people, item({ status: "MISSED" })) }))).toEqual(["Retorno", "30 min"]);
    expect(personOf(people, item({ clientId: null }))).toBeNull();
  });
  it("remarcar: só dia, hora e tempo", () => {
    const html = draw({ client: people.clients[0], moving: true, seed: { ...seed, end: 960 }, onBlock: undefined });
    expect(words(html)).toContain("Remarcar consulta");
    expect(picked(html)).toEqual(["1h"]);
    expect(words(html)).not.toMatch(/Só bloquear|Trocar/);
  });
});

describe("a agenda inteira", () => {
  const { AgendaView } = agendaModule;
  const day = { day: "2027-03-08", open: [[480, 1080]] as [number, number][], step: 30, pros: [], items: [item()], blocks: [] };
  const draw = (p: typeof people | null, view: "dia" | "lista" = "lista") =>
    renderToStaticMarkup(createElement(AgendaView, { view, day: day.day, days: [day], minis: [], pros: [], now: NOW.toISOString(), tz: "America/Sao_Paulo", storeName: "Consultório Exemplo", plain: 1, startPro: null, returns: [], longer: [], people: p }));
  it("sem fichas: Novo compromisso, e nada de paciente; com fichas: Nova consulta", () => {
    expect(draw(null)).toContain('aria-label="Novo compromisso"');
    expect(draw(null)).not.toMatch(/Nova consulta|aciente/);
    expect(draw(people)).toContain('aria-label="Nova consulta"');
    // a lista de nomes não fica à vista
    expect(draw(people)).not.toContain("João Lima");
  });
});
