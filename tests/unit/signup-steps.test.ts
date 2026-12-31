/** Cadastro do motoboy, uma coisa por tela: para onde vai quem volta, quem errou e quem precisa corrigir. */
import { describe, expect, it } from "vitest";
import { firstStep, SIGNUP_STEPS, stepErrors, stepNo, stepOf } from "@/components/motoboy/signup-steps";
import type { SignupView } from "@/lib/courier/profile";

type P = NonNullable<SignupView["profile"]>;
const files = (...kinds: string[]) => kinds.map((kind) => ({ kind, size: 1, at: "" })) as P["files"];
const p = (more: Partial<P> = {}) =>
  ({ key: "DRAFT", text: "", asks: [], legalName: "Ivo Prado", publicName: "Ivo", cpf: "***.982.247-**", phone: "18900000009", hasBike: true, plate: "EXE1P01", files: files("CNH", "SELFIE", "PHOTO"), ...more }) as P;
const ask = (text: string) => ({ key: "FIX", asks: [{ text, files: [] }] }) as Partial<P>;

describe("em que tela abre", () => {
  it.each([
    ["conta nova", null, "you"],
    ["passou na CNH e parou", p({ legalName: "", publicName: "", cpf: "", phone: "", files: [] }), "name"],
    ["falta o WhatsApp", p({ phone: "" }), "contact"],
    ["falta a placa", p({ plate: "" }), "bike"],
    ["dados prontos, nenhum arquivo: curso e valores ainda não foram perguntados", p({ files: [] }), "course"],
    ["falta a CNH", p({ files: files("PHOTO") }), "files"],
    ["só a CNH já basta", p({ files: files("CNH") }), "duty"],
    ["pediram a selfie de quem já tinha mandado uma", p({ key: "FIX", files: files("CNH"), asks: [{ text: "Mande outra selfie.", files: ["SELFIE"] }] }), "files"],
    // o aviso é lido de novo a cada envio: ninguém cai direto no botão de enviar
    ["tudo pronto", p(), "duty"],
    ["pediram o verso", p({ key: "FIX", text: "Mande também a foto do verso da CNH." }), "files"],
    ["o nome não bate", p(ask("No cadastro, CPF e nome não batem com a CNH. Confira o que você digitou.")), "name"],
    ["só o nascimento não bate", p(ask("No cadastro, nascimento não bate com a CNH. Confira o que você digitou.")), "you"],
    ["correção já respondida", p({ key: "FIX" }), "duty"],
  ])("%s", (_, profile, key) => expect(SIGNUP_STEPS[firstStep(profile) - 1].key).toBe(key));
});

describe("erros do servidor", () => {
  it("cada campo leva à sua tela", () => {
    for (const [field, key] of Object.entries({ birth: "you", citySlug: "you", expires: "cnh", cpf: "name", phone: "contact", plate: "bike", hasBike: "bike", bikeBrand: "bike", hasBag: "bike", dailyFrom: "pay", meiCnpj: "pay", SELFIE: "files", COURSE: "files", liability: "duty", email: "review", truth: "review", terms: "review" }))
      expect(stepOf({ [field]: ["x"] }), field).toBe(stepNo(key as "you"));
  });
  it("vários: a primeira tela com erro; campo desconhecido fica no fim", () => {
    expect(stepOf({ terms: ["x"], phone: ["x"], CNH: ["x"] })).toBe(stepNo("contact"));
    expect(stepOf({ outro: ["x"] })).toBe(SIGNUP_STEPS.length);
  });
  it("no meio do caminho, o que é de tela que ainda não abriu não aparece", () => {
    const errors = { cpf: ["x"], phone: ["x"], hasBike: ["x"] };
    expect(stepErrors(errors, stepNo("name"))).toEqual({ cpf: ["x"] });
    expect(stepErrors(errors, stepNo("contact"))).toEqual({ cpf: ["x"], phone: ["x"] });
    expect(stepErrors({ hasBike: ["x"] }, stepNo("contact"))).toEqual({});
  });
});
