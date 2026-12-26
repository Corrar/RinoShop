import { describe, expect, it } from "vitest";
import { pollOutcome } from "@/components/painel/poll-outcome";

describe("resposta da consulta do painel (/api/painel/pedidos)", () => {
  it("sessão encerrada e falta de acesso não são falta de internet", () => {
    expect(pollOutcome(200)).toBe("ok");
    expect(pollOutcome(401)).toBe("signed-out");
    // saiu da equipe, ou a loja não existe mais
    expect(pollOutcome(404)).toBe("no-access");
  });
  it("erro do servidor ou da rede passa: tenta de novo", () => {
    for (const status of [403, 408, 429, 500, 502, 503, 504]) expect(pollOutcome(status)).toBe("retry");
  });
});
