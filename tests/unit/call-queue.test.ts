/** Retorno na tela: a sugestão na ficha, a fila "Para voltar" e a folha que chama um por um. Sem servidor. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CallAll, CallCard } from "@/components/painel/clients/call-queue";
import { ClientsList } from "@/components/painel/clients/clients-list";
import { NextVisitView } from "@/components/painel/clients/next-visit";

vi.mock("react-dom", async (load) => ({ ...(await load<object>()), createPortal: (node: ReactNode) => node }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useRouter: () => ({}) }));
vi.mock("@/app/painel/agenda/visit-actions", () => ({ saveVisit: vi.fn(), changeVisit: vi.fn() }));
vi.mock("@/app/painel/pacientes/[id]/monthly-actions", () => ({ startMonthly: vi.fn(), endMonthly: vi.fn() }));
vi.mock("@/app/painel/pacientes/return-actions", () => ({ called: vi.fn(), findSlot: vi.fn(), noReturn: vi.fn(), undoNoReturn: vi.fn() }));

const today = "2026-12-30";
const slot = { day: "2027-01-29", time: "09:00", minutes: 60, proId: null };
const lia = { name: "Lia Prado", phone: "18990000000" };
const clean = (h: string) => h.replace(/<!-- -->/g, "").replace(/&amp;/g, "&");
const words = (h: string) => clean(h).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
/** o texto que sai pronto no WhatsApp */
const message = (h: string) => decodeURIComponent(clean(h).match(/wa\.me[^"]*text=([^"]*)/)?.[1] ?? "").replace(/\+/g, " ");

