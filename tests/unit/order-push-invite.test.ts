/** Convite para ligar os avisos do pedido: quando aparece, o que diz e que nunca pede a permissão sozinho. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Placed } from "@/components/site/cart/placed-view";

vi.mock("@/app/(site)/pedido/[id]/actions", () => ({ amIWatching: vi.fn(), orderPushKey: vi.fn(), unwatchMyOrder: vi.fn(), watchMyOrder: vi.fn() }));
const phone = vi.hoisted(() => ({ endpoint: null as string | null, sub: { endpoint: "e" } as unknown }));
vi.mock("@/components/painel/order-sound", async (real) => ({ ...(await real<object>()), currentPushEndpoint: async () => phone.endpoint, subscribePush: async () => phone.sub }));
vi.mock("@/app/(site)/pedido/[id]/mail-actions", () => ({ amIMailed: vi.fn() }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ({ store: { id: "s1", name: "Loja X", kind: "food", source: "DIRECT" }, closeCart: () => undefined }) }));

const { PushInvite, deviceState, inviteState, switchPush } = await import("@/components/site/push-toggle");
const { PlacedView } = await import("@/components/site/cart/placed-view");
const { placedOutcome } = await import("@/components/site/cart/placed-outcome");

const ask = vi.fn();
const disk = new Map<string, string>();
/** o aparelho: navegador, com ou sem push, e a permissão de agora */
function device({ ua = "Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile", push = true, permission = "default", standalone = false } = {}) {
  const Notification = Object.assign(function () {}, { permission, requestPermission: ask });
  const nav = { userAgent: ua, platform: "", maxTouchPoints: 5, standalone, ...(push ? { serviceWorker: {} } : {}) };
  vi.stubGlobal("navigator", nav);
  vi.stubGlobal("window", { location: { origin: "https://vitraa.test", pathname: "/loja/x", search: "" }, localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) }, addEventListener: () => {}, removeEventListener: () => {}, matchMedia: () => ({ matches: standalone }), ...(push ? { PushManager: class {}, Notification } : {}) });
  if (push) vi.stubGlobal("Notification", Notification);
}
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1";
afterEach(() => {
  vi.unstubAllGlobals();
  ask.mockClear();
});

describe("o que dá para fazer neste aparelho", () => {
  it("convida quem pode ligar; no iPhone fora do app, fala do app", () => {
    device();
    expect(deviceState()).toBe("off");
    device({ permission: "granted" });
    expect(deviceState()).toBe("off");
    device({ ua: IPHONE, push: false });
    expect(deviceState()).toBe("install");
    device({ ua: IPHONE, standalone: true });
    expect(deviceState()).toBe("off");
  });
  it("sem suporte, não convida; com a permissão negada, ensina a liberar", () => {
    device({ push: false });
    expect(deviceState()).toBe("hidden");
    device({ permission: "denied" });
    expect(deviceState()).toBe("blocked");
  });
  it("dentro do Instagram ou do Facebook no Android, manda para o Chrome; no iPhone, o caminho é o app", () => {
    for (const app of ["Instagram 350.0", "[FBAN/EMA;FBAV/400]"]) {
      device({ push: false, ua: `Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile ${app}` });
      expect(deviceState()).toBe("inapp");
    }
    device({ push: false, ua: `${IPHONE} Instagram 350.0` });
    expect(deviceState()).toBe("install");
  });
});

