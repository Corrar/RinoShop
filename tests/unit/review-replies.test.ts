import { describe, expect, it } from "vitest";
import { replyProgress, waitsReply } from "@/lib/review-replies";

const r = (comment: string, reply: string | null = null) => ({ comment, reply });

describe("avaliações que esperam resposta da loja", () => {
  it("nota sem comentário não espera resposta", () => {
    expect(waitsReply(r(""))).toBe(false);
    expect(waitsReply(r("   "))).toBe(false);
    expect(waitsReply(r("Muito bom!"))).toBe(true);
    expect(waitsReply(r("Muito bom!", "Obrigada!"))).toBe(false);
  });

  it("a porcentagem conta só o que dava para responder", () => {
    // duas notas soltas, um comentário respondido e um esperando: 1 de 2
    expect(replyProgress([r(""), r(""), r("Bom", "Valeu"), r("Ruim")])).toEqual({ answered: 1, waiting: 1, toAnswer: 2 });
    // só notas: não há o que responder
    expect(replyProgress([r(""), r("")])).toEqual({ answered: 0, waiting: 0, toAnswer: 0 });
  });
});
