/** O aceite único do "Navegar" e a faixa de quem está mostrando a posição. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const kept = new Map<string, string>();
vi.stubGlobal("window", { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
vi.mock("@/app/motoboy/track-actions", () => ({ arrivingAction: null, startShareAction: null, stopShareAction: null }));
const { answerAccept, barOf, AcceptText, navigateStep } = await import("@/components/motoboy-app/ride-position");
const { acceptStore, choiceStore, toldStore, forgetAccept } = await import("@/components/motoboy-app/accept-store");

const html = (ways: boolean) => renderToStaticMarkup(createElement(AcceptText, { ways, client: false, onClient: () => {} }));
beforeEach(() => forgetAccept());

describe("o aceite", () => {
  it("diz para onde a posição vai, quem vê, até quando, e a chave do cliente começa desligada", () => {
    const t = html(true);
    expect(t).toContain("sua posição vai à Geoapify, sem o seu nome");
    expect(t).toMatch(/role="switch" aria-checked="false"/);
    expect(t).toContain("Só o cliente do pedido e a loja veem");
    expect(t).toContain("quando você sai para entregar");
    expect(t).toContain("se apaga no fim");
    expect(t).toContain("para as próximas entregas");
  });
  it("sem rota no servidor, não fala em Geoapify", () => expect(html(false)).not.toContain("Geoapify"));

  const loc = () => ({ turnOn: vi.fn(), turnOff: vi.fn() });
  it("aceitou só o mapa: liga o mapa e nada ao cliente", () => {
    const l = loc();
    expect(navigateStep(true)).toBe("ask");
    answerAccept(l, true, { map: true, client: false });
    expect(l.turnOn).toHaveBeenCalledOnce();
    expect(toldStore.get()).toBe(true);
    expect(acceptStore.get()).toEqual({ asked: true, client: false });
  });
  it("nas próximas, quem aceitou liga sem pergunta; quem recusou não é perguntado", () => {
    answerAccept(loc(), true, { map: true, client: true });
    choiceStore.set(true);
    expect(acceptStore.get()).toEqual({ asked: true, client: true });
    expect(navigateStep(true)).toBe("on");
    forgetAccept();
    const l = loc();
    answerAccept(l, true, { map: false, client: true });
    expect(l.turnOff).toHaveBeenCalledOnce();
    expect(acceptStore.get().client).toBe(false);
    expect(toldStore.get()).toBe(false);
    expect(navigateStep(true)).toBe("nothing");
  });
  it("aceitou sem a rota ligada: não vale como aceite da Geoapify", () => {
    answerAccept(loc(), false, { map: true, client: false });
    expect(toldStore.get()).toBe(false);
  });
  it("outra conta no aparelho começa do zero", () => {
    answerAccept(loc(), true, { map: true, client: true });
    choiceStore.set(true);
    forgetAccept();
    expect([acceptStore.get(), choiceStore.get(), toldStore.get()]).toEqual([{ asked: false, client: null }, false, false]);
  });
});

describe("a faixa", () => {
  const off = { orderId: null, live: false, sentAt: null, issue: null, unsaved: null, waiting: null };
  it("desligado: nada", () => expect(barOf(off)).toBeNull());
  it("ligado e chegando: o cliente vê", () => expect(barOf({ ...off, orderId: "a", live: true, sentAt: 1 })).toMatchObject({ orderId: "a", text: "O cliente vê onde você está", on: true }));
  it("ligado, sem nenhum envio ainda: não diz que o cliente vê", () => expect(barOf({ ...off, orderId: "a" })!.text).toBe("Procurando onde você está…"));
  it("sem internet: não promete que está ao vivo", () => expect(barOf({ ...off, orderId: "a", sentAt: 1, issue: { orderId: "a", kind: "offline" } })!.text).toBe("Sem internet. O cliente vê a última posição"));
  it("esperando o toque: oferece ligar", () => expect(barOf({ ...off, waiting: "a" })).toMatchObject({ orderId: "a", on: false, text: "O envio ao cliente está parado" }));
  it("desligou sem internet: conta que a última posição ainda não saiu, sem botão", () => expect(barOf({ ...off, unsaved: "a" })).toMatchObject({ on: null, text: "Desligado. Falta internet para apagar a última posição" }));
});
