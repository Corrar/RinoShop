/** Folha de matrícula: preenchimento pela conta, conferência no aparelho, rascunho e chave de reenvio. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearEnrollDrafts, enrollSendKey, getEnrollDraft, setEnrollDraft } from "@/components/site/enrollment/enroll-draft";
import { EnrollFieldsForm } from "@/components/site/enrollment/enroll-fields";
import { EMPTY_ENROLL, enrollClosedText, enrollPayload, enrollValues, firstEnrollError, checkEnroll, switchMinor } from "@/components/site/enrollment/enroll-form";
import { EnrollSent } from "@/components/site/enrollment/enroll-sent";
import { enrollInputSchema } from "@/lib/enrollment";

const ana = { name: "Ana Lima", phone: "(18) 99876-5432" };
const target = { storeId: "loja1", productId: "curso1", classId: "turma1", waitlist: false };
const KEY = "pedido-de-teste-1";

const tab = new Map<string, string>();
beforeEach(() => {
  tab.clear();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => tab.get(k) ?? null,
    setItem: (k: string, v: string) => void tab.set(k, v),
    removeItem: (k: string) => void tab.delete(k),
    key: (i: number) => [...tab.keys()][i] ?? null,
    get length() {
      return tab.size;
    },
  });
  clearEnrollDrafts();
});

describe("preenchida pela conta", () => {
  it("quem é adulto já vem como aluno", () => {
    expect(enrollValues(EMPTY_ENROLL, ana)).toEqual({ studentName: "Ana Lima", guardianName: "", minor: false, phone: ana.phone, note: "" });
  });
  it("aluno menor: a conta é do responsável e o nome do aluno fica em branco", () => {
    const d = { ...EMPTY_ENROLL, ...switchMinor(EMPTY_ENROLL, true, ana) };
    expect(enrollValues(d, ana)).toMatchObject({ studentName: "", guardianName: "Ana Lima", minor: true });
    // desmarcou: volta ao que era
    expect(enrollValues({ ...d, ...switchMinor(d, false, ana) }, ana).studentName).toBe("Ana Lima");
  });
  it("mexeu no próprio nome e marcou menor: o nome não fica como o do aluno", () => {
    const d = { ...EMPTY_ENROLL, studentName: "Ana Lima Souza" };
    expect(enrollValues({ ...d, ...switchMinor(d, true, ana) }, ana).studentName).toBe("");
  });
  it("já tinha escrito o nome do filho: marcar menor não apaga", () => {
    const d = { ...EMPTY_ENROLL, studentName: "Léo Lima" };
    expect(enrollValues({ ...d, ...switchMinor(d, true, ana) }, ana).studentName).toBe("Léo Lima");
  });
  it("apagar o nome deixa o campo vazio, sem voltar sozinho", () => {
    expect(enrollValues({ ...EMPTY_ENROLL, studentName: "" }, ana).studentName).toBe("");
  });
});

describe("conferência no aparelho", () => {
  const ok = enrollValues(EMPTY_ENROLL, ana);
  it("aceita o que o servidor aceita", () => {
    expect(checkEnroll(ok)).toEqual({});
    expect(enrollInputSchema.safeParse(enrollPayload(target, ok, KEY)).success).toBe(true);
  });
  it("diz as mesmas frases do servidor", () => {
    const bad = { studentName: "", guardianName: "", minor: true, phone: "123", note: "" };
    const errors = checkEnroll(bad);
    const server = enrollInputSchema.safeParse(enrollPayload(target, { ...bad, minor: false }, KEY));
    const said = Object.fromEntries((server.error?.issues ?? []).map((i) => [String(i.path[0]), i.message]));
    expect(errors.studentName).toBe(said.studentName);
    expect(errors.phone).toBe(said.phone);
    const kid = enrollInputSchema.safeParse(enrollPayload(target, { ...ok, minor: true, guardianName: "" }, KEY));
    expect(errors.guardianName).toBe(kid.error?.issues[0].message);
    expect(firstEnrollError(errors)).toBe("studentName");
  });
  it("adulto não manda responsável", () => {
    expect(enrollPayload(target, { ...ok, guardianName: "Ana" }, KEY).guardianName).toBe("");
  });
});

describe("rascunho e chave", () => {
  it("fica guardado por curso até enviar", () => {
    setEnrollDraft("curso1", { note: "Já fiz o básico" });
    setEnrollDraft("curso1", { minor: true });
    expect(getEnrollDraft("curso1")).toMatchObject({ note: "Já fiz o básico", minor: true });
    expect(getEnrollDraft("curso2")).toEqual(EMPTY_ENROLL);
    setEnrollDraft("curso1", null);
    expect(getEnrollDraft("curso1")).toEqual(EMPTY_ENROLL);
    expect(tab.size).toBe(0);
  });
  it("reenviar o mesmo leva a mesma chave; mudar o pedido troca", () => {
    const values = enrollValues(EMPTY_ENROLL, ana);
    const first = enrollSendKey(target, values);
    expect(first).toMatch(/^[\w-]{16,64}$/);
    expect(enrollSendKey(target, values)).toBe(first);
    expect(enrollSendKey(target, { ...values, studentName: "Léo Lima" })).not.toBe(first);
    expect(enrollSendKey({ ...target, classId: "turma2" }, values)).not.toBe(first);
  });
  it("sair da conta apaga rascunho e chave", () => {
    setEnrollDraft("curso1", { note: "oi" });
    enrollSendKey(target, enrollValues(EMPTY_ENROLL, ana));
    clearEnrollDrafts();
    expect(tab.size).toBe(0);
    expect(getEnrollDraft("curso1").note).toBe("");
  });
});

const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/\u00a0/g, " ");
const noop = () => {};

describe("telas", () => {
  const form = (minor: boolean, waitlist = false) =>
    renderToStaticMarkup(
      createElement(EnrollFieldsForm, {
        values: { ...enrollValues(EMPTY_ENROLL, ana), minor },
        errors: {},
        failure: null,
        summary: { course: "Inglês", detail: "Ter e qui, 19:00 às 20:30", price: "R$ 250/mês", fees: "" },
        waitlist,
        closedText: null,
        sending: false,
        onChange: noop,
        onMinor: noop,
        onSubmit: noop,
      }),
    );
  it("o responsável só aparece para menor", () => {
    expect(text(form(false))).not.toContain("Nome do responsável");
    expect(text(form(true))).toContain("Nome do responsável");
  });
  it("diz que o app não cobra e o que o botão faz", () => {
    expect(text(form(false))).toContain("A mensalidade é paga direto para a escola.");
    expect(text(form(false))).toContain("Enviar pedido de matrícula");
    expect(text(form(false, true))).toContain("Entrar na lista de espera");
  });
  it("campos com letra de 16 px", () => {
    for (const tag of form(true).match(/<(input|textarea)[^>]*>/g) ?? []) if (!tag.includes('type="checkbox"')) expect(tag).toContain("text-[16px]");
  });
  it("enviado: leva ao acompanhamento e fala da espera", () => {
    const sent = (status: string) => renderToStaticMarkup(createElement(EnrollSent, { sent: { href: "/matricula/e1?t=abc", whatsapp: null, status }, storeName: "Escola Exemplo", onNavigate: noop, onWhatsApp: noop }));
    expect(sent("NEW")).toContain('href="/matricula/e1?t=abc"');
    expect(text(sent("NEW"))).toContain("Acompanhar");
    expect(text(sent("WAITLIST"))).toContain("lista de espera");
  });
  it("loja fechada: pode enviar", () => {
    expect(enrollClosedText({ open: false, openLabel: "Abre amanhã às 08:00" })).toContain("Pode enviar");
    expect(enrollClosedText({ open: true, openLabel: "Aberta" })).toBeNull();
  });
});
