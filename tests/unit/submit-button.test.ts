/** Botão de enviar: enquanto envia fica desligado, mesmo quando quem usa também passa `disabled`. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SubmitButton } from "@/components/ui/submit-button";

const form = vi.hoisted(() => ({ pending: false }));
vi.mock("react-dom", async (original) => ({ ...(await original<typeof import("react-dom")>()), useFormStatus: () => form }));

const html = (pending: boolean, disabled?: boolean) => {
  form.pending = pending;
  return renderToStaticMarkup(createElement(SubmitButton, { disabled, pendingText: "Enviando…" }, "Enviar"));
};
const off = (s: string) => / disabled=""/.test(s);

describe("SubmitButton", () => {
  it("enviando: desligado sempre, o segundo toque não manda de novo", () => {
    for (const disabled of [undefined, false, true]) expect(off(html(true, disabled)), String(disabled)).toBe(true);
    expect(html(true, false)).toContain("Enviando…");
  });
  it("parado: vale o que quem usa pediu", () => {
    expect(off(html(false))).toBe(false);
    expect(off(html(false, false))).toBe(false);
    expect(off(html(false, true))).toBe(true);
  });
});
