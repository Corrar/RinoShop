import { describe, expect, it } from "vitest";
import { greeting } from "@/components/site/site-header";

/* "Bom dia" segue o relógio da cidade escolhida: Três Lagoas/MS fica 1 hora atrás de Brasília */

const MS = "America/Campo_Grande";
const at = (iso: string) => new Date(iso);

describe("saudação do Início", () => {
  it("11:13 em Três Lagoas ainda é manhã (12:13 em Brasília)", () => {
    expect(greeting(at("2026-12-26T15:13:00Z"), MS)).toBe("Bom dia");
    expect(greeting(at("2026-12-26T15:13:00Z"))).toBe("Boa tarde");
  });

  it("17:30 em Três Lagoas ainda é tarde, e 04:30 ainda é madrugada", () => {
    expect(greeting(at("2026-12-26T21:30:00Z"), MS)).toBe("Boa tarde");
    expect(greeting(at("2026-12-26T21:30:00Z"))).toBe("Boa noite");
    expect(greeting(at("2026-12-26T08:30:00Z"), MS)).toBe("Boa madrugada");
    expect(greeting(at("2026-12-26T08:30:00Z"))).toBe("Bom dia");
  });

  it("meia-noite é madrugada nos dois", () => {
    expect(greeting(at("2026-12-26T03:00:00Z"))).toBe("Boa madrugada");
    expect(greeting(at("2026-12-26T04:00:00Z"), MS)).toBe("Boa madrugada");
  });
});
