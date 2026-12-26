/** Aviso que não ligou ou não desligou: o texto diz o que a pessoa tentou fazer. */
import { expect, it } from "vitest";
import { pushErrorText } from "@/components/site/push-toggle";

it("falhou ao desligar: não diz que não ligou", () => {
  expect(pushErrorText(true)).toBe("Não deu para desligar os avisos agora.");
  expect(pushErrorText(false)).toBe("Não deu para ativar os avisos agora.");
});
