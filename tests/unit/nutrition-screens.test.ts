/** Telas de avaliar e de plano: o que aparece para cada pessoa. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), unstable_rethrow: () => {}, unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/app/painel/pacientes/[id]/avaliar/actions", () => ({ saveAssessment: async () => null, voidEntry: async () => ({ ok: true }) }));
vi.mock("@/app/painel/pacientes/[id]/plano/actions", () => ({ savePlan: async () => null }));

import { AssessForm } from "@/components/painel/nutrition/assess-form";
import { PlanForm } from "@/components/painel/nutrition/plan-form";
import { VoidButton } from "@/components/painel/nutrition/void-button";
import { assessmentSchema } from "@/lib/clients/types";
import { blankForm, type AssessForm as Form } from "@/lib/nutrition/form";
import { fillMeals } from "@/lib/nutrition/meals";

const TODAY = "2026-12-30";
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
type Props = Parameters<typeof AssessForm>[0];
const assess = (form: Partial<Form> = {}, props: Partial<Props> = {}) =>
  renderToStaticMarkup(
    createElement(AssessForm, {
      clientId: "paciente-1",
      person: { birth: "1990-05-10", sex: "F", pregnant: false },
      past: [],
      start: { ...blankForm(TODAY), ...form },
      today: TODAY,
      returnOn: null,
      ...props,
    }),
  );
const past = [{ day: "2026-11-30", a: assessmentSchema.parse({ weightG: 74_000, heightMm: 1650, waistMm: 820 }) }];

describe("avaliar", () => {
  it("começa sem IMC; com peso e altura mostra o número, a faixa e a fonte", () => {
    expect(text(assess())).not.toContain("IMC");
    const t = text(assess({ weight: "72,4", height: "165" }));
    expect(t).toContain("26,6");
    expect(t).toContain("Sobrepeso");
    expect(t).toContain("Faixa de peso: 50,4 kg a 67,8 kg");
    expect(t).toContain("Ministério da Saúde");
  });

  it("menor de 20, gestante e sem nascimento: IMC sem faixa", () => {
    const show = (person: Props["person"]) => text(assess({ weight: "72,4", height: "165" }, { person }));
    for (const [person, why] of [
      [{ birth: "2010-01-01", sex: "F", pregnant: false }, "Menor de 20"],
      [{ birth: "1990-05-10", sex: "F", pregnant: true }, "Gestante"],
      [{ birth: null, sex: "F", pregnant: false }, "Preencha o nascimento"],
    ] as const) {
      const t = show(person);
      expect(t).toContain("26,6");
      expect(t).toContain(why);
      expect(t).not.toMatch(/Sobrepeso|Faixa de peso/);
    }
  });

  it("valor anterior com a diferença, e aviso para número estranho sem travar o botão", () => {
    const html = assess({ weight: "72,4", height: "165" }, { past });
    expect(text(html)).toContain("Antes 74,0 (-1,6)");
    expect(text(html)).toContain("Antes 82,0");
    expect(text(html)).not.toContain("Confira");
    const odd = assess({ weight: "27,4", height: "165" }, { past });
    expect(text(odd)).toContain("Confira: mudou 46,6 kg.");
    expect(odd).not.toMatch(/<button[^>]*type="submit"[^>]*disabled/);
  });

  it("todo campo de número abre o teclado decimal com letra de 16 px", () => {
    const inputs = assess().match(/<input[^>]*inputMode="decimal"[^>]*>/g) ?? [];
    expect(inputs.length).toBe(9);
    expect(inputs.every((i) => i.includes("text-[16px]"))).toBe(true);
  });

  it("dobras: os nomes do sexo da pessoa, o resultado, e o motivo quando não dá", () => {
    const folds = { weight: "72,4", height: "165", fat: "JP3", foldA: "20", foldB: "20", foldC: "20" } as const;
    expect(text(assess(folds))).toContain("Supra-ilíaca");
    expect(text(assess(folds))).toMatch(/2\d,\d%\. \S+ kg de gordura e \S+ kg de massa magra/);
    expect(text(assess(folds, { person: { birth: "1990-05-10", sex: "M", pregnant: false } }))).toContain("Peitoral");
    const none = assess(folds, { person: { birth: "1990-05-10", sex: null, pregnant: false } });
    expect(text(none)).toContain("Preencha o sexo na ficha");
    // corrigir a conduta não pode apagar as dobras guardadas
    expect(none).toMatch(/type="hidden" name="foldA" value="20"/);
  });

  it("corrigir: mostra anular e não mexe no retorno; a de antes da última nem fala dele", () => {
    const editing = { id: "avaliacao-1", voided: false };
    const html = assess({ weight: "72" }, { editing, returnOn: "2027-01-20" });
    expect(text(html)).toContain("Anular avaliação");
    expect(text(html)).toContain("Retorno marcado para 20/01/2027.");
    expect(html).toMatch(/name="back" value=""/);
    expect(assess({ weight: "72", day: "2026-10-01" }, { editing, past })).not.toContain('name="back"');
    expect(assess({ weight: "72" }, { editing: { ...editing, voided: true } })).not.toContain('name="back"');
    expect(text(assess({}, { editing: { ...editing, voided: true } }))).toContain("Desfazer anulação");
  });

  it("nova com retorno marcado mais à frente: avisa que ele sai", () => {
    expect(text(assess({}, { returnOn: "2027-01-20", past }))).toContain("O retorno de 20/01/2027 sai.");
  });
});

it("o prazo já vem com o último usado para a pessoa; corrigindo, nada vem marcado", () => {
  const picked = (html: string) => html.match(/aria-checked="true"[^>]*>(\d+|Não)</)?.[1];
  expect(picked(assess({}, { lastBack: "45" }))).toBe("45");
  expect(text(assess({}, { lastBack: "45" }))).toContain("Retorno em 13/02/2027.");
  expect(picked(assess())).toBe("Não");
  expect(assess({}, { lastBack: "45", editing: { id: "a1", voided: false } })).toContain('name="back" value=""');
});

it("avaliação de antes da última: não fala do retorno, que é da mais nova", () => {
  expect(assess({ day: "2026-11-29" }, { past })).not.toContain("Voltar em");
  expect(assess({ day: "2026-11-30" }, { past })).toContain("Voltar em");
});

it("dobras de quando a ficha tinha o outro sexo: pede para medir de novo e não perde as guardadas", () => {
  const folds = { weight: "72,4", height: "165", fat: "JP3", foldA: "20", foldB: "20", foldC: "20" } as const;
  const man = { birth: "1990-05-10", sex: "M", pregnant: false } as const;
  const html = assess(folds, { person: man, foldSex: "F", editing: { id: "avaliacao-1", voided: false } });
  expect(text(html)).toContain("Meça as dobras de novo");
  expect(text(html)).not.toMatch(/Peitoral|massa magra/);
  expect(html).toMatch(/type="hidden" name="foldA" value="20"/);
  expect(text(assess(folds, { person: man, foldSex: "M" }))).toContain("Peitoral");
});

it("anular avisa que o link enviado para de abrir", () => {
  for (const what of ["avaliação", "plano"] as const) expect(VoidButton({ clientId: "paciente-1", id: "registro-1", voided: false, what, onDone: () => {} }).props.confirm).toMatch(/link.*para de abrir/);
});

describe("plano", () => {
  const plan = (props: object = {}) => renderToStaticMarkup(createElement(PlanForm, { clientId: "paciente-1", today: TODAY, start: { day: TODAY, meals: fillMeals(), notes: "" }, ...props }));
  it("traz as refeições do dia e só oferece copiar quando há de onde", () => {
    expect(plan()).toContain('value="Almoço"');
    expect(text(plan())).not.toContain("Copiar do último plano");
    expect(text(plan({ last: { meals: [], notes: "x" } }))).toContain("Copiar do último plano");
  });
  it("troca escrita aparece aberta; anular só ao corrigir", () => {
    const html = plan({ start: { day: TODAY, meals: [{ time: "", name: "Ceia", text: "Chá", swap: "Leite morno" }], notes: "" }, editing: { id: "plano-0001", voided: false } });
    expect(html).toContain("Leite morno</textarea>");
    expect(text(html)).toContain("Anular plano");
    expect(text(plan())).not.toContain("Anular");
  });
});