describe("ligar e desligar", () => {
  const actions = { watching: vi.fn(), watch: vi.fn(), unwatch: vi.fn(), offText: "Avisos desligados." };
  const flip = (more: Partial<Parameters<typeof switchPush>[0]> = {}) => switchPush({ on: false, id: "p1", token: "t", pushKey: "chave", actions, ...more });
  beforeEach(() => {
    vi.clearAllMocks();
    disk.clear();
    phone.endpoint = null;
    phone.sub = { endpoint: "e" };
    actions.watch.mockResolvedValue({ ok: true, message: "Pronto." });
    device();
    ask.mockResolvedValue("granted");
  });

  it("pergunta no toque, antes de qualquer espera, e liga", async () => {
    const pushKey = vi.fn(async () => "chave");
    const done = flip({ pushKey });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(pushKey).not.toHaveBeenCalled();
    expect(await done).toEqual({ state: "on", tone: "success", text: "Pronto." });
    expect(actions.watch).toHaveBeenCalledWith("p1", "t", phone.sub);
  });
  it("já permitido: não pergunta de novo", async () => {
    device({ permission: "granted" });
    expect((await flip()).state).toBe("on");
    expect(ask).not.toHaveBeenCalled();
  });
  it("fechou a pergunta: o convite fica; negou: ensina a liberar", async () => {
    ask.mockResolvedValue("default");
    expect(await flip()).toMatchObject({ state: null, tone: "plain" });
    ask.mockResolvedValue("denied");
    expect(await flip()).toMatchObject({ state: "blocked", tone: "error" });
    expect(actions.watch).not.toHaveBeenCalled();
  });
  it("o servidor falhou: não culpa o aparelho, e dá para tentar de novo", async () => {
    const r = await flip({ pushKey: async () => null });
    expect(r).toMatchObject({ state: null, tone: "error" });
    expect(r.text).not.toContain("aparelho");
    actions.watch.mockResolvedValue({ ok: false, message: "Muitas tentativas." });
    expect(await flip()).toEqual({ state: null, tone: "error", text: "Muitas tentativas." });
    actions.watch.mockRejectedValue(new Error("rede"));
    await expect(flip()).rejects.toThrow("rede");
  });
  it("o aparelho não aceitou: só o controle pequeno", async () => {
    phone.sub = null;
    expect(await flip()).toMatchObject({ state: "quiet", tone: "error", text: expect.stringContaining("Este aparelho") });
  });
  it("desligou: o convite deste pedido não volta ao reabrir; ligou de novo, vale outra vez", async () => {
    phone.endpoint = "e";
    expect(await flip({ on: true })).toEqual({ state: "quiet", tone: "success", text: "Avisos desligados." });
    expect(actions.unwatch).toHaveBeenCalledWith("p1", "e");
    expect(inviteState("p1")).toBe("quiet");
    expect(inviteState("p2")).toBe("off");
    await flip();
    expect(inviteState("p1")).toBe("off");
  });
});

describe("cartão", () => {
  const card = (state: Parameters<typeof PushInvite>[0]["push"]["state"], more: object = {}) =>
    renderToStaticMarkup(createElement(PushInvite, { push: { state, busy: false, toggle: async () => undefined, answered: () => {}, takeFocus: () => {} }, ...more }));
  it("iPhone: o app não enxerga o Safari, então o pedido precisa estar na conta", () => {
    expect(card("install")).toContain("Guarde antes o pedido na sua conta");
    expect(card("install", { saved: true })).toContain("entre nele com a mesma conta");
    expect(card("install", { saved: true })).not.toContain("Guarde antes");
  });
  it("não dá para dispensar: fica até ligar ou o pedido acabar", () => {
    device();
    for (const state of ["off", "install", "blocked", "inapp"] as const) for (const strong of [true, false]) expect(card(state, { strong })).not.toContain("Agora não");
  });
  it("bloqueado: os passos para liberar e o botão para tentar de novo", () => {
    device({ permission: "denied" });
    expect(card("blocked")).toContain("ao lado do endereço");
    expect(card("blocked")).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Já permiti/);
  });
  it("dentro do Instagram: o pedido abre no Chrome", () => {
    device({ push: false, ua: "Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Instagram 350.0" });
    const h = card("inapp", { href: "/pedido/p1?t=x" });
    expect(h).toContain("intent://vitraa.test/pedido/p1?t=x#Intent");
    expect(h).toContain("Copiar link");
  });
  it("botão para ligar; no iPhone, link para o app no lugar do botão", () => {
    expect(card("off")).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Ativar avisos/);
    expect(card("off")).not.toContain("/baixar");
    expect(card("install")).toContain('href="/baixar"');
    expect(card("install")).toContain("No iPhone");
    expect(card("install")).not.toContain("<button");
  });
  it("horário marcado: promete o lembrete, não os passos do pedido", () => {
    const reminder = "Lembramos na véspera e 2 horas antes, e avisamos se algo mudar.";
    expect(card("off", { reminder })).toContain("Receba os avisos do seu horário");
    expect(card("off", { reminder })).toContain(reminder);
    expect(card("off", { reminder })).not.toContain("a cada passo");
    // no iPhone, o caminho até o app continua dito
    expect(card("install", { reminder })).toContain("No iPhone");
  });
  it("iPhone fora do app, com conta: diz que o e-mail também chega; sem conta, não promete", () => {
    expect(card("install", { saved: true, email: true })).toContain("por e-mail");
    expect(card("install", { saved: true })).not.toContain("e-mail");
    expect(card("off", { email: true })).not.toContain("e-mail");
  });
  it("sem insistir quando não dá", () => {
    expect(card("hidden")).toBe("");
    expect(card("quiet")).toBe("");
  });
});

