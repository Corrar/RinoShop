/** Perfil do app do motoboy: o que cada pessoa lê e para onde cada bloco leva. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CourierProfilePage } from "@/lib/courier/queries-courier";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("@/app/(site)/motoboys/actions", () => ({}));
vi.mock("@/app/(auth)/actions", () => ({ logout: "/sair" }));
vi.mock("@/app/painel/pedidos/actions", () => ({}));
const { NetworkProfile } = await import("@/components/motoboy-app/profile/network-profile");
const { FixedProfile } = await import("@/components/motoboy-app/profile/fixed-profile");
const { AppRows } = await import("@/components/motoboy-app/profile/app-rows");

const plain = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const NOW = "2026-12-27T15:00:00.000Z";
const TITLES: Record<string, string> = { APPROVED: "Na rede", PENDING: "Em conferência", FIX: "Falta corrigir", PAUSED: "Pausado", CNH_EXPIRED: "CNH vencida", DRAFT: "Rascunho" };
const view = (key: string, more: Partial<CourierProfilePage> = {}): CourierProfilePage => ({
  id: "p1", name: "Ivo", photo: null, situation: { key, title: TITLES[key], text: "Texto da situação.", canAccept: key === "APPROVED", soon: false, answered: false }, canAskPerson: false, checking: false, changeAnswer: null,
  check: null, asks: key === "FIX" ? [{ text: "O nome não é o da CNH.", files: [], field: "name" }] : [], selfieCode: null,
  city: "Rinópolis", alsoServes: ["Tupã"], week: [], available: true, awayUntil: null, checkedAt: null, cnhExpires: "2029-05-10", items: [], missing: [], missingText: "Falta: curso de motofrete.", hasBike: true, bikeModel: "Honda CG 160", plate: "EXE1P01", hasBag: true,
  dailyFrom: 8000, deliveryFrom: null, pixSet: true, pixChangedAt: null, record: { days: 0, stores: 0, again: 0, reviewed: 0 } as unknown as CourierProfilePage["record"], absences: [], ...more,
});
type Props = Parameters<typeof NetworkProfile>[0];
const screen = (key: string, more: Partial<CourierProfilePage> = {}, props: Partial<Props> = {}) =>
  renderToStaticMarkup(h(NetworkProfile, { view: view(key, more), account: "Ivo Prado", phone: "18900000009", bikeColor: "preta", emergency: "NOT_ASKED", pausedUntil: null, caseInfo: { id: null, due: null, said: false, appeal: null }, on: true, tz: "America/Sao_Paulo", now: NOW, ...props }));

describe("quem é da rede", () => {
  it("aprovado: dados, valores e a edição que já existe; a falta de curso só aparece", () => {
    const html = screen("APPROVED");
    const text = plain(html);
    for (const t of ["Aprovado", "Disponível", "(18) 90000-0009", "Rinópolis e Tupã", "Honda CG 160, preta, placa EXE1P01", "Diária a partir de R$ 80", "10/05/2029", "Chave Pix", "Você pode trabalhar assim mesmo."]) expect(text.replace(/\u00a0/g, " ")).toContain(t);
    expect(html.match(/href="\/motoboy\/cadastro"/g)!.length).toBeGreaterThanOrEqual(2);
  });
  it("em conferência: não oferece mudar o que o servidor recusa", () => {
    const html = screen("PENDING");
    expect(plain(html)).toContain("Em conferência");
    expect(plain(html)).toContain("Dá para mudar depois da resposta.");
    expect(html).not.toContain('href="/motoboy/cadastro"');
    expect(plain(html)).not.toContain("Disponível");
  });
  it("a corrigir: um botão só para corrigir", () => {
    expect(plain(screen("FIX"))).toContain("Corrigir agora");
    expect(screen("FIX").match(/href="\/motoboy\/cadastro[^"]*"/g)).toHaveLength(1);
  });
  it("pausado: até quando, e o lado dele na própria tela", () => {
    const html = screen("PAUSED", {}, { pausedUntil: "2026-12-29T20:54:00.000Z", caseInfo: { id: "c1", due: "03/01 às 12h", said: false, appeal: null } });
    expect(plain(html)).toContain("Pausado até 29/12 às 17h54");
    expect(html).toMatch(/id="relato"[\s\S]*<textarea/);
    expect(html).not.toContain("/motoboys/meu");
    expect(plain(html)).not.toContain("Você pode trabalhar assim mesmo.");
  });
  it("na rede com relato aberto: também conta o lado dele, uma vez só", () => {
    const html = screen("APPROVED", {}, { caseInfo: { id: "c1", due: null, said: false, appeal: null } });
    expect(plain(html)).toContain("Relato sobre você");
    expect(html.match(/<textarea/g)).toHaveLength(1);
  });
  it("rede desligada: não oferece mandar dado novo", () => {
    expect(screen("APPROVED", {}, { on: false })).not.toContain('href="/motoboy/cadastro"');
    expect(screen("FIX", {}, { on: false })).not.toContain('href="/motoboy/cadastro"');
  });
  it("falta com prazo aberto vem antes dos dados", () => {
    const absence = { dayId: "d", dealId: "x", storeName: "Loja X", when: "ontem, 18h às 23h", reply: null, canAnswer: true, answerUntil: "2026-12-28T15:00:00.000Z" };
    const html = screen("APPROVED", { absences: [absence] });
    expect(html.match(/id="faltas"/g)).toHaveLength(1);
    expect(html.indexOf('id="faltas"')).toBeLessThan(html.indexOf("Meus dados"));
    const old = screen("APPROVED", { absences: [{ ...absence, canAnswer: false }] });
    expect(old.indexOf('id="faltas"')).toBeGreaterThan(old.indexOf("Meus dados"));
  });
  it("contato de emergência: diz se existe, sem mostrar quem é", () => {
    expect(plain(screen("APPROVED"))).toContain("primeiro trabalho");
    expect(plain(screen("APPROVED", {}, { emergency: "SAVED" }))).toContain("Guardado");
    expect(plain(screen("APPROVED", {}, { emergency: "NONE" }))).toContain("Você não informou");
    // dá para guardar antes do primeiro trabalho, trocar e apagar
    expect(plain(screen("APPROVED"))).toContain("Informar");
    expect(plain(screen("APPROVED", {}, { emergency: "SAVED" }))).toMatch(/Trocar[\s\S]*Contato de emergência|Contato de emergência[\s\S]*Trocar/);
  });
});

const store = (name: string, endsAt: string | null) => ({ id: name, name, slug: "x", logoUrl: null, brandColor: "#333", city: "Rinópolis", state: "SP", whatsapp: "18900000001", phone: null, endsAt });
describe("entregador fixo, sem cadastro na rede", () => {
  const html = (invite: boolean, stores = [store("Loja A", null), store("Loja B", "2027-01-11T02:59:59.999Z")]) => renderToStaticMarkup(h(FixedProfile, { name: "Elias Moura", stores, now: NOW, invite }));
  it("nome, lojas e o prazo de cada uma", () => {
    const text = plain(html(true));
    for (const t of ["Elias Moura", "Loja A", "Loja B", "Até domingo, 10/01"]) expect(text).toContain(t);
    expect(text).not.toMatch(/Pix|CNH|CPF/);
  });
  it("o convite não promete trabalho e some com a rede desligada", () => {
    expect(html(true)).toContain('href="/motoboys"');
    expect(plain(html(true))).not.toMatch(/ganhe|renda|garant|emprego/i);
    expect(html(false)).not.toContain('href="/motoboys"');
  });
  it("prazo acabou com entrega aberta, e sem loja nenhuma", () => {
    expect(plain(html(true, [store("Loja A", "2026-12-27T14:00:00.000Z")]))).toContain("O prazo acabou. Termine a entrega que está aberta.");
    expect(plain(html(true, []))).toContain("Você não está em nenhuma loja agora.");
  });
});

describe("para todos", () => {
  it("tema, privacidade, suporte, conta, Vitraa e sair", () => {
    const html = renderToStaticMarkup(h(AppRows, { supportPhone: "18900000005", supportEmail: "" }));
    for (const s of ["Tema", "Privacidade", "Falar com o Vitraa", "Minha conta", "Ir para o Vitraa", "Sair da conta"]) expect(plain(html)).toContain(s);
    expect(html).toContain('href="https://wa.me/5518900000005');
    expect(html).toContain('href="/privacidade"');
    expect(renderToStaticMarkup(h(AppRows, { supportPhone: "", supportEmail: "" }))).toContain('href="/ajuda"');
  });
});
