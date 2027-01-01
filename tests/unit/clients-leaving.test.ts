/** Fichas de pacientes nos textos: o aviso antes de excluir a conta e a política de privacidade batem com o que o código faz? */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientsLeaving } from "@/components/painel/clients-leaving";

vi.mock("@/lib/settings", () => ({
  getSettings: async () => ({ platformName: "Vitraa", legalName: "", legalDocument: "", legalCity: "", supportEmail: "ajuda@exemplo.invalid", supportPhone: "" }),
}));
vi.mock("@/lib/courier/gate", () => ({ network: async () => ({ mode: "ON", cities: [], signupPaused: false, ready: true }) }));
vi.mock("@/lib/db", () => ({ db: {} }));
const { default: Privacidade } = await import("@/app/(site)/privacidade/page");
const { default: Excluir } = await import("@/app/(site)/excluir-conta/page");
const { CLIENTS_KEEP_DAYS } = await import("@/lib/legal");

const show = (count: number) => renderToStaticMarkup(createElement(ClientsLeaving, { count }));
const page = async (p: () => Promise<React.ReactElement>) => renderToStaticMarkup(await p());

describe("antes de excluir a conta", () => {
  beforeEach(() => void vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste"));
  afterEach(() => void vi.unstubAllEnvs());
  it("sem o cofre, diz que a cópia não está disponível, sem link que não baixa nada", () => {
    vi.stubEnv("COURIER_SECRET", "");
    expect(show(3)).toContain("Suas 3 fichas de pacientes serão apagadas");
    expect(show(3)).toContain("não está disponível agora");
    expect(show(3)).not.toContain("href");
  });
  it("quem tem fichas lê que elas somem e baixa antes; quem não tem não vê nada", () => {
    expect(show(0)).toBe("");
    expect(show(1)).toContain("Sua ficha de paciente será apagada");
    expect(show(12)).toContain("Suas 12 fichas de pacientes serão apagadas");
    expect(show(12)).toContain('href="/painel/pacientes/baixar"');
  });
  it("aparece nos dois lugares em que o lojista exclui a conta", () => {
    for (const f of ["src/app/painel/conta/page.tsx", "src/app/(site)/perfil/page.tsx"]) expect(readFileSync(f, "utf8")).toContain("<ClientsLeaving count=");
  });
});

describe("política de privacidade", () => {
  it("diz quem decide, que é cifrado, os prazos e que não serve para outra coisa", async () => {
    const part = (await page(Privacidade)).match(/<h2 id="pacientes"[^>]*>[\s\S]*?(?=<h2)/)?.[0].replace(/<[^>]+>/g, " ") ?? "";
    expect(part).toMatch(/quem decide .* é a profissional/i);
    expect(part).toMatch(/cifrad/);
    expect(part).toContain(`${CLIENTS_KEEP_DAYS} dias`);
    expect(part).toMatch(/não usa/i);
    expect(part).toMatch(/inteligência artificial/);
    expect(part).not.toMatch(/[—–]|prontuário/);
  });
  it("a lista de clientes da loja tem a parte dela: cifrada, só da dona, e sai com a conta", async () => {
    const part = (await page(Privacidade)).match(/<h2 id="clientes"[^>]*>[\s\S]*?(?=<h2)/)?.[0].replace(/<[^>]+>/g, " ") ?? "";
    expect(part).toMatch(/cifradas/);
    expect(part).toMatch(/só pode guardar o que você autorizou/);
    expect(part).toMatch(/Se você excluir a sua conta/);
    expect(part).not.toMatch(/[—–]/);
    expect(await page(Excluir)).toMatch(/anotações que as lojas em que você pediu fizeram/);
  });
  it("excluir a conta também diz", async () => {
    expect(await page(Excluir)).toContain("fichas de pacientes");
  });
});
