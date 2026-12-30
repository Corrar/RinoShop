/** Confirmações do cadastro: código do e-mail em quadradinhos, aviso da foto e andamento dos arquivos no vidro. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FileField, PhotoDoubt } from "@/components/motoboy/file-field";
import { Signup } from "@/components/motoboy/signup";
import { MissingCnh, MailCode, mailAnswer } from "@/components/motoboy/signup-review";
import { stepNo } from "@/components/motoboy/signup-steps";
import { CodeBoxes, codeDigits } from "@/components/ui/code-boxes";
import type { SignupView } from "@/lib/courier/profile";
import { PHOTO_TEXT } from "@/lib/photo-check";

vi.mock("@/app/(site)/motoboys/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/" }));

const nothing = () => {};
/** elementos com desfoque: conta a classe inteira, e não "data-glass-skip" */
const blurs = (html: string) => [...html.matchAll(/class="([^"]*)"/g)].filter(([, c]) => c.split(" ").some((x) => x === "glass" || x.startsWith("backdrop-blur"))).length;

describe("quadradinhos do código", () => {
  const boxes = (more = {}) => renderToStaticMarkup(h(CodeBoxes, { id: "code", value: "042", busy: false, bad: false, describedBy: "dica", onChange: nothing, ...more }));
  it("seis, com um campo só de verdade, numérico", () => {
    const html = boxes();
    expect(html.match(/data-quadradinho/g)).toHaveLength(6);
    expect(html.match(/<input/g)).toHaveLength(1);
    expect(html).toContain('inputMode="numeric"');
  });
  it("o preenchimento automático do celular só entra onde foi pedido", () => {
    expect(boxes()).toContain('autoComplete="off"');
    expect(boxes({ autoComplete: "one-time-code" })).toContain('autoComplete="one-time-code"');
  });
  it("colar com espaço ou traço vale; passa de seis, corta", () => {
    expect(codeDigits("123 456")).toBe("123456");
    expect(codeDigits("Seu código: 123-456 78")).toBe("123456");
  });
});

describe("resposta do código do e-mail", () => {
  it("certo: confirma", () => expect(mailAnswer({ ok: true, message: "E-mail confirmado." })).toEqual({ done: true }));
  it("errado: limpa e diz, no próprio campo", () => {
    expect(mailAnswer({ ok: false, message: "x", errors: { code: ["Código errado. Confira o e-mail mais novo."] } })).toEqual({ done: false, keep: false, text: "Código errado. Confira o e-mail mais novo." });
  });
  it("vencido ou tentativas demais: limpa e mostra o que o servidor disse", () => {
    expect(mailAnswer({ ok: false, message: "Este código venceu. Peça outro." })).toEqual({ done: false, keep: false, text: "Este código venceu. Peça outro." });
  });
  it("a internet falhou: o número fica, para tentar de novo sem digitar", () => {
    expect(mailAnswer(null)).toMatchObject({ done: false, keep: true });
  });
});

describe("cartão do e-mail", () => {
  const card = (done: boolean) => renderToStaticMarkup(h(MailCode, { email: "ivo@exemplo.invalid", done, onDone: nothing }));
  it("pede o código com um toque; confirmado, diz qual e-mail", () => {
    expect(card(false)).toContain("Receber o código por e-mail");
    expect(card(true)).toContain("ivo@exemplo.invalid confirmado");
    expect(card(true)).not.toContain("Receber o código");
  });
});

describe("aviso da foto", () => {
  it("diz o que notou e deixa usar assim mesmo", () => {
    const html = renderToStaticMarkup(h(PhotoDoubt, { problem: "BLUR", title: "CNH", camera: false, url: null, onAgain: nothing, onUse: nothing }));
    expect(html).toContain(PHOTO_TEXT.BLUR);
    expect(html).toContain("Escolher outra");
    expect(html).toContain("Usar esta");
    expect(html).not.toContain('disabled=""');
    expect(renderToStaticMarkup(h(PhotoDoubt, { problem: "DARK", title: "Selfie", camera: true, url: null, onAgain: nothing, onUse: nothing }))).toContain("Tirar outra");
  });
  it("sem foto escolhida, nada de aviso", () => {
    const html = renderToStaticMarkup(h(FileField, { kind: "CNH", title: "CNH", sent: false, onSent: nothing }));
    expect(html).not.toContain("Usar esta");
  });
});

describe("andamento dos arquivos", () => {
  it("no resumo, sem a CNH: diz o que falta e leva para mandar", () => {
    const html = renderToStaticMarkup(h(MissingCnh, { onSend: nothing }));
    expect(html).toContain("Falta a sua CNH");
    expect(html).toContain("Mandar a CNH");
  });
});

describe("passos 8 e 10", () => {
  const at = (first: number, emailConfirmed = false) => {
    const view = { mode: "OPEN", cities: ["rinopolis"], emailConfirmed, closed: null, profile: null } as unknown as SignupView;
    return renderToStaticMarkup(h(Signup, { at: "app", asked: false, account: "ivo", base: "", view, first, name: "Ivo Prado", email: "ivo@exemplo.invalid", cities: [], openCities: [], store: null, supportPhone: "18900000000", docsText: "" }));
  };
  it("no máximo duas camadas com desfoque por tela, para celular simples", () => {
    for (const html of [at(stepNo("files")), at(stepNo("review")), at(stepNo("review"), true)]) expect(blurs(html)).toBeLessThanOrEqual(2);
    // no passo 8, só o topo e o rodapé; no 10 eles ficam lisos e a conta enxerga os dois cartões de vidro
    expect(blurs(at(stepNo("files")))).toBe(2);
    expect(blurs(at(stepNo("review")))).toBe(2);
  });
  it("sem a CNH, o resumo avisa", () => {
    expect(at(stepNo("review"))).toContain("Falta a sua CNH");
    expect(at(stepNo("review"))).toContain("Falta mandar");
  });
});
