/** Ficha do paciente: o que aparece em cada situação, sem servidor. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ClientForm } from "@/components/painel/clients/client-form";
import { ClientSheet, type SheetProps } from "@/components/painel/clients/client-sheet";
import { ClientsList } from "@/components/painel/clients/clients-list";
import { WeightChart, chartPoints } from "@/components/painel/clients/weight-chart";
import { assessmentSchema, clientDataSchema, planSchema } from "@/lib/clients/types";

vi.mock("@/app/painel/pacientes/[id]/monthly-actions", () => ({}));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useRouter: () => ({}) }));
vi.mock("@/app/painel/pacientes/actions", () => ({ archiveClient: async () => ({ ok: true }), saveClientForm: async () => null, removeClient: async () => ({ ok: true }) }));
vi.mock("@/app/painel/agenda/visit-actions", () => ({ saveVisit: vi.fn(), changeVisit: vi.fn() }));

const at = new Date("2026-12-30T12:00:00Z");
const measure = (id: string, day: string, weightG: number, over = {}) => ({
  id,
  clientId: "c1",
  day,
  createdAt: at,
  updatedAt: at,
  kind: "NUTRI" as const,
  data: assessmentSchema.parse({ weightG, heightMm: 1650, ...over }),
});
const base: SheetProps = {
  client: { id: "c1", name: "Lia Prado", phone: "18990000000", returnOn: null, lastSeenOn: null, archived: false, broken: false, createdAt: at, data: clientDataSchema.parse({ birth: "1990-05-10", sex: "F", goal: "Dormir melhor" }) },
  assessments: [],
  plans: [],
  reports: [],
  unread: 0,
  hasVisits: false,
  next: null,
  today: "2026-12-30",
  tz: "America/Sao_Paulo",
};
const html = (over: Partial<SheetProps> = {}) => renderToStaticMarkup(createElement(ClientSheet, { ...base, ...over })).replace(/<!-- -->/g, "");

describe("ficha", () => {
  it("com retorno, já sugere o horário livre; no arquivo, não convida a marcar", () => {
    const suggestion = { day: "2027-01-29", time: "09:00", minutes: 60, proId: null };
    expect(html({ client: { ...base.client, returnOn: "2027-01-29" }, suggestion })).toContain("Sugestão: sex, 29 de jan às 09:00");
    expect(html({ client: { ...base.client, archived: true } })).not.toContain("novo=1");
  });

  it("vazia: convida a avaliar, pode apagar, não oferece relatório nem gráfico", () => {
    const h = html();
    expect(h).toContain("36 anos");
    expect(h).toContain("Dormir melhor");
    expect(h).toContain("/painel/pacientes/c1/avaliar");
    expect(h).toContain("/painel/agenda?novo=1&amp;paciente=c1");
    expect(h).toContain("Apagar");
    expect(h).not.toContain("/c1/relatorio");
    expect(h).not.toContain("<table");
  });

  it("uma avaliação mostra o peso sem gráfico; a segunda traz a variação, o gráfico e a tabela", () => {
    const one = html({ assessments: [measure("a1", "2026-11-10", 74_000)] });
    expect(one).toContain("74,0 kg");
    expect(one).not.toContain("<table");
    expect(one).not.toContain("Apagar");
    expect(one).toContain("/c1/relatorio");

    const two = html({ assessments: [measure("a2", "2026-12-30", 72_400), measure("a1", "2026-11-10", 74_000)] });
    expect(two).toContain("-1,6 kg");
    expect(two).toContain("desde 10/11");
    expect(two).toContain("<table");
  });

  it("anulada fica no histórico, mas sai do peso atual e do gráfico", () => {
    const h = html({ assessments: [measure("a2", "2026-12-30", 172_400, { voidedAt: at.toISOString() }), measure("a1", "2026-11-10", 74_000)] });
    expect(h).toContain("Anulada");
    expect(h).not.toContain("<table");
    expect(h).toMatch(/Peso atual[\s\S]{0,200}74,0/);
  });

  it("linha do tempo do mais novo para o mais antigo, com avaliação, plano e relatório", () => {
    const h = html({
      assessments: [measure("a1", "2026-11-10", 74_000, { conduct: "Mais água" })],
      plans: [{ id: "p1", clientId: "c1", day: "2026-11-20", createdAt: at, updatedAt: at, kind: "PLAN", data: planSchema.parse({ meals: [{ time: "07:00", name: "Café" }] }) }],
      reports: [{ id: "r1", createdAt: new Date("2026-12-01T12:00:00Z"), openedAt: at }],
    });
    const [r, p, a] = ["Aberto pelo paciente", "Plano alimentar", "Mais água"].map((t) => h.indexOf(t));
    expect(r).toBeGreaterThan(-1);
    expect(p).toBeGreaterThan(r);
    expect(a).toBeGreaterThan(p);
    expect(h).toContain("/c1/avaliar?corrigir=a1");
  });

  it("perto do corte, o IMC sai igual ao do relatório", () => {
    const h = html({ assessments: [measure("a1", "2026-12-15", 63_900, { heightMm: 1600 })] });
    expect(h.match(/24,96/g)).toHaveLength(2); // no alto e no histórico
    expect(h).not.toContain("25,0");
  });

  it("gestante vale a do dia: parto não muda a avaliação de antes", () => {
    const folds = { method: "JP3", folds: { a: 200, b: 200, c: 200 }, sex: "F" };
    // 24,96 só ganha a segunda casa quando há faixa
    const was = html({ assessments: [measure("a1", "2026-12-15", 63_900, { heightMm: 1600, pregnant: true, fat: folds })] });
    expect(was).not.toMatch(/24,96|Gordura/);
    const now = { ...base.client, data: { ...base.client.data, pregnant: true } };
    const before = html({ client: now, assessments: [measure("a1", "2026-12-15", 63_900, { heightMm: 1600, pregnant: false, fat: folds })] });
    expect(before).toContain("24,96");
    expect(before).toContain("Gordura");
  });

  it("sexo corrigido depois das dobras: o histórico pede para medir de novo", () => {
    const fat = (sex: "F" | "M") => html({ assessments: [measure("a1", "2026-12-15", 63_900, { fat: { method: "JP3", folds: { a: 200, b: 200, c: 200 }, sex } })] });
    expect(fat("M")).toContain("Meça as dobras de novo");
    expect(fat("F")).not.toContain("Meça as dobras de novo");
  });

  it("plano só com trocas mostra as trocas", () => {
    const h = html({ plans: [{ id: "p1", clientId: "c1", day: "2026-11-20", createdAt: at, updatedAt: at, kind: "PLAN", data: planSchema.parse({ meals: [{ time: "15:00", name: "Lanche", swap: "1 iogurte ou 1 fruta" }] }) }] });
    expect(h).toContain("Pode trocar por: 1 iogurte ou 1 fruta");
  });

  it("já teve relatório: o caminho até ele, onde se cancela o link, continua sem avaliação e com a ficha ilegível", () => {
    const reports = [{ id: "r1", createdAt: at, openedAt: null }];
    expect(html({ reports, assessments: [measure("a1", "2026-12-15", 70_000, { voidedAt: at.toISOString() })] })).toContain("/c1/relatorio");
    expect(html({ reports, client: { ...base.client, broken: true } })).toContain("/c1/relatorio");
    expect(html({ client: { ...base.client, broken: true } })).not.toContain("/c1/relatorio");
  });

  it("ficha que não abriu avisa e não deixa editar nem avaliar", () => {
    const h = html({ client: { ...base.client, broken: true } });
    expect(h).toContain("não abriu");
    expect(h).not.toContain("/c1/editar");
    expect(h).not.toContain("/c1/avaliar");
    expect(h).not.toContain("Apagar");
  });

  it("arquivada: volta para a lista, sem marcar consulta", () => {
    const h = html({ client: { ...base.client, archived: true } });
    expect(h).toContain("Tirar do arquivo");
    expect(h).not.toContain("novo=1");
  });

  it("o WhatsApp abre com texto neutro; sem número do paciente, vai para o responsável", () => {
    const h = html();
    expect(h).toContain("wa.me/5518990000000");
    expect(decodeURIComponent(h)).not.toMatch(/text=[^"]*(consulta|peso|nutri|avalia|plano|relat)/i);
    const kid = { ...base.client, phone: "", data: clientDataSchema.parse({ birth: "2015-01-01", guardian: { name: "Rui Prado", phone: "18991112222" } }) };
    expect(html({ client: kid })).toContain("wa.me/5518991112222");
  });

  it("não usa palavras que o app não pode prometer", () => {
    expect(html({ assessments: [measure("a2", "2026-12-30", 72_400), measure("a1", "2026-11-10", 74_000)] })).not.toMatch(/prontu[áa]rio|validade legal|antes e depois|—|–/i);
  });
});

describe("gráfico do peso", () => {
  const points = [{ day: "2026-01-01", kg: 80 }, { day: "2026-01-31", kg: 78 }, { day: "2026-04-11", kg: 75 }];
  it("a distância no eixo é a dos dias, e maior peso fica mais alto", () => {
    const p = chartPoints(points);
    expect(p.map((x) => x.x)).toEqual([0, 30, 100]);
    expect(p[0].y).toBeLessThan(p[1].y);
    expect(p[1].y).toBeLessThan(p[2].y);
  });
  it("peso igual, ou duas no mesmo dia, não quebram a conta", () => {
    expect(chartPoints([{ day: "2026-01-01", kg: 70 }, { day: "2026-02-01", kg: 70 }]).map((p) => p.y)).toEqual([50, 50]);
    expect(chartPoints([{ day: "2026-01-01", kg: 70 }, { day: "2026-01-01", kg: 71 }]).map((p) => p.x)).toEqual([0, 100]);
  });
  it("valores nas duas pontas e tabela com todos", () => {
    const h = renderToStaticMarkup(createElement(WeightChart, { points, today: "2026-12-30" }));
    expect(h.match(/<tr/g)?.length).toBe(4);
    expect(h).toContain("80,0 kg");
    expect(h).toContain("75,0 kg");
  });
});

describe("lista", () => {
  const rows = [{ id: "c1", name: "Lia Prado", phone: "", returnOn: "2026-12-30", lastSeenOn: "2026-11-10", archived: false }, { id: "c2", name: "Bia Nunes", phone: "", returnOn: null, lastSeenOn: null, archived: false }];
  it("mostra nome, última consulta e retorno", () => {
    const h = renderToStaticMarkup(createElement(ClientsList, { rows, due: ["c1"], today: "2026-12-30" })).replace(/<!-- -->/g, "");
    expect(h).toContain("/painel/pacientes/c1");
    expect(h).toContain("Última consulta 10/11");
    expect(h).toContain("Voltar hoje");
    expect(h).toContain("Sem avaliação ainda");
  });
});

describe("formulário", () => {
  const form = (birth: string | null, sex: "F" | "M" | null = null) =>
    renderToStaticMarkup(createElement(ClientForm, { client: { name: "", phone: "", data: clientDataSchema.parse({ birth, sex }) }, today: "2026-12-30" }));
  it("menor de 18 pede o responsável; homem não vê gestante; todo telefone tem rótulo", () => {
    expect(form("2010-01-01")).toContain("Responsável");
    expect(form("1990-01-01")).not.toContain("Responsável");
    expect(form(null, "M")).not.toContain("Gestante");
    expect(form(null, "F")).toContain("Gestante");
    for (const id of ["phone", "guardianPhone"]) expect(form("2010-01-01")).toMatch(new RegExp(`for="${id}"[\\s\\S]*id="${id}"`));
  });
});

describe("próxima consulta", () => {
  it("em tela estreita, a hora desce junto com o \"às\"", () => {
    expect(html({ next: { slot: "2027-01-04|09:00", minutes: 60 } })).toContain("Segunda, 04/01, às\u00a009:00");
  });
});
