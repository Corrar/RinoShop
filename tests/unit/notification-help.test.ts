/** Como liberar os avisos bloqueados e sair do navegador do Instagram. */
import { describe, expect, it } from "vitest";
import { chromeLink, orderHrefOutside, unblockSteps } from "@/lib/notification-help";

const ANDROID = "Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile";
describe("liberar os avisos", () => {
  it("cada aparelho tem o seu caminho, em três passos", () => {
    const all = [{ ua: ANDROID }, { ua: ANDROID, app: true }, { ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari", app: true }, { ua: "Mozilla/5.0 (Windows NT 10.0) Chrome/140" }].map(unblockSteps);
    for (const steps of all) expect(steps).toHaveLength(3);
    expect(new Set(all.map((s) => s[0])).size).toBe(4);
    expect(all[0][0]).toContain("endereço");
    // instalado não tem barra de endereço
    expect(all[1].join()).not.toContain("endereço");
    expect(all[2][0]).toContain("Ajustes");
  });
});
describe("liberar os avisos: aparelhos que se parecem com outro", () => {
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  it("iPad com o app: diz que é Macintosh, mas o caminho é o dos Ajustes", () => {
    expect(unblockSteps({ ua: `${MAC} Version/18.0 Safari/605.1.15`, app: true, touch: true })[0]).toBe("Abra os Ajustes do iPad");
  });
  it("instalado no computador: não tem barra de endereço", () => {
    for (const ua of [`${MAC} Chrome/140 Safari/537.36`, "Mozilla/5.0 (Windows NT 10.0) Chrome/140 Edg/140", `${MAC} Version/18.0 Safari/605.1.15`]) {
      const steps = unblockSteps({ ua, app: true });
      expect(steps).toHaveLength(3);
      expect(steps.join()).not.toContain("endereço");
    }
  });
  it("Safari do Mac: fica nos Ajustes do Safari; no Chrome do Mac, ao lado do endereço", () => {
    expect(unblockSteps({ ua: `${MAC} Version/18.0 Safari/605.1.15` }).join()).toContain("Sites");
    expect(unblockSteps({ ua: `${MAC} Chrome/140 Safari/537.36` })[0]).toContain("endereço");
  });
});
describe("o pedido aberto em outro navegador", () => {
  it("com a chave, o próprio endereço; só na conta, passa por entrar para não cair em não encontrado", () => {
    expect(orderHrefOutside("p1", "x")).toBeUndefined();
    expect(orderHrefOutside("p1", null)).toBe("/entrar?next=%2Fpedido%2Fp1");
  });
});
describe("abrir no Chrome", () => {
  it("leva o endereço inteiro, com a chave do pedido", () => {
    expect(chromeLink("https://vitraa.com.br/pedido/p1?t=a%2Bb")).toBe("intent://vitraa.com.br/pedido/p1?t=a%2Bb#Intent;scheme=https;package=com.android.chrome;end");
  });
});