describe("próxima consulta na ficha", () => {
  const next = (over: object = {}) =>
    renderToStaticMarkup(createElement(NextVisitView, { clientId: "c1", next: null, returnOn: "2027-01-29", suggestion: slot, contact: lia, today, tz: "America/Sao_Paulo", pending: false, marked: null, onMark: () => {}, ...over }));

  it("com retorno e nada marcado: a sugestão, um toque para marcar e outro horário", () => {
    const h = next();
    expect(words(h)).toContain("Sugestão: sex, 29 de jan às 09:00");
    expect(words(h)).toMatch(/Marcar Outro horário/);
    expect(clean(h)).toContain("/painel/agenda?novo=1&paciente=c1&dia=2027-01-29\"");
    expect(h).not.toContain("wa.me");
  });
  it("a sugestão diz quanto dura; outro horário abre no dia dela, senão no do retorno, nunca antes de hoje", () => {
    const link = (over: object) => clean(next(over)).match(/novo=1[^"]*/)?.[0];
    expect(words(next({ suggestion: { ...slot, minutes: 30 } }))).toContain("Sugestão: sex, 29 de jan às 09:00 · 30 min");
    expect(link({ suggestion: { ...slot, day: "2027-02-01" } })).toBe("novo=1&paciente=c1&dia=2027-02-01");
    expect(link({ suggestion: null })).toBe("novo=1&paciente=c1&dia=2027-01-29");
    for (const returnOn of ["2026-12-01", today, null]) expect(link({ suggestion: null, returnOn })).toBe("novo=1&paciente=c1");
  });
  it("acabou de marcar: avisa no WhatsApp com dia e hora, sem dizer do que se trata", () => {
    const h = next({ next: { slot: "2027-01-29|09:00" }, suggestion: null, marked: { clientId: "c1", slot: "2027-01-29|09:00" } });
    expect(words(h)).toContain("Avisar no WhatsApp");
    expect(message(h)).toMatch(/29.*09:00/);
    expect(message(h)).not.toMatch(/nutri|consulta|paciente|peso|avalia/i);
  });
  it("já estava marcada, ou sem telefone: só o dia; sem horário livre, marca pela agenda", () => {
    expect(next({ next: { slot: "2027-01-29|09:00" }, suggestion: null })).not.toContain("wa.me");
    expect(next({ next: { slot: "2027-01-29|09:00" }, suggestion: null, contact: null, marked: { clientId: "c1", slot: "2027-01-29|09:00" } })).not.toContain("wa.me");
    expect(words(next({ suggestion: null }))).toContain("Marcar consulta");
  });
});

describe("chamar de volta", () => {
  const person = { id: "c1", name: "Lia Prado", returnOn: "2026-12-20", calledOn: null, contact: lia };
  const noop = () => {};
  const card = (over: object = {}, who: object = {}) =>
    renderToStaticMarkup(createElement(CallCard, { person: { ...person, ...who }, link: "https://exemplo.test/loja/consultorio", today, slot, marked: null, busy: false, last: false, onCall: noop, onTell: noop, onMark: noop, onRenew: noop, onDrop: noop, onNext: noop, ...over }));

  it("o botão diz quantos são e some com a fila vazia", () => {
    const button = (n: number) => words(renderToStaticMarkup(createElement(CallAll, { people: Array.from({ length: n }, (_, i) => ({ ...person, id: `c${i}` })), link: null, today })));
    expect(button(2)).toContain("Chamar todos (2)");
    expect(button(1)).toContain("Chamar de volta");
    expect(button(0).trim()).toBe("");
  });
  it("uma pessoa: nome, quando era para voltar e os três caminhos; a mensagem é discreta e leva o link da loja", () => {
    const h = card();
    expect(words(h)).toContain("Lia Prado Era para voltar 20/12");
    for (const t of ["Chamar no WhatsApp", "Marcar sex, 29 de jan às 09:00", "Retorno de 1h", "Não vai voltar"]) expect(words(h)).toContain(t);
    expect(message(h)).toContain("https://exemplo.test/loja/consultorio");
    expect(message(h)).not.toMatch(/nutri|consulta|paciente|peso|avalia/i);
  });
  it("chamada há 8 dias, volta com o aviso; sem telefone, só marcar; criança, fala com o responsável", () => {
    expect(words(card({}, { returnOn: "2026-12-10", calledOn: "2026-12-22" }))).toContain("Chamado há 8 dias");
    const mute = card({}, { contact: null });
    expect(mute).not.toContain("wa.me");
    expect(words(mute)).toContain("Marcar sex, 29 de jan às 09:00");
    const child = card({}, { contact: { name: "Rosa Prado", phone: "18990000001", of: "Lia Prado" } });
    expect(words(child)).toContain("Falar com Rosa Prado");
    expect(clean(child)).toContain("5518990000001");
  });
  it("está na fila pelo acompanhamento: até quando vai, renovar com um toque e a mensagem de renovação", () => {
    const plan = { id: "p1", endsOn: "2027-01-04", text: "Acaba 04/01", months: 3 };
    const h = card({ slot: null }, { returnOn: null, plan });
    expect(words(h)).toContain("Lia Prado Acaba 04/01");
    expect(words(h)).toContain("Renovar por 3 meses");
    expect(words(h)).not.toMatch(/Marcar|Procurando/);
    expect(message(h)).toBe("Oi, Lia! Seu pacote vai até 04/01. Quer continuar? Escolha aqui: https://exemplo.test/loja/consultorio");
    // com retorno também, os dois caminhos
    expect(words(card({}, { plan }))).toMatch(/Renovar por 3 meses.*Marcar sex, 29 de jan/);
    const list = words(renderToStaticMarkup(createElement(ClientsList, { rows: [{ id: "c1", name: "Lia Prado", phone: "", returnOn: null, calledOn: "2026-12-22", lastSeenOn: null, archived: false, plan }], due: ["c1"], today })));
    expect(list).toMatch(/Chamado há 8 dias.*Acaba 04\/01/);
  });
  it("procurando horário não deixa marcar; sem horário livre, abre a agenda; marcou, avisa", () => {
    expect(card({ slot: undefined })).toMatch(/disabled[^>]*>Procurando horário/);
    expect(clean(card({ slot: null }))).toContain("/painel/agenda?novo=1&paciente=c1");
    const h = card({ marked: "2027-01-29|09:00" });
    expect(words(h)).toMatch(/Marcado: sex, 29 de jan às 09:00.*Avisar no WhatsApp.*Próxima pessoa/);
    expect(words(h)).not.toContain("Não vai voltar");
  });
  it("a lista mostra quem já foi chamado", () => {
    const row = { id: "c1", name: "Lia Prado", phone: "", returnOn: "2026-12-10", lastSeenOn: "2026-11-10", archived: false };
    const list = (calledOn: string | null) => words(renderToStaticMarkup(createElement(ClientsList, { rows: [{ ...row, calledOn }], due: [], today })));
    expect(list("2026-12-22")).toContain("Chamado há 8 dias");
    expect(list(null)).toContain("Última consulta");
    expect(list("2026-11-01")).toContain("Última consulta"); // chamado de um retorno antigo
  });
});
