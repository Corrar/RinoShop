/** As palavras do Início por profissão: todas preenchidas, curtas e sem contrariar a regra de cada conselho. */
import { describe, expect, it } from "vitest";
import { PRO_WORDS } from "@/lib/home/words";
import { PACKS, type PackId } from "@/lib/trade-packs";

describe("palavras da profissão", () => {
  it("saúde e advocacia não recebem convite para mostrar trabalho em foto", () => {
    for (const id of Object.keys(PACKS) as PackId[]) if (PACKS[id].careful.noResults || PACKS[id].kind === "health") expect(PRO_WORDS[id].photo, id).toBeUndefined();
  });
  it("a pergunta diz o trabalho, não uma palavra solta", () => {
    expect(PRO_WORDS.projeto.area).toBe("arquitetura ou engenharia");
    const vague = ["projetos", "design", "aulas", "imóveis", "cuidados", "chaves", "despachante", "piscinas", "elétrica", "obras", "limpeza", "cerimonial", "treinos", "cabelo"];
    for (const [id, w] of Object.entries(PRO_WORDS)) expect(vague, id).not.toContain(w.area);
  });
  it("textos curtos, sem travessão, e a área serve em 'Você trabalha com ___?'", () => {
    for (const [id, w] of Object.entries(PRO_WORDS)) {
      expect(w.area, id).toMatch(/^[a-zà-ú][a-zà-ú -]{2,28}$/);
      expect(JSON.stringify(w), id).not.toMatch(/[—–]/);
      if (w.photo) expect(w.photo.length, id).toBeLessThan(32);
    }
  });
});
