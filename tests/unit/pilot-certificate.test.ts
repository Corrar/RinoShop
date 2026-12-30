/** Certificado da loja piloto: o nome da dona não aparece duas vezes. Gente inventada. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/brand/mascot", () => ({ Mascot: () => null }));
const { PilotCertificate } = await import("@/components/pilot/pilot");

const title = (ownerName: string, storeName: string) =>
  /<h2[^>]*>(.*?)<\/h2>/.exec(renderToStaticMarkup(createElement(PilotCertificate, { number: 4, storeName, ownerName, since: new Date("2026-12-01T12:00:00Z"), pending: false })))![1].replace(/<[^>]+>/g, "");

describe("título do certificado", () => {
  it("chama a pessoa pelo nome e diz a loja", () => {
    expect(title("Téo", "Espaço do Corte")).toBe("Téo, Espaço do Corte é a empresa piloto nº 4 de 10.");
  });
  it("loja com o nome da dona: diz uma vez só, com ou sem acento", () => {
    expect(title("Lívia", "Lívia Torres")).toBe("Lívia Torres é a empresa piloto nº 4 de 10.");
    expect(title("Livia", "LÍVIA Torres")).toBe("LÍVIA Torres é a empresa piloto nº 4 de 10.");
    expect(title("Ana", "Anabela Doces")).toBe("Ana, Anabela Doces é a empresa piloto nº 4 de 10.");
  });
  it("sem nome da dona, começa pela loja", () => {
    expect(title("", "Espaço do Corte")).toBe("Espaço do Corte é a empresa piloto nº 4 de 10.");
  });
});
