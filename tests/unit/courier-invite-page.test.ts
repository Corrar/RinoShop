/** A página que chama os motoboys pede só o que o cadastro pede: a CNH. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const page = readFileSync("src/app/(site)/motoboys/page.tsx", "utf8");

it("não manda separar o que o cadastro não pede mais", () => {
  expect(page).not.toMatch(/caneta|selfie/i);
  expect(page).toContain("O único documento é a CNH.");
});
