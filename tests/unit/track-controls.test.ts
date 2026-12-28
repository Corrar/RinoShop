/** Os controles do entregador na entrega a caminho: "Estou chegando" e a posição. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DeliveryTrack } from "@/lib/track-text";

vi.mock("@/app/motoboy/track-actions", () => ({ arrivingAction: null, startShareAction: null, stopShareAction: null }));
const { ShareAsk, TrackControls } = await import("@/components/motoboy-app/track-controls");

const show = (track: Partial<DeliveryTrack> = {}) =>
  renderToStaticMarkup(createElement(TrackControls, { orderId: "p1", track: { arriving: false, sharing: false, ...track }, onChanged: async () => {} })).replace(/<svg.*?<\/svg>/g, "");

describe("TrackControls", () => {
  it("desligado: uma linha curta, sem o texto longo", () => {
    const html = show();
    expect(html).toContain("Estou chegando");
    expect(html).toMatch(/role="switch" aria-checked="false"/);
    expect(html).toContain("Opcional. Só até a entrega.");
    expect(html).not.toContain("O celular vai pedir");
  });
  it("antes de pedir a permissão: quem vê, até quando, que dá para desligar, e as duas saídas", () => {
    const html = renderToStaticMarkup(createElement(ShareAsk, { onYes: () => {}, onNo: () => {} }));
    expect(html).toContain("Só o cliente deste pedido e a loja veem, só até a entrega e só com esta tela aberta");
    expect(html).toContain("Para traçar o caminho, sua posição também pode ir à Geoapify, sem o seu nome.");
    expect(html).toContain("dá para desligar quando quiser");
    expect(html).toContain("O celular vai pedir a sua permissão");
    expect(html).toContain("A escolha fica neste celular para as próximas entregas");
    expect(html).toMatch(/>Mostrar<.*>Agora não</);
  });
  it("ligado: conta que com a tela apagada ou no Maps a posição para", () => {
    const html = show({ sharing: true });
    expect(html).toMatch(/role="switch" aria-checked="true"/);
    expect(html).toContain("Com a tela apagada ou no Google Maps, a posição para de atualizar");
  });
  it("já avisou: não oferece avisar de novo", () => {
    const html = show({ arriving: true });
    expect(html).toContain("O cliente sabe que você está chegando");
    expect(html).not.toMatch(/<button[^>]*>\s*Estou chegando/);
  });
});
