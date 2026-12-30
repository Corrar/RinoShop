/** Avisos ligados no mesmo toque de "Enviar pedido": a linha da sacola, a pergunta no gesto e o tempo que o WhatsApp espera. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ sub: { endpoint: "e" } as unknown }));
vi.mock("@/components/painel/order-sound", async (real) => ({ ...(await real<object>()), currentPushEndpoint: async () => null, subscribePush: async () => phone.sub }));

const { AlertsHint, OPEN_WA_MS, alertsLine, alertsSample, alertsSteps, askAlerts, connectAlerts, shouldAsk } = await import("@/components/site/cart/order-alerts");
const { autoAlerts, inviteState } = await import("@/components/site/push-toggle");

const ask = vi.fn();
const disk = new Map<string, string>();
const Notification = Object.assign(function () {}, { permission: "default", requestPermission: ask });
const actions = { watching: vi.fn(), watch: vi.fn(), unwatch: vi.fn(), offText: "" };

function device({ push = true, permission = "default", ua = "Chrome/140 Mobile" } = {}) {
  Notification.permission = permission;
  vi.stubGlobal("navigator", { userAgent: ua, platform: "", maxTouchPoints: 5, ...(push ? { serviceWorker: {} } : {}) });
  vi.stubGlobal("window", { localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) }, setTimeout, clearTimeout, matchMedia: () => ({ matches: false }), ...(push ? { PushManager: class {}, Notification } : {}) });
  vi.stubGlobal("Notification", Notification);
}

beforeEach(() => {
  vi.clearAllMocks();
  disk.clear();
  phone.sub = { endpoint: "e" };
  actions.watch.mockResolvedValue({ ok: true, message: "Pronto." });
  device();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a linha da sacola", () => {
  it("aparece para quem ainda não respondeu e para quem já permitiu; bloqueado, sem suporte e iPhone fora do app, não", () => {
    expect(alertsLine()).toBe("ask");
    device({ permission: "granted" });
    expect(alertsLine()).toBe("on");
    device({ permission: "denied" });
    expect(alertsLine()).toBeNull();
    device({ push: false });
    expect(alertsLine()).toBeNull();
    device({ push: false, ua: "iPhone Safari" });
    expect(alertsLine()).toBeNull();
  });
  it("diz os passos que a loja dá, com as palavras de cada tipo de pedido", () => {
    expect(alertsSteps({ mode: "DELIVERY" })).toBe("Aceito, saiu para entrega e entregue");
    expect(alertsSteps({ mode: "PICKUP" })).toBe("Aceito e pronto para retirar");
    expect(alertsSteps({ mode: null })).toBe("Aceito e pronto");
    for (const o of [{ mode: "DELIVERY", service: true }, { mode: "PICKUP", service: true, booked: true }]) expect(alertsSteps(o)).not.toMatch(/entrega|retirar/);
  });
  it("avisa que é para permitir, sem como desligar", () => {
    const h = renderToStaticMarkup(createElement(AlertsHint, { steps: "Aceito e pronto" }));
    expect(h).toContain("Permitir");
    expect(h).toContain("aceito e pronto");
    expect(h).not.toMatch(/<button|role="switch"/);
  });
  it("o exemplo de aviso fala do que vai acontecer com este pedido", () => {
    expect(alertsSample({ mode: "DELIVERY" })).toBe("Seu pedido saiu para entrega");
    expect(alertsSample({ mode: "PICKUP" })).toBe("Pedido pronto para retirar");
    expect(alertsSample({ mode: null })).toBe("Seu pedido está pronto");
    for (const o of [{ mode: "DELIVERY", service: true }, { mode: "PICKUP", service: true, booked: true }]) expect(alertsSample(o)).not.toMatch(/entrega|retirar/);
    // o horário pode ser hoje ou daqui a dias: o exemplo não diz quando
    expect(alertsSample({ mode: "PICKUP", service: true, booked: true })).toBe("Lembrete do seu horário");
  });
  it("a tela que pede para ativar não aparece para quem já permitiu e só está com a internet lenta", () => {
    expect(shouldAsk("wait", "default")).toBe(false);
    expect(shouldAsk("on", "granted")).toBe(false);
    expect(shouldAsk("late", "granted")).toBe(false);
    expect(shouldAsk("late", "default")).toBe(true);
    expect(shouldAsk("off", "granted")).toBe(true);
    expect(shouldAsk("off", undefined)).toBe(true);
  });
});

describe("a pergunta, no toque", () => {
  it("sai na hora, sem esperar nada", async () => {
    ask.mockResolvedValue("granted");
    const answer = askAlerts("chave-1");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(await answer.allowed).toBe(true);
  });
  it("reenvio do mesmo pedido não pergunta de novo; o pedido seguinte pergunta", async () => {
    ask.mockResolvedValue("default");
    expect(await askAlerts("chave-2").allowed).toBe(false);
    expect(await askAlerts("chave-2").allowed).toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
    await askAlerts("chave-3").allowed;
    expect(ask).toHaveBeenCalledTimes(2);
  });
  it("já respondida: usa a resposta", async () => {
    device({ permission: "granted" });
    expect(await askAlerts("chave-4").allowed).toBe(true);
    device({ permission: "denied" });
    expect(await askAlerts("chave-4").allowed).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });
  it("navegador que falha ao perguntar não derruba o envio", async () => {
    ask.mockImplementation(() => {
      throw new Error("sem gesto");
    });
    expect(await askAlerts("chave-5").allowed).toBe(false);
    ask.mockRejectedValue(new Error("fora"));
    expect(await askAlerts("chave-6").allowed).toBe(false);
  });
});

describe("ligar o aviso do pedido criado", () => {
  const order = { id: "p1", token: "t" };
  const connect = (allowed: Promise<boolean>, pushKey = async (): Promise<string | null> => "chave", spent = 0) => connectAlerts({ answer: { allowed, tappedAt: Date.now() - spent }, order, pushKey, actions });
  const state = async (p: Promise<unknown>) => {
    let done = false;
    void p.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(0);
    return done;
  };

  it("permitiu: inscreve e só então libera o WhatsApp", async () => {
    device({ permission: "granted" });
    let watched: (v: object) => void = () => {};
    actions.watch.mockReturnValue(new Promise((r) => (watched = r)));
    vi.useFakeTimers();
    const a = connect(Promise.resolve(true));
    expect(await state(a.settled)).toBe(false);
    expect(actions.watch).toHaveBeenCalledWith("p1", "t", phone.sub);
    watched({ ok: true, message: "" });
    expect(await state(a.settled)).toBe(true);
    expect(await a.on).toBe(true);
  });
  it("não permitiu: segue na hora", async () => {
    vi.useFakeTimers();
    const a = connect(Promise.resolve(false));
    expect(await state(a.settled)).toBe(true);
    expect(await a.on).toBe(false);
    expect(actions.watch).not.toHaveBeenCalled();
  });
  it("não respondeu: segue depois de poucos segundos, e a resposta atrasada ainda liga", async () => {
    vi.useFakeTimers();
    let answer: (v: boolean) => void = () => {};
    const a = connect(new Promise((r) => (answer = r)));
    await vi.advanceTimersByTimeAsync(OPEN_WA_MS - 10);
    expect(await state(a.settled)).toBe(false);
    await vi.advanceTimersByTimeAsync(20);
    expect(await state(a.settled)).toBe(true);
    device({ permission: "granted" });
    answer(true);
    expect(await a.on).toBe(true);
  });
  it("o prazo conta do toque: depois de 5 s dele o navegador barra o WhatsApp, por mais que o envio tenha demorado", async () => {
    expect(OPEN_WA_MS).toBeLessThan(5000);
    vi.useFakeTimers();
    const a = connect(new Promise(() => {}), undefined, 3000);
    await vi.advanceTimersByTimeAsync(OPEN_WA_MS - 3000 - 10);
    expect(await state(a.settled)).toBe(false);
    await vi.advanceTimersByTimeAsync(20);
    expect(await state(a.settled)).toBe(true);
    const slow = connect(new Promise(() => {}), undefined, 20_000);
    await vi.advanceTimersByTimeAsync(1);
    expect(await state(slow.settled)).toBe(true);
  });
  it("inscrição presa ou com erro: segue sem aviso, sem lançar", async () => {
    device({ permission: "granted" });
    vi.useFakeTimers();
    const stuck = connect(Promise.resolve(true), () => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(OPEN_WA_MS + 10);
    expect(await state(stuck.settled)).toBe(true);
    actions.watch.mockRejectedValue(new Error("rede"));
    const failed = connect(Promise.resolve(true));
    expect(await state(failed.settled)).toBe(true);
    expect(await failed.on).toBe(false);
    phone.sub = null;
    expect(await connect(Promise.resolve(true)).on).toBe(false);
  });
  it("o aparelho não aceitou: o convite deste pedido continua valendo", async () => {
    device({ permission: "granted" });
    await connect(Promise.resolve(true)).on;
    expect(inviteState("p1")).toBe("off");
  });
});

describe("página do pedido liga sozinha", () => {
  it("só com a permissão dada, sem ter desligado neste pedido", async () => {
    expect(autoAlerts("p1", true)).toBe(false);
    device({ permission: "granted" });
    expect(autoAlerts("p1", true)).toBe(true);
    disk.set("vitraa:avisos:dispensou", '["p1"]');
    expect(autoAlerts("p1", true)).toBe(false);
    expect(autoAlerts("p2", true)).toBe(true);
    device({ permission: "denied" });
    expect(autoAlerts("p2", true)).toBe(false);
    device({ push: false });
    expect(autoAlerts("p2", true)).toBe(false);
  });
  it("só no pedido da conta, ou feito sem conta neste aparelho: a loja e quem recebeu o link não ficam no lugar do cliente", () => {
    device({ permission: "granted" });
    expect(autoAlerts("p3", false)).toBe(false);
    const made = (id: string, more: object = {}) => ({ id, token: "t", number: 1, storeName: "Loja X", storeSlug: "x", total: 1, createdAt: 1, ...more });
    disk.set("rinoshop:orders", JSON.stringify([made("p3"), made("p4", { account: "u1" })]));
    expect(autoAlerts("p3", false)).toBe(true);
    // era de uma conta que saiu deste aparelho
    expect(autoAlerts("p4", false)).toBe(false);
    expect(autoAlerts("p4", true)).toBe(true);
  });
});