describe("tela do pedido enviado", () => {
  const view = (more: Partial<Placed> = {}) =>
    renderToStaticMarkup(createElement(PlacedView, { titleId: "t", placed: { number: 7, href: "/pedido/p1?t=x", whatsapp: "https://wa.me/5518999990000", order: { id: "p1", token: "x" }, ...more } }));
  const still = { settled: new Promise<null>(() => {}), on: new Promise<boolean>(() => {}) };
  beforeEach(() => disk.clear());

  it("primeiro os avisos: a tela diz que o pedido foi enviado e só tem ativar ou continuar sem eles", () => {
    device();
    for (const whatsapp of ["https://wa.me/5518999990000", null]) {
      const h = view({ whatsapp, autoOpen: whatsapp !== null });
      expect(h).toContain("Pedido enviado");
      expect(h).toContain("Ativar avisos");
      expect(h).toContain("Continuar sem avisos");
      expect(h).not.toContain("Acompanhar pedido");
      expect(h).not.toContain("wa.me");
      expect(h.includes("Depois abrimos o WhatsApp da loja")).toBe(whatsapp !== null);
    }
    expect(ask).not.toHaveBeenCalled();
  });
  it("mostra um aviso de exemplo com o passo que a loja dá", () => {
    device();
    expect(view({ sample: "Seu pedido saiu para entrega" })).toContain("Seu pedido saiu para entrega");
  });
  it("bloqueado, iPhone fora do app e dentro do Instagram: a mesma tela, com o caminho de cada um", () => {
    device({ permission: "denied" });
    expect(view()).toContain("Já permiti");
    device({ ua: IPHONE, push: false });
    // abre em outra aba: a mensagem da loja ainda espera nesta
    expect(view()).toMatch(/<a[^>]*href="\/baixar"[^>]*target="_blank"|<a[^>]*target="_blank"[^>]*href="\/baixar"/);
    device({ push: false, ua: "Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Instagram 350.0" });
    expect(view()).toContain("intent://vitraa.test/pedido/p1?t=x#Intent");
  });
  it("iPhone sem conta: guardar o pedido vem na mesma tela, em outra aba; com conta, não", () => {
    device({ ua: IPHONE, push: false });
    expect(view({ guest: { id: "p1", token: "x" } })).toMatch(/<a[^>]*target="_blank"[^>]*href="\/cadastro\?motivo=pedido/);
    expect(view()).not.toContain("/cadastro");
  });
  it("aparelho sem avisos: direto para o pedido enviado", () => {
    device({ push: false });
    expect(view()).toContain("Acompanhar pedido");
    expect(view()).not.toContain("Ativar avisos");
  });
  it("com a pergunta do navegador aberta ou já ligando: diz para permitir, sem a tela dos avisos", () => {
    device();
    expect(view({ alerts: still })).toContain("Toque em Permitir");
    expect(view({ alerts: still })).not.toContain("Ativar avisos");
    device({ permission: "granted" });
    expect(view({ alerts: still })).not.toContain("Toque em Permitir");
  });
  it("pedido que já acabou: sem avisos", () => {
    device();
    for (const status of ["CANCELLED", "COMPLETED"] as const) expect(view({ whatsapp: null, outcome: placedOutcome({ status, storeName: "Loja X", number: "#0007" }) })).not.toContain("Ativar avisos");
  });
});
