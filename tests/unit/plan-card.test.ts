/** O cartão "Acompanhamento" da ficha em cada situação. Sem servidor. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PlanCard, type PlanCardProps } from "@/components/painel/clients/plan-card";
import type { ClientPlanView } from "@/lib/clients/plan";
import { bookedToast, daysText } from "@/lib/clients/plan-rules";
import { datesMessage } from "@/lib/clients/return-text";

vi.mock("@/app/painel/pacientes/[id]/monthly-actions", () => ({}));

const today = "2027-01-05";
const plan: ClientPlanView = {
  id: "p1", orderId: null, name: "Acompanhamento nutricional", months: 3, visits: 3, startsOn: "2026-12-30", endsOn: "2027-03-30",
  done: 1, booked: 0, left: 2, days: ["2026-12-30"], next: ["2027-01-30", "2027-02-28"], far: 0, ending: false, after: null, ahead: [],
};
const html = (over: Partial<PlanCardProps> = {}) => renderToStaticMarkup(createElement(PlanCard, { clientId: "c1", plan, today, ...over })).replace(/<!-- -->/g, "");
const words = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const view = (over: Partial<ClientPlanView>, rest: Partial<PlanCardProps> = {}) => words(html({ plan: { ...plan, ...over }, ...rest }));

describe("cartão Acompanhamento", () => {
  it("sem nenhum: um toque na duração", () => {
    const h = html({ plan: null });
    for (const n of ["1 mês", "3 meses", "6 meses", "12 meses"]) expect(h).toContain(`aria-label="Começar ${n}"`);
    expect(h.match(/h-11/g)).toHaveLength(4);
  });
  it("no meio: quantas já foram e marcar as próximas, sem convite para renovar", () => {
    const t = view({});
    expect(t).toContain("Acompanhamento nutricional 1 de 3 consultas até 30/03");
    expect(t).toContain("Marcar as próximas");
    expect(t).not.toContain("Renovar");
    expect(view({ next: ["2027-01-30"], left: 1 })).toContain("Marcar a próxima");
    expect(view({ next: [], left: 0, booked: 2 })).not.toContain("Marcar");
  });
  it("a palavra é a da profissão", () => {
    expect(view({}, { word: ["aula", "aulas"] })).toContain("1 de 3 aulas");
  });
  it("acabando: renovar por igual com um toque; já renovado, diz até quando", () => {
    expect(view({ ending: true })).toContain("Renovar por 3 meses");
    const t = view({ after: "2027-06-30" });
    expect(t).toContain("Renovado até 30/06");
    expect(t).not.toContain("Renovar por");
  });
  it("sem número combinado, oferece dizer quantas; além de 1 ano, diz até onde a agenda abre", () => {
    expect(view({ visits: null, left: null, next: [] })).toContain("Dizer quantas consultas");
    expect(view({ next: [], far: 2 })).toContain("Faltam 2 que ainda não dá para marcar: a agenda abre até 1 ano à frente.");
  });
  it("cancelado com consulta marcada: diz os dias, desmarcar ou manter", () => {
    const booked = [{ id: "v1", slot: "2027-02-10|09:00" }, { id: "v2", slot: "2027-03-10|09:00" }];
    const t = view({}, { plan: null, left: { planId: "p0", why: "cancelled", booked } });
    expect(t).toContain("O pacote foi cancelado Ainda há 2 consultas marcadas: 10/02 e 10/03. Desmarcar Manter");
    expect(words(html({ plan: null, left: { planId: "p0", why: "ended", booked: booked.slice(0, 1) } }))).toContain("O acompanhamento foi encerrado Ainda há 1 consulta marcada: 10/02.");
  });
  it("as que ficaram de fora: a ficha diz por quê, com o acompanhamento ainda valendo", () => {
    const booked = [{ id: "v1", slot: "2027-02-10|09:00" }];
    const t = (why: "outside" | "extra" | "moved") => view({}, { left: { planId: "p0", why, booked } });
    expect(t("outside")).toContain("O começo do pacote mudou de dia 1 consulta marcada ficou de fora: 10/02. Desmarcar Manter");
    expect(t("extra")).toContain("Há consulta marcada além do pacote 1 consulta marcada ficou de fora: 10/02.");
    expect(t("moved")).toContain("O pacote saiu desta ficha Ainda há 1 consulta marcada: 10/02.");
    expect(view({}, { left: { planId: "p0", why: "extra", booked: [...booked, { id: "v2", slot: "2027-03-10|09:00" }] }, word: ["aula", "aulas"] })).toContain("Há aulas marcadas além do pacote 2 aulas marcadas ficaram de fora: 10/02 e 10/03.");
  });
  it("marcadas: os dias escritos e Mandar as datas, com texto que não diz do que se trata", () => {
    const ahead = ["2027-01-30|09:00", "2027-02-28|09:00", "2027-03-15|14:30"];
    const contact = { name: "Bruna Reis", phone: "18990000000" };
    const h = html({ plan: { ...plan, booked: 3, next: [], left: 0, ahead }, contact });
    expect(words(h)).toContain("Próximas: 30/01, 28/02 e 15/03");
    expect(words(h)).toContain("Mandar as datas");
    const text = decodeURIComponent(h.replace(/&amp;/g, "&").match(/wa\.me[^"]*text=([^"]*)/)![1]);
    expect(text).toBe("Oi, Bruna! Seus próximos horários estão marcados:\n• sábado, 30/01, às 09:00\n• domingo, 28/02, às 09:00\n• segunda, 15/03, às 14:30\nSe precisar mudar, é só avisar.");
    expect(text).not.toMatch(/nutri|consulta|acompanha|paciente|pacote|retorno/i);
    // sem telefone, no arquivo ou sem nada marcado por ela: não tem o que mandar
    for (const over of [{ contact: null }, { archived: true }, { plan }] as Partial<PlanCardProps>[]) expect(html({ plan: { ...plan, ahead }, contact, ...over })).not.toContain("wa.me");
    expect(words(html({ plan: { ...plan, ahead: ahead.slice(0, 1) }, contact }))).toMatch(/Próxima: 30\/01 .*Mandar a data/);
  });
  it("com o responsável: a mensagem diz de quem são os horários", () => {
    expect(datesMessage({ name: "Rosa Lima", phone: "18990000000", of: "Nina Lima" }, ["2027-01-30|09:00", "2027-02-28|09:00"])).toContain("Oi, Rosa! Os próximos horários de Nina estão marcados:");
  });
  it("a linha quebra antes de até, sem ponto solto no começo", () => {
    const h = html({ plan: { ...plan, months: 12, visits: 12, endsOn: "2028-01-05" } });
    expect(words(h)).toContain("1 de 12 consultas até 05/01/2028");
    expect(words(h)).not.toContain("·");
  });
  it("no arquivo: só leitura", () => {
    expect(html({ archived: true })).not.toContain("<button");
    expect(html({ archived: true, plan: null })).toBe("");
  });
  it("o aviso de marcar escreve os dias", () => {
    const b = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `v${i}`, slot: `2027-0${i + 1}-10|09:00` }));
    expect(bookedToast(b(5), today)).toBe("5 consultas marcadas: 10/01, 10/02, 10/03, 10/04 e 10/05.");
    expect(bookedToast(b(1), today, ["sessão", "sessões"])).toBe("1 sessão marcada: 10/01.");
    expect(bookedToast(b(8), today)).toBe("8 consultas marcadas: 10/01, 10/02, 10/03, 10/04, 10/05 e mais 3.");
  });
  it("muitos dias: os três primeiros e quantos mais", () => {
    const d = (n: number) => Array.from({ length: n }, (_, i) => `2027-0${i + 1}-10`);
    expect(daysText(d(4), today)).toBe("10/01, 10/02, 10/03 e 10/04");
    expect(daysText(d(6), today)).toBe("10/01, 10/02, 10/03 e mais 3");
    // mais de 6 meses à frente, já no outro ano: em ordem, o ano só ocupa espaço
    expect(daysText(["2027-12-20", "2028-01-03"], today)).toBe("20/12 e 03/01");
  });
});
