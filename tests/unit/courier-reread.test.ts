/** Aceite recusado porque algo mudou: a marca "Li o contrato" sai, dos dois lados. E a frase antes de aceitar diz a verdade. */
import { describe, expect, it } from "vitest";
import { acceptAfter, readAgain } from "@/components/motoboy/reread";

describe("ler de novo", () => {
  it("só quando o que estava na tela mudou, na resposta do motoboy e na da loja", () => {
    expect(readAgain({ ok: false, message: "O texto do contrato mudou.", data: { code: "STALE" } })).toBe(true);
    expect(readAgain({ ok: false, message: "O texto do contrato mudou.", data: { stale: true } })).toBe(true);
    expect(readAgain({ ok: false, message: "Você já tem um combinado nesse horário.", data: { code: "BUSY" } })).toBe(false);
    expect(readAgain({ ok: false, message: "Confira os campos." })).toBe(false);
    expect(readAgain({ ok: true, data: { closed: true } })).toBe(false);
    expect(readAgain(null)).toBe(false);
  });
});

describe("antes de aceitar", () => {
  it("convite fecha na hora; se a loja ainda precisa confirmar, a tela diz", () => {
    expect(acceptAfter("INVITE", true)).toBe("Ao aceitar, o combinado fecha. Você tem 15 minutos para desfazer.");
    expect(acceptAfter("INVITE", false)).toBe("Ao aceitar, falta a loja confirmar para fechar.");
    expect(acceptAfter("OPEN", true)).toBe("Ao aceitar, a loja confirma e fecha.");
    expect(acceptAfter(null, false)).toBe("Ao aceitar, a loja confirma e fecha.");
  });
});
