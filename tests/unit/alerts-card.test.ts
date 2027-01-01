/** Cartão "Ligue os avisos" do início do painel: o que o servidor manda e o que cada aparelho vê. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/painel/pedidos/actions", () => ({ savePushSubscription: vi.fn(), sendTestPush: vi.fn() }));
vi.mock("@/lib/safe-action", () => ({ runAction: vi.fn(), reportActionFailure: vi.fn() }));

const { AlertsCard, deviceState } = await import("@/components/painel/alerts-card");
const { NotifyHelp, notifySteps } = await import("@/components/painel/notify-help");

describe("cartão de avisos", () => {
  it("sem aparelho: uma linha e um botão, sem o passo a passo aberto", () => {
    const html = renderToStaticMarkup(createElement(AlertsCard, { off: true, pushKey: "k" }));
    expect(html).toContain("Avisos desligados");
    expect(html).toMatch(/<button[^>]*h-11[^>]*>Ligar avisos/);
    expect(html).not.toContain("<ol");
  });
  it("com aparelho inscrito: não aparece", () => {
    expect(renderToStaticMarkup(createElement(AlertsCard, { off: false, pushKey: "k" }))).toBe("");
  });
});

describe("o que dá para fazer neste aparelho", () => {
  it("iPhone sem o app instalado vem antes de tudo (o Safari nem tem a permissão)", () => {
    expect(deviceState({ ios: true, supported: false, permission: "unsupported" })).toBe("ios");
  });
  it("navegador sem suporte, bloqueado e livre para pedir", () => {
    expect(deviceState({ ios: false, supported: false, permission: "unsupported" })).toBe("unsupported");
    expect(deviceState({ ios: false, supported: true, permission: "denied" })).toBe("denied");
    expect(deviceState({ ios: false, supported: true, permission: "default" })).toBe("ask");
    expect(deviceState({ ios: false, supported: true, permission: "granted" })).toBe("ask");
  });
});

describe("passo a passo", () => {
  it("o último passo do iPhone fala do lugar em que a pessoa está", () => {
    expect(notifySteps("ios", "home").at(-1)).toContain("Ligar avisos");
    expect(notifySteps("ios", "home").at(-1)).not.toContain("Pedidos");
    expect(notifySteps("ios", "board").at(-1)).toContain("Ativar avisos");
  });
  it("o quadro de pedidos mantém a ajuda que abre e fecha", () => {
    const html = renderToStaticMarkup(createElement(NotifyHelp, { kind: "denied", onClose: () => {} }));
    expect(html).toContain("Os avisos estão bloqueados neste aparelho");
    expect(html).toContain('aria-label="Fechar"');
  });
});
