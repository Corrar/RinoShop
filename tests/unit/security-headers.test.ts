/** Cabeçalhos de segurança que valem para o site inteiro (next.config.ts). */
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("cabeçalhos de segurança", () => {
  it("a janela que o app abre (Meta, no Conectar WhatsApp) consegue responder; quem abre o app de fora não ganha acesso a ele", async () => {
    const rules = await nextConfig.headers!();
    // o painel navega sem recarregar: vale o cabeçalho da primeira página aberta, então a regra é uma só para o site
    const coop = rules.flatMap((r) => r.headers.filter((h) => h.key === "Cross-Origin-Opener-Policy").map((h) => [r.source, h.value]));
    expect(coop).toEqual([["/:path*", "same-origin-allow-popups"]]);
  });
});
