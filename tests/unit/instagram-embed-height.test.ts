import { describe, expect, it } from "vitest";
import { embedVisibleHeight } from "@/lib/instagram/links";

describe("altura visível do quadro do Instagram", () => {
  it("tira o rodapé (curtidas e comentário) e deixa cabeçalho e foto", () => {
    expect(embedVisibleHeight(536, 328)).toBe(382); // quadrado: 54 + 328
    expect(embedVisibleHeight(618, 328)).toBe(464); // 4:5: 54 + 410
    expect(embedVisibleHeight(380, 328)).toBe(226); // deitado (1,91:1)
  });
  it("quadro baixo demais para ter foto e rodapé (post apagado): mostra inteiro", () => {
    expect(embedVisibleHeight(330, 328)).toBe(330);
    expect(embedVisibleHeight(210, 328)).toBe(210);
  });
});
