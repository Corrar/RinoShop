/** Achados das telas da nutricionista: erro que some ao corrigir, retorno sugerido, rótulos do gráfico, plano do dia e alvos de 44 px. */
import { act, createElement, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type State = { ok: boolean; message?: string; errors?: Record<string, string[]> } | null;
const server = vi.hoisted(() => ({ state: null as State }));
const noExit = vi.hoisted(() => ({ useEntryExit: () => {} }));
vi.mock("react-dom", async (load) => ({ ...(await load<object>()), createPortal: (node: ReactNode) => node }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({}) }));
vi.mock("@/app/painel/pacientes/actions", () => ({ saveClientForm: async () => null }));
vi.mock("@/app/painel/pacientes/[id]/avaliar/actions", () => ({ saveAssessment: async () => null, voidEntry: async () => ({ ok: true }) }));
vi.mock("@/app/painel/pacientes/[id]/plano/actions", () => ({ savePlan: async () => null }));
vi.mock("@/app/painel/pacientes/[id]/relatorio/actions", () => ({ makeReport: async () => null, stopReport: async () => null }));
vi.mock("@/app/painel/pacientes/[id]/monthly-actions", () => ({}));
vi.mock("@/app/relatorio/[id]/actions", () => ({ showReport: async () => ({ state: "wrong" }) }));
vi.mock("@/app/ficha/[id]/actions", () => ({ sendIntake: async () => server.state }));
vi.mock("@/components/painel/nutrition/use-entry-exit", () => noExit);
vi.mock("@/lib/form-focus", () => ({ focusFirstError: () => true }));
vi.mock("@/components/painel/fields", async (orig) => ({
  ...(await orig<object>()),
  useActionForm: () => ({ state: server.state, pending: false, onSubmit: () => {}, err: (k: string) => server.state?.errors?.[k] }),
}));

import { IntakeForm } from "@/components/intake/intake-form";
import { PILL } from "@/components/painel/agenda/ui";
import { WhatsLink } from "@/components/painel/agenda/item-row";
import { VisitSheet } from "@/components/painel/agenda/visit-sheet";
import { ClientForm } from "@/components/painel/clients/client-form";
import { PlanCard } from "@/components/painel/clients/plan-card";
import { AssessForm } from "@/components/painel/nutrition/assess-form";
import { firstBack } from "@/components/painel/nutrition/first-back";
import { PlanForm } from "@/components/painel/nutrition/plan-form";
import { ReportDoor } from "@/components/report/report-door";
import { ReportMaker } from "@/components/report/report-maker";
import { labelSpot, type Dot } from "@/components/report/label-spot";
import { sheetSchema } from "@/lib/clients/report-data";
import { assessmentSchema, clientDataSchema } from "@/lib/clients/types";
import { assess } from "@/lib/nutrition/calc";
import { blankForm } from "@/lib/nutrition/form";
import { fillMeals } from "@/lib/nutrition/meals";

const TODAY = "2026-12-30";

