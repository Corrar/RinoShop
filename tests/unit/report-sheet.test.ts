/** Folha do relatório: o que entra, o que some quando falta e o que o leitor de tela ouve. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReportSheet } from "@/components/report/report-sheet";
import { gaugeAt } from "@/components/report/gauge";
import { sheetSchema, type Sheet } from "@/lib/clients/report-data";
import { reportMessage } from "@/lib/clients/report-text";
import { assessmentSchema, clientDataSchema } from "@/lib/clients/types";
import { assess } from "@/lib/nutrition/calc";

const WHO = clientDataSchema.parse({ sex: "F", birth: "1990-05-10" });
const view = (day: string, weightG: number, more: object = {}, who = WHO) => assess(assessmentSchema.parse({ weightG, heightMm: 1650, ...more }), day, who);
const sheet = (over: Partial<Sheet> = {}): Sheet => {
  const history = over.history ?? [view("2026-10-01", 72000, { waistMm: 800 }), view("2026-12-15", 70000, { waistMm: 780, fat: { method: "BIO", pct10: 281 } })];
  return sheetSchema.parse({
    store: { name: "Espaço de Teste", logo: null, color: "#336655" },
    pro: { name: "Lia Exemplo", council: "CRN-3 12345" },
    patient: { name: "Bia Modelo" },
    number: history.length,
    history,
    weights: history.map((h) => ({ day: h.day, kg: h.weightKg })),
    note: "",
    plan: null,
    next: null,
    ...over,
  });
};
const html = (s: Sheet) => renderToStaticMarkup(createElement(ReportSheet, { sheet: s })).replace(/ |&nbsp;/g, " ");
const text = (s: Sheet) => html(s).replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("folha", () => {
  it("diz quem é, de quem é e os números com a diferença", () => {
    const t = text(sheet());
    for (const x of ["Lia Exemplo", "Nutricionista", "CRN-3 12345", "Bia Modelo", "36 anos", "15 de dezembro de 2026", "Avaliação 2", "-2,0 kg desde 01/10/26", "Ministério da Saúde", "bioimpedância"]) expect(t).toContain(x);
  });

  it("o gráfico e as réguas também são texto", () => {
    const h = html(sheet());
    expect(h).toContain('aria-label="Peso em 2 avaliações. 01/10/26: 72,0 kg. 15/12/26: 70,0 kg."');
    expect(h).toMatch(/aria-label="IMC 25,7\. Sobrepeso, de 25 a 30\."/);
    expect(h).toMatch(/aria-label="Cintura 78,0 cm\. Sem risco aumentado, abaixo de 80\."/);
  });

  it("bloco sem dado não aparece", () => {
    const t = text(sheet({ history: [view("2026-12-15", 70000)] }));
    for (const x of ["Peso no tempo", "Recado", "Próximo retorno", "Plano alimentar", "% de gordura", "desde", "Últimas"]) expect(t).not.toContain(x);
    expect(t).toContain("IMC");
  });

  it("menor de 20 anos e gestante: só os números, sem faixa nem motivo", () => {
    for (const who of [clientDataSchema.parse({ sex: "F", birth: "2012-05-10" }), clientDataSchema.parse({ sex: "F", birth: "1990-05-10", pregnant: true })]) {
      const t = text(sheet({ history: [view("2026-12-15", 70000, { waistMm: 780 }, who)] }));
      expect(t).toContain("25,7");
      expect(t).not.toMatch(/Sobrepeso|risco|gestante|grávida|Ministério/i);
    }
  });

  it("perto do corte, a diferença do IMC bate com a tabela", () => {
    const at = (day: string, weightG: number) => view(day, weightG, { heightMm: 1600 });
    const t = text(sheet({ history: [at("2026-11-20", 64050), at("2026-12-15", 63900)] }));
    expect(t).toContain("-0,06 desde 20/11/26");
    expect(t).toMatch(/IMC 25,02 24,96/);
  });

  it("gordura medida por outro método não vira diferença", () => {
    const folds = { method: "JP3", folds: { a: 200, b: 200, c: 250 } };
    const t = text(sheet({ history: [view("2026-10-01", 72000, { fat: folds }), view("2026-12-15", 72000, { fat: { method: "BIO", pct10: 281 } })] }));
    expect(t.match(/desde 01\/10\/26/g)).toHaveLength(2); // peso e IMC
    expect(t).toContain("três dobras (Pollock) em 01/10/26");
  });

  it("recado, retorno e plano na segunda folha", () => {
    const s = sheet({ note: "Beba água.\nDurma bem.", next: { day: "2027-01-22", time: "14:00" }, plan: { day: "2026-12-15", notes: "Sem pressa.", meals: [{ time: "08:00", name: "Café da manhã", text: "Pão e ovo", swap: "Tapioca" }] } });
    const t = text(s);
    for (const x of ["Durma bem.", "Sexta, 22 de janeiro, às 14:00", "Plano alimentar", "08:00", "Pão e ovo", "Pode trocar por", "Tapioca", "Sem pressa."]) expect(t).toContain(x);
    // em tela estreita, a hora desce junto com o "às"
    expect(renderToStaticMarkup(createElement(ReportSheet, { sheet: s }))).toContain("às\u00a014:00");
    const h = html(s);
    expect(h.match(/<section[^>]*data-page/g)).toHaveLength(2);
    expect(h).toContain("break-before-page");
    expect(h).toMatch(/@page\s*{[^}]*size:\s*A4/);
  });

  it("o texto dela nunca vira HTML", () => {
    expect(html(sheet({ note: "<img src=x onerror=alert(1)>" }))).not.toContain("<img src=x");
  });

  it("nada na folha vem de fora do site", () => {
    const own = "/api/uploads/logo.webp";
    expect(html(sheet({ store: { name: "Espaço", logo: own, color: "#336655" } }))).not.toMatch(/(?:src|href)="https?:/);
  });
});

describe("régua", () => {
  const bands = [{ label: "a", from: null, to: 18.5 }, { label: "b", from: 18.5, to: 25 }, { label: "c", from: 25, to: null }];
  it("o marcador fica dentro do pedaço certo, sem encostar nas pontas", () => {
    const at = (value: number, band: number) => gaugeAt({ value, band, bands });
    expect(at(21.75, 1)).toBeCloseTo(0.5);
    expect(at(18.5, 1)).toBeCloseTo(1 / 3);
    expect(at(5, 0)).toBeGreaterThan(0.02);
    expect(at(5, 0)).toBeLessThan(at(18, 0));
    expect(at(90, 2)).toBeLessThan(0.98);
    expect(at(26, 2)).toBeLessThan(at(30, 2));
  });
});

describe("mensagem e privacidade", () => {
  it("a mensagem só tem o primeiro nome e o link", () => {
    expect(reportMessage("Bia Modelo da Silva", "https://x.test/r")).toBe("Olá, Bia! Seu relatório está pronto: https://x.test/r");
    expect(reportMessage("(42) paciente", "https://x.test/r")).toBe("Olá! Seu relatório está pronto: https://x.test/r");
  });

  it("a página do paciente não fica guardada no aparelho", () => {
    const saved = /const SAVED_PATH = \/(.+)\/;/.exec(readFileSync("public/sw.js", "utf8"));
    expect(saved).not.toBeNull();
    expect(new RegExp(saved![1]).test("/relatorio/abc")).toBe(false);
    expect(new RegExp(saved![1]).test("/pedido/abc")).toBe(true);
    // sem a casca do site, que marca as páginas que o aparelho pode guardar
    expect(readFileSync("src/app/relatorio/[id]/page.tsx", "utf8")).not.toMatch(/OfflineCopy|SiteChrome/);
  });

  it("fora dos buscadores, sem referência e com título que não conta nada", async () => {
    const { metadata } = await import("@/app/relatorio/[id]/page");
    expect(metadata).toMatchObject({ title: "Relatório", robots: { index: false, follow: false }, referrer: "no-referrer" });
  });
});
