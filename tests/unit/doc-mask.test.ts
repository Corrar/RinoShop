/** Campos de documento: o formato aparece enquanto a pessoa digita, e o número é conferido na hora. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DocField } from "@/components/motoboy/doc-field";
import { caretAfter, DOCS, docDone, docProblem, docRest, maskCnpj, maskCpf, maskDate, maskMobile, maskPlate } from "@/components/motoboy/doc-mask";
import { cleanPlate } from "@/lib/courier/rules";

const typed = (mask: (v: string) => string, text: string) => [...text].reduce((v, c) => mask(v + c), "");

describe("formato enquanto digita", () => {
  it.each([
    ["CPF", maskCpf, "52998224725", "529.982.247-25"],
    ["CNPJ", maskCnpj, "11222333000181", "11.222.333/0001-81"],
    ["data", maskDate, "10051990", "10/05/1990"],
    ["celular", maskMobile, "18900000009", "(18) 90000-0009"],
    ["fixo", maskMobile, "1832220000", "(18) 3222-0000"],
    ["placa nova", maskPlate, "abc1d23", "ABC1D23"],
    ["placa antiga", maskPlate, "abc1234", "ABC-1234"],
  ] as const)("%s", (_, mask, digits, out) => {
    expect(typed(mask, digits)).toBe(out);
    // colado já com pontos e traços dá no mesmo, e o que sobra é cortado
    expect(mask(` ${out} `)).toBe(out);
    if (_ !== "fixo") expect(mask(out + "99")).toBe(out);
  });
  it("o traço do celular não muda de lugar no meio", () => {
    expect(typed(maskMobile, "1890000000")).toBe("(18) 90000-000");
    expect(maskMobile("+55 18 90000-0009")).toBe("(18) 90000-0009");
  });
  it("placa: letra no lugar de número não entra, e o servidor entende as duas", () => {
    expect(maskPlate("AB1C1D23")).toBe("ABC1D23");
    expect(maskPlate("1234")).toBe("");
    expect(cleanPlate(maskPlate("abc1234"))).toBe("ABC1234");
  });
});

describe("o que falta aparece no lugar", () => {
  it.each([
    ["cpf", "529.9", "__.___-__"],
    ["cpf", "529.982.247-25", ""],
    ["cnpj", "11.2", "__.___/____-__"],
    ["date", "10/0", "m/aaaa"],
    ["phone", "(18) 9", "____-____"],
    ["phone", "(18) 3", "___-____"],
    ["plate", "ABC", "____"],
    ["plate", "ABC-12", "__"],
  ] as const)("%s %s", (kind, value, rest) => expect(docRest(kind, value)).toBe(rest));
  it("vazio, o campo mostra o exemplo inteiro", () => {
    for (const kind of ["cpf", "cnpj", "date", "phone", "plate"] as const) {
      expect(docRest(kind, "")).toBe("");
      expect(renderToStaticMarkup(h(DocField, { kind, id: "x", label: "Campo", value: "", onChange: () => {} }))).toContain(`placeholder="${DOCS[kind].example}"`);
    }
  });
});

describe("conferido na hora", () => {
  it("só fala quando o número está inteiro", () => {
    expect(docProblem("cpf", "529.982.247-2")).toBeNull();
    expect(docProblem("cpf", "529.982.247-26")).toMatch(/CPF não existe/);
    expect(docProblem("cpf", "529.982.247-25")).toBeNull();
    expect(docProblem("cnpj", "11.222.333/0001-80")).toMatch(/CNPJ não existe/);
    expect(docProblem("date", "31/02/1990")).toMatch(/data não existe/);
    expect(docProblem("date", "29/02/2028")).toBeNull();
  });
  it("certo e inteiro ganha o sinal de certo", () => {
    expect(docDone("cpf", "529.982.247-25")).toBe(true);
    expect(docDone("cpf", "529.982.247-26")).toBe(false);
    expect(docDone("cpf", "529")).toBe(false);
    expect(docDone("plate", "ABC-1234")).toBe(true);
    expect(docDone("plate", "ABC1D2")).toBe(false);
    expect(docDone("phone", "(18) 90000-0009")).toBe(true);
    expect(docDone("phone", "(18) 90000-000")).toBe(false);
  });
  it("na tela: o erro fica ligado ao campo; o do servidor vem antes", () => {
    const field = (value: string, error?: string) => renderToStaticMarkup(h(DocField, { kind: "cpf", id: "cpf", label: "CPF", value, error, hint: "Dica", onChange: () => {} }));
    expect(field("529.982.247-26")).toMatch(/aria-invalid="true"[\s\S]*id="cpf-msg"[\s\S]*CPF não existe/);
    expect(field("529.982.247-25")).toContain("data-certo");
    expect(field("529.982.247-25", "Já usado.")).toContain("Já usado.");
    expect(field("529.982.247-25", "Já usado.")).not.toContain("data-certo");
    expect(field("529")).toContain("Dica");
  });
});

describe("corrigir no meio não joga o cursor para o fim", () => {
  it("fica depois do que a pessoa acabou de mexer", () => {
    // apagou o 9 de "529|.982": sobram dois números antes do cursor
    expect(caretAfter(maskCpf, "52.982.247-25", 2)).toBe(2);
    // digitou o quarto número: o ponto novo entra antes dele
    expect(caretAfter(maskCpf, "5291.982.247", 4)).toBe(5);
    expect(caretAfter(maskDate, "10/05/1990", 10)).toBe(10);
  });
});