/* Roda a tela de verdade, com os estados dela, sem desenhar: um documento de mentira basta para tocar nos campos. */
const listen = { addEventListener: () => {}, removeEventListener: () => {} };
let unmount = () => {};
beforeEach(() => {
  const document = { ...listen, nodeType: 9, activeElement: null };
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", { ...listen, document, getSelection: () => null, HTMLIFrameElement: class {} });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  unmount();
  unmount = () => {};
  server.state = null;
  vi.unstubAllGlobals();
});
type Any = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
function walk(node: ReactNode, out: Any[] = []): Any[] {
  if (Array.isArray(node)) for (const n of node) walk(n, out);
  else if (isValidElement(node)) {
    out.push(node as Any);
    walk((node as Any).props.children, out);
  }
  return out;
}
async function run<P>(Screen: (p: P) => ReactNode, props: P) {
  const { createRoot } = await import("react-dom/client");
  let tree: ReactNode = null;
  function Probe() {
    tree = Screen(props);
    return null;
  }
  const box = { ...listen, nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", textContent: "", ownerDocument: document };
  const root = createRoot(box as unknown as HTMLElement);
  unmount = () => act(() => root.unmount());
  const draw = () => act(async () => root.render(createElement(Probe)));
  await draw();
  const all = () => walk(tree);
  const form = () => all().find((e) => e.type === "form")!;
  return {
    draw,
    all,
    form,
    /** os erros que estão na tela, na ordem dos campos */
    errors: () => all().flatMap((e) => (Array.isArray(e.props.error) ? e.props.error : [])),
    /** o campo muda como no navegador: primeiro ele, depois o formulário */
    type: (name: string, value: string | boolean) =>
      act(async () => {
        const event = { target: { name, value, checked: value } };
        const field = all().find((e) => e.props.name === name && e.props.onChange);
        // o campo de número entrega o texto, e não o evento
        const own = field?.props.onChange as ((v: unknown) => void) | undefined;
        own?.(typeof field?.type === "function" && "was" in field.props ? value : event);
        (form().props.onChange as ((e: unknown) => void) | undefined)?.(event);
      }),
  };
}

describe("o erro some quando o campo é corrigido", () => {
  const props: ComponentProps<typeof AssessForm> = { clientId: "c1", person: { birth: "1990-05-10", sex: "F", pregnant: false }, past: [], start: { ...blankForm(TODAY), weight: "7", height: "165" }, today: TODAY, returnOn: null };
  const message = (s: Awaited<ReturnType<typeof run>>) => s.all().some((e) => (e.props.state as State)?.message);

  it("avaliação: peso e altura errados juntos saem juntos, com qualquer um dos dois", async () => {
    for (const [key, value] of [["weight", "73,2"], ["height", "80"], ["weight", "8"]] as const) {
      server.state = { ok: false, message: "Confira os campos destacados.", errors: { weight: ["Confira o peso."], height: ["Confira a altura."] } };
      const s = await run(AssessForm, props);
      expect(s.errors()).toEqual(["Confira o peso.", "Confira a altura."]);
      expect(message(s)).toBe(true);
      await s.type(key, value);
      expect(s.errors()).toEqual([]);
      expect(message(s)).toBe(false);
      unmount();
    }
  });

  it("avaliação: o erro que é só da altura continua quando o peso muda", async () => {
    server.state = { ok: false, message: "Confira os campos destacados.", errors: { weight: ["Preencha: peso."], height: ["De 30 a 260 cm."] } };
    const s = await run(AssessForm, { ...props, start: { ...blankForm(TODAY), height: "300" } });
    await s.type("weight", "73");
    expect(s.errors()).toEqual(["De 30 a 260 cm."]);
    expect(message(s)).toBe(true);
    // salvou de novo com outro erro: ele aparece
    server.state = { ok: false, errors: { weight: ["Só números."] } };
    await s.draw();
    expect(s.errors()).toEqual(["Só números."]);
  });

  it("plano: escolheu outro dia, o erro do dia sai", async () => {
    server.state = { ok: false, message: "O dia não pode ser depois de hoje.", errors: { day: ["O dia não pode ser depois de hoje."] } };
    const s = await run(PlanForm, { clientId: "c1", today: TODAY, start: { day: "2027-01-02", meals: fillMeals(), notes: "" } });
    await s.type("day", TODAY);
    expect(s.errors()).toEqual([]);
    expect(message(s)).toBe(false);
  });

  it("ficha do paciente: some só o que foi corrigido", async () => {
    server.state = { ok: false, message: "Confira os campos destacados.", errors: { name: ["Escreva o nome."], phone: ["Confira o número."] } };
    const s = await run(ClientForm, { client: { name: "", phone: "", data: clientDataSchema.parse({}) }, today: TODAY });
    await s.type("name", "Bia Modelo");
    expect(s.errors()).toEqual(["Confira o número."]);
  });

  it("ficha que o paciente preenche: nascimento e autorização", async () => {
    server.state = { state: "invalid", errors: { birth: ["Escolha a data de nascimento."], consent: ["Marque para enviar."] } } as unknown as State;
    const s = await run(IntakeForm, { id: "i1", token: "t", pro: "Lia Exemplo", today: TODAY });
    await act(async () => (s.form().props.onSubmit as (e: object) => void)({ preventDefault() {} }));
    const consent = () => s.all().find((e) => e.type === "p" && e.props.children === "Marque para enviar.");
    expect(s.errors()).toEqual(["Escolha a data de nascimento."]);
    // fora do cartão, o vermelho comum não chega ao contraste mínimo
    expect(consent()?.props.className).toContain("text-danger-deep");
    await s.type("birth", "1990-05-10");
    expect(s.errors()).toEqual([]);
    expect(consent()).toBeDefined();
    await s.type("consent", true);
    expect(consent()).toBeUndefined();
  });
});

describe("retorno na primeira avaliação", () => {
  const store = { name: "Espaço de Teste", trade: "nutri", categorySlug: "saude", offersServices: true, serviceKind: "health" };
  const none = { lastSeenOn: null, returnOn: null };
  const rec = (day: string, back: { was: string | null; set: string | null } | null, voidedAt: string | null = null) => ({ day, data: { back, voidedAt } });
  it("sem nada escolhido antes: o costume da profissão", () => {
    expect(firstBack(store, none, [])).toBe("30");
    // só a anulada: é como a primeira
    expect(firstBack(store, none, [rec("2026-12-01", { was: null, set: null }, "2026-12-02T10:00:00Z")])).toBe("30");
    expect(firstBack({ ...store, trade: "psico" }, none, [])).toBe("15");
    expect(firstBack({ ...store, name: "Loja", trade: null, serviceKind: null }, none, [])).toBe("0");
  });
  it("depois, o último que ela escolheu; o Não também conta", () => {
    expect(firstBack(store, { lastSeenOn: "2026-12-01", returnOn: null }, [rec("2026-12-01", { was: null, set: "2027-01-15" })])).toBe("45");
    expect(firstBack(store, { lastSeenOn: "2026-12-01", returnOn: null }, [rec("2026-12-01", { was: null, set: null })])).toBe("0");
  });
});

describe("retorno que já vem marcado", () => {
  const props: ComponentProps<typeof AssessForm> = { clientId: "c1", person: { birth: null, sex: null, pregnant: false }, past: [], start: blankForm(TODAY), today: TODAY, returnOn: null, lastBack: "30" };
  const sent = (s: Awaited<ReturnType<typeof run>>) => s.all().find((e) => e.props.name === "back")!.props.value;
  const pick = (s: Awaited<ReturnType<typeof run>>, v: string) => act(async () => (s.all().find((e) => e.props.label === "Voltar em quantos dias?")!.props.onPick as (v: string) => void)(v));
  it("avaliação antiga lançada agora: a sugestão que já venceu não entra, e a pessoa não cai na fila sem ninguém pedir", async () => {
    const s = await run(AssessForm, props);
    expect(sent(s)).toBe("30");
    await s.type("day", "2025-03-10");
    expect(sent(s)).toBe("0");
    // o dia voltou a ser de agora: a sugestão também
    await s.type("day", "2026-12-20");
    expect(sent(s)).toBe("30");
  });
  it("o prazo que ela tocou vale, mesmo no passado", async () => {
    const s = await run(AssessForm, props);
    await pick(s, "45");
    await s.type("day", "2025-03-10");
    expect(sent(s)).toBe("45");
  });
});

describe("número do peso no gráfico", () => {
  /** x em % e y em px, como no desenho */
  const dots = (...y: number[]): Dot[] => y.map((v, i) => ({ x: 9 + (i * 82) / (y.length - 1), y: v }));
  it("embaixo no fundo do vale, em cima no resto", () => {
    expect(labelSpot(dots(30, 110, 30), 1).side).toBe("below");
    expect(labelSpot(dots(110, 30, 110), 1).side).toBe("above");
    expect(labelSpot(dots(70, 70, 70), 1)).toMatchObject({ side: "above", dx: 0 });
  });
  it("a linha não passa por cima do número, nem subindo nem descendo", () => {
    for (const list of [dots(30, 110, 30), dots(30, 110, 70, 30, 110, 70, 30), dots(110, 70, 30), dots(30, 70, 110), dots(30, 110), dots(110, 30)])
      for (const i of list.keys()) expect(labelSpot(list, i).hits, `${JSON.stringify(list)} ${i}`).toBe(0);
  });
});

describe("relatório", () => {
  const who = clientDataSchema.parse({ sex: "F", birth: "1990-05-10" });
  const history = [assess(assessmentSchema.parse({ weightG: 70_000, heightMm: 1650 }), TODAY, who)];
  const sheet = sheetSchema.parse({ store: { name: "Espaço de Teste", logo: null, color: "#336655" }, pro: { name: "Lia Exemplo", council: "CRN-3 12345" }, patient: { name: "Bia Modelo" }, number: 1, history, weights: [], note: "", plan: null, next: null });
  const plan = (day: string) => ({ day, notes: "", meals: [{ time: "08:00", name: "Café", text: "Tapioca com ovo", swap: "" }] });
  const html = (day: string) => renderToStaticMarkup(createElement(ReportMaker, { clientId: "c1", sheet, conduct: "", plan: plan(day), link: null }));
  it("o plano do dia da avaliação já vem junto; o de outro dia, não", () => {
    expect(html(TODAY)).toMatch(/type="checkbox"[^>]*checked/);
    expect(html(TODAY)).toContain("Tapioca com ovo");
    expect(html("2026-11-01")).not.toMatch(/type="checkbox"[^>]*checked/);
    expect(html("2026-11-01")).not.toContain("Tapioca com ovo");
  });
});

describe("tamanhos no celular", () => {
  const assessHtml = () => renderToStaticMarkup(createElement(AssessForm, { clientId: "c1", person: { birth: null, sex: null, pregnant: false }, past: [], start: blankForm(TODAY), today: TODAY, returnOn: null, lastBack: "30" }));
  it("botões e pílulas com 44 de altura", () => {
    expect(PILL).toMatch(/(^| )h-11( |$)/);
    expect(renderToStaticMarkup(WhatsLink({ phone: "18990000000", text: "Oi", label: "Lembrar", children: "Lembrar" }))).toMatch(/[" ]h-11[" ]/);
    const visit = renderToStaticMarkup(createElement(VisitSheet, { people: { one: "Paciente", clients: [], matches: {} }, seed: { day: TODAY, start: 540, end: 600, proId: null }, client: { id: "c1", name: "Bia" }, clash: () => [], today: TODAY, pros: [], onDraft: () => {}, onClose: () => {}, onSave: async () => null }));
    for (const html of [assessHtml(), visit]) {
      const groups = html.match(/<div role="radiogroup"[^>]*>/g) ?? [];
      expect(groups.length).toBeGreaterThan(1);
      for (const g of groups) expect(g).toContain("h-11");
    }
  });
  it("a caixa da refeição e a da conduta crescem com o texto", () => {
    const areas = (h: string) => h.match(/<textarea[^>]*>/g) ?? [];
    const plan = renderToStaticMarkup(createElement(PlanForm, { clientId: "c1", today: TODAY, start: { day: TODAY, meals: [{ time: "", name: "Ceia", text: "Chá", swap: "Leite" }], notes: "" } }));
    expect(areas(plan)).toHaveLength(3);
    for (const a of [...areas(plan), ...areas(assessHtml())]) expect(a).toContain("field-sizing-content");
  });
  it("durações do acompanhamento: duas por linha no celular estreito", () => {
    expect(renderToStaticMarkup(createElement(PlanCard, { clientId: "c1", plan: null, today: TODAY }))).toMatch(/grid-cols-2[^"]*min-\[400px\]:grid-cols-4/);
  });
});

describe("porta do relatório", () => {
  it("aniversário errado: o dia e o mês escolhidos continuam na tela", async () => {
    const s = await run(ReportDoor, { id: "r1", token: "t", asksBirth: true });
    const el = new EventTarget();
    const ref = s.form().props.ref as ((el: EventTarget) => void) | undefined;
    ref?.(el);
    // o React limpa o formulário depois de cada envio
    const reset = new Event("reset", { cancelable: true });
    el.dispatchEvent(reset);
    expect(reset.defaultPrevented).toBe(true);
  });
});
