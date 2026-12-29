/** Código de entrega nas três telas: o cliente vê, o entregador digita, a loja acompanha. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Delivery } from "@/lib/staff";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("react-dom", async (load) => ({ ...(await load<typeof import("react-dom")>()), createPortal: (node: unknown) => node }));
vi.mock("@/app/equipe/actions", () => ({ advanceDeliveryAction: null, askStoreAction: null }));
vi.mock("@/app/motoboy/offer-actions", () => ({ acceptDeliveryAction: null, refuseDeliveryAction: null }));
vi.mock("@/app/painel/pedidos/actions", () => ({ savePushSubscription: null }));
vi.mock("@/app/(site)/pedido/[id]/actions", () => ({ amIWatching: null, cancelMyOrder: null, unwatchMyOrder: null, watchMyOrder: null }));
const { DeliveryCard, DeliveryList } = await import("@/components/equipe/delivery-list");
const { AskStore, codeDigits } = await import("@/components/equipe/code-entry");
const { newerSnapshot, OrderTracker, sameSnapshot } = await import("@/components/site/order-tracker");
const { OrderDialog } = await import("@/components/painel/order-dialog");
const { OrderBoard, asksBeforeDone } = await import("@/components/painel/order-board");

beforeAll(() => void vi.stubGlobal("document", { body: {} }));
afterAll(() => vi.unstubAllGlobals());
const plain = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const TZ = "America/Sao_Paulo";

describe("entregador", () => {
  const card = (more: Partial<Delivery> = {}) =>
    renderToStaticMarkup(
      createElement(DeliveryList, {
        slug: "x", done: [], storeCity: "Rinópolis - SP", storePhone: null, pushKey: null,
        open: [
          {
            id: "p1", number: 12, status: "READY", customerName: "Ana Lima", customerPhone: "18900000001", address: "Rua B, 2, Centro", neighborhood: "Centro", reference: "", payment: "CASH", changeFor: null, total: 3000, paid: false, openPrice: false,
            preferredSlot: null, slotMinutes: null, professionalName: null, tz: TZ, itemCount: 1, items: [{ qty: 1, name: "Pizza" }], handoff: { triesLeft: 5, asked: null }, track: null, ...more,
          } as unknown as Delivery,
        ],
      }),
    );

  it("tocar no endereço abre a rota no Maps", () => {
    const html = card();
    expect(html).toMatch(/<a [^>]*href="https:\/\/www\.google\.com\/maps\/dir\/\?api=1&amp;destination=Rua%20B%2C%202[^"]*"[^>]*>(?:(?!<\/a>).)*Rua B, 2, Centro(?:(?!<\/a>).)*Abrir rota no Maps/);
    expect(html).not.toContain("maps/search");
    expect(plain(html)).not.toContain("sem número");
    expect(plain(card({ address: "Rua B, Centro" }))).toContain("Endereço sem número. Confirme com o cliente antes de sair.");
  });

  it("a caminho: pede os 6 números, com o teclado de números e sem o aparelho completar", () => {
    const html = card();
    expect(html).toMatch(/<input[^>]*inputMode="numeric"/i);
    expect(html).toMatch(/<input[^>]*autoComplete="off"/i);
    expect(plain(html)).toContain("Código do cliente");
    expect(plain(html)).toContain("Cliente sem o código?");
    expect(plain(html)).not.toContain("tentativa");
  });

  it("o código: um campo só para o leitor de tela, com 6 quadradinhos desenhados", () => {
    const html = card();
    expect(html.match(/<input/g)).toHaveLength(1);
    expect(html.match(/data-quadradinho/g)).toHaveLength(6);
    expect(html).toMatch(/aria-hidden="true"[^>]*>(?:(?!<\/div>).)*data-quadradinho/);
    expect(plain(html)).toContain("São 6 números");
  });

  it("o código: só números e no máximo 6, mesmo colado com espaço ou texto junto", () => {
    expect([codeDigits("123 456"), codeDigits("Código: 123-456."), codeDigits("12a"), codeDigits("1234567"), codeDigits("")]).toEqual(["123456", "123456", "12", "123456", ""]);
  });

  it("errou: mostra quantas restam; acabou: só a loja", () => {
    expect(plain(card({ handoff: { triesLeft: 1, asked: null } }))).toContain("Resta 1 tentativa.");
    const locked = card({ handoff: { triesLeft: 0, asked: null } });
    expect(locked).not.toContain("<input");
    expect(plain(locked)).toContain("Acabaram as tentativas.");
    expect(plain(locked)).toContain("Pedir para a loja confirmar");
  });

  it("a janela tem as duas saídas; sem tentativas, não diz que o cliente está sem o código", () => {
    const ask = (locked: boolean) => plain(renderToStaticMarkup(createElement(AskStore, { locked, onAsk: async () => null, onClose: () => undefined })));
    expect(ask(false)).toContain("Estou com o cliente, e ele não tem o código");
    expect(ask(true)).toContain("Estou com o cliente, e o código não deu certo");
    expect(ask(true)).not.toMatch(/não tem o código|sem o código/);
    for (const locked of [true, false]) expect(ask(locked)).toContain("Deixei com outra pessoa");
  });

  it("já pediu à loja: diz que espera, e o código ainda serve", () => {
    const html = card({ handoff: { triesLeft: 3, asked: "NO_CODE" } });
    expect(plain(html)).toContain("Esperando a loja confirmar");
    expect(html).toContain("<input");
  });

  it("no preparo, ou pedido de antes do código: só o botão", () => {
    expect(card({})).toContain("data-codigo");
    for (const more of [{ status: "ACCEPTED" }, { handoff: null }] as Partial<Delivery>[]) expect(card(more)).not.toContain("data-codigo");
    // na coleta, os únicos campos são as caixas de conferir os itens
    expect(card({ status: "ACCEPTED" }).match(/<input(?![^>]*type="checkbox")/g)).toBeNull();
    expect(card({ handoff: null })).not.toContain("<input");
    expect(plain(card({ handoff: null }))).toContain("Marcar como entregue");
  });

  it("na coleta, avisa que chegou na loja; pedido de antes do aceite não mostra o botão", () => {
    const ask = { accepted: true, cents: null, from: false, store: null, door: null, km: null };
    expect(plain(card({ status: "ACCEPTED", ask }))).toContain("Cheguei na loja");
    const both = plain(card({ status: "ACCEPTED", ask: { ...ask, arrived: true, packed: true } }));
    expect(both).toMatch(/Pronto para buscar.*A loja sabe que você chegou/);
    expect(both).not.toContain("Cheguei na loja");
    expect(plain(card({ status: "ACCEPTED", ask: null }))).not.toContain("Cheguei na loja");
  });

  const store = { name: "Loja Azul", logoUrl: null, brandColor: null, address: "Rua A, 10", neighborhood: "Centro" };

  it("etapas no alto: a de agora marcada para quem vê e para o leitor de tela", () => {
    const now = (html: string) => plain(html.match(/<li[^>]*aria-current="step"[\s\S]*?<\/li>/)![0]);
    for (const [status, step] of [["ACCEPTED", "Coleta"], ["READY", "A caminho"]] as const) {
      const html = card({ status });
      expect(html.match(/aria-current="step"/g)).toHaveLength(1);
      expect(now(html)).toContain(step);
      expect(plain(html)).toMatch(/Coleta.*A caminho.*Entregue/);
    }
    expect(plain(card())).toMatch(/Coleta\|[^A]*feita/);
    expect(plain(card({ status: "ACCEPTED" }))).not.toContain("feita");
  });

  it("na loja, o destaque é buscar; a caminho, é o endereço do cliente", () => {
    const one = (more: object, s: object = store) => renderToStaticMarkup(createElement(DeliveryCard, { d: { id: "p1", number: 12, status: "ACCEPTED", customerName: "Ana Lima", customerPhone: "18900000001", address: "Rua B, 2", neighborhood: "Centro", items: [], handoff: null, track: null, ...more } as unknown as Delivery, storeCity: "Rinópolis - SP", onChanged: async () => undefined, store: s as typeof store }));
    const pick = one({});
    expect(pick).toMatch(/<a [^>]*href="[^"]*destination=Rua%20A%2C%2010%2C%20Centro%2C%20Rin[^"]*"[^>]*>(?:(?!<\/a>).)*Rua A, 10(?:(?!<\/a>).)*Rota até a loja/);
    expect(plain(pick).indexOf("Rua A, 10")).toBeLessThan(plain(pick).indexOf("Rua B, 2"));
    expect(pick).toMatch(/destination=Rua%20B%2C%202/);
    // loja sem endereço cadastrado: só o nome, sem mandar para um lugar qualquer
    const bare = plain(one({}, { ...store, address: "" }));
    expect(bare).toContain("Loja Azul");
    expect(bare).not.toContain("Rota até a loja");
    const way = plain(one({ status: "READY" }));
    expect(way).not.toContain("Rota até a loja");
    expect(way).toContain("Abrir rota no Maps");
  });

  it("pedido novo na página da equipe: aceitar ou não posso; aceito, ou de antes disso, é o cartão de sempre", () => {
    const ask = { accepted: false, cents: 800, from: false, store: null, door: null, km: null };
    const t = plain(card({ status: "ACCEPTED", ask }));
    expect(t).toContain("Aceitar pedido");
    expect(t).toContain("Não posso");
    expect(t).not.toContain("Saí para entregar");
    for (const more of [{ ask: { ...ask, accepted: true } }, { ask: null }]) {
      const t = plain(card({ status: "ACCEPTED", ...more }));
      expect(t).toContain("Saí para entregar");
      expect(t).not.toContain("Aceitar pedido");
    }
  });

  it("falar com o cliente: os botões pequenos dizem o que fazem", () => {
    const html = card();
    expect(html).toMatch(/href="https:\/\/wa\.me[^>]*aria-label="WhatsApp de Ana Lima"/);
    expect(html).toMatch(/href="tel:18900000001"[^>]*aria-label="Ligar para Ana Lima"/);
  });

  it("no app com mais de uma loja: diz de qual loja é, e dá para rolar até a entrega do aviso", () => {
    const d = { id: "p1", number: 12, status: "ACCEPTED", customerName: "Ana", customerPhone: "", address: "Rua B, 2", neighborhood: "Centro", items: [], handoff: null, track: null } as unknown as Delivery;
    const one = (more: object) => renderToStaticMarkup(createElement(DeliveryCard, { d, storeCity: "Rinópolis - SP", onChanged: async () => undefined, ...more }));
    const html = one({ store, highlight: true });
    expect(html).toContain('id="entrega-p1"');
    expect(html).toContain("ring-2 ring-ink");
    expect(plain(html)).toContain("Loja Azul");
    expect(one({})).not.toContain("ring-2 ring-ink");
  });

  it("a caminho com acompanhamento: \"Estou chegando\" vem antes do código", () => {
    const t = plain(card({ track: { arriving: false, sharing: false } }));
    expect(t.indexOf("Estou chegando")).toBeGreaterThan(-1);
    expect(t.indexOf("Estou chegando")).toBeLessThan(t.indexOf("Código do cliente"));
    expect(plain(card())).not.toContain("Estou chegando");
  });
});

describe("cliente", () => {
  type Props = Parameters<typeof OrderTracker>[0];
  const at = "2026-12-17T20:03:00-03:00";
  const screen = (snap: Partial<Props["initial"]>) =>
    plain(
      renderToStaticMarkup(
        createElement(OrderTracker, {
          token: "t", pushKey: null, renderedAt: Date.parse(at),
          initial: { status: "READY", etaMinutes: null, tz: TZ, acceptedAt: at, readyAt: at, completedAt: null, cancelledAt: null, cancelledBy: null, cancelReason: null, updatedAt: at, ...snap },
          order: {
            id: "p1", number: "#0007", createdAt: at, mode: "DELIVERY", items: [], subtotal: 1000, discount: 0, deliveryCharged: 0, total: 1000, couponCode: null, customerName: "Ana", address: "Rua B, 2", reference: "", payment: "PIX", changeFor: null,
            store: { href: null, name: "Loja", logoUrl: null, brandColor: "#123456", whatsapp: null, phone: null, address: "", openingHours: "" },
          },
        } as Props),
      ),
    );

  it("vê o código grande e quando dizer", () => {
    const t = screen({ code: "042719" });
    expect(t).toContain("Código de entrega");
    expect(t).toContain("|042|719|");
    expect(t).toContain("Diga só quando o pedido estiver na sua mão.");
    expect(screen({ code: null })).not.toContain("Código de entrega");
  });

  it("deixado com outra pessoa: o cliente fica sabendo", () => {
    expect(screen({ status: "COMPLETED", completedAt: at, leftWith: "porteiro" })).toContain("Ficou com: porteiro");
  });

  it("o leitor de tela lê número a número, e quem não for perguntado sabe que está tudo certo", () => {
    const t = screen({ code: "042719" });
    expect(t).toContain("|0, 4, 2, 7, 1, 9|");
    expect(t).toContain("Se quem entregar não pedir, está tudo certo.");
  });

  it("o código vale do aceite à entrega, e some no fim mesmo que ainda viesse", () => {
    expect(screen({ status: "ACCEPTED", readyAt: null, code: "042719" })).toContain("|042|719|");
    for (const end of [{ status: "COMPLETED", completedAt: at }, { status: "CANCELLED", cancelledAt: at }]) expect(screen({ ...end, code: "042719" })).not.toMatch(/042|0, 4/);
  });

  it("chegando: o passo muda, com a hora do aviso; entregue, volta ao de sempre", () => {
    const track = { arrivingAt: "2026-12-17T20:21:00-03:00", spot: null };
    const t = screen({ track });
    expect(t).toContain("Quem entrega está chegando|20:21");
    expect(screen({ track: { ...track, arrivingAt: null } })).toContain("Saiu para entrega|20:03");
    expect(screen({ status: "COMPLETED", completedAt: at, track })).not.toContain("chegando");
  });

  const snap = (track: Props["initial"]["track"], updatedAt = at) => ({ updatedAt, track }) as Props["initial"];
  const spot = { lat: -21.5, lng: -50.7, at };
  it("a página refeita vem sem a posição: a que já está na tela continua até a próxima busca", () => {
    const [old, neu] = ["2026-12-17T20:00:00-03:00", "2026-12-17T20:04:00-03:00"];
    const later = { arrivingAt: null, spot: null, later: true };
    expect(newerSnapshot(snap(later, neu), snap({ arrivingAt: null, spot }, old))).toMatchObject({ updatedAt: neu, track: { spot } });
    expect(newerSnapshot(snap(null, neu), snap({ arrivingAt: null, spot }, old)).track).toBeNull();
    const seen = snap({ arrivingAt: null, spot }, neu);
    expect(newerSnapshot(snap(later, old), seen)).toBe(seen);
  });
  it("a consulta troca a tela quando só a posição muda, e não quando nada mudou", () => {
    expect(sameSnapshot(snap({ arrivingAt: null, spot }), snap({ arrivingAt: null, spot: { ...spot } }))).toBe(true);
    expect(sameSnapshot(snap(undefined), snap(null))).toBe(true);
    expect(sameSnapshot(snap({ arrivingAt: null, spot }), snap({ arrivingAt: null, spot: { ...spot, lat: -21.6 } }))).toBe(false);
    expect(sameSnapshot(snap({ arrivingAt: null, spot }), snap({ arrivingAt: at, spot }))).toBe(false);
    expect(sameSnapshot(snap(null), snap(null, "2026-12-17T20:04:00-03:00"))).toBe(false);
  });

  it("pagamento mudou na entrega: a linha e a forma de agora, sem recarregar a página", () => {
    const payChange = { from: "CASH" as const, at };
    const t = screen({ payment: "PIX", changeFor: null, payChange });
    expect(t).toContain("O pagamento mudou de dinheiro para Pix.");
    expect(t).toContain("Se não foi você, fale com a loja.");
    // a página dizia Pix; a consulta trouxe dinheiro, com troco
    const cash = screen({ payment: "CASH", changeFor: 5000, payChange: { ...payChange, from: "PIX" } }).replace(/\u00a0/g, " ");
    expect(cash).toContain("O pagamento mudou de Pix para dinheiro.");
    expect(cash).toContain("Pagamento: |Dinheiro|, direto para a loja · troco para R$ 50,00");
    expect(screen({ payment: "CARD", payChange })).toContain("O pagamento mudou de dinheiro para cartão.");
    // o aviso vem antes do Pix que ele explica
    const pix = screen({ payment: "PIX", payChange, pix: { state: "PAY", payload: "x", amount: 1000, storeName: "Loja" } });
    expect(pix.indexOf("O pagamento mudou")).toBeLessThan(pix.indexOf("Pague com Pix"));
    expect(pix).toContain("Pague com Pix");
  });

  it("não mudou, voltou à forma de antes ou foi cancelado: sem a linha", () => {
    const payChange = { from: "PIX" as const, at };
    for (const snap of [{}, { payment: "PIX", payChange: null }, { payment: "PIX", payChange }, { status: "CANCELLED", cancelledAt: at, payment: "CASH", payChange }]) expect(screen(snap)).not.toContain("O pagamento mudou");
  });
});

describe("loja", () => {
  type Props = Parameters<typeof OrderDialog>[0];
  const h = { waiting: true, asked: null, leftWith: null, via: null, by: null };
  const order = (more: object) =>
    ({
      id: "p1", number: 12, status: "READY", mode: "DELIVERY", customerName: "Ana Lima", customerPhone: "18900000001", address: "Rua B, 2, Centro", reference: null, items: [], createdAt: "2027-01-08T21:00:00.000Z", tz: TZ,
      totalCents: 3000, subtotalCents: 3000, deliveryFeeCents: 0, payment: "CASH", courierId: "a", courier: { name: "João" }, handoff: h, ...more,
    }) as unknown as Props["o"];
  const noop = async () => true;
  const text = (o: Props["o"], more: Partial<Props> = {}) =>
    plain(renderToStaticMarkup(createElement(OrderDialog, { o, now: Date.parse("2027-01-08T21:10:00.000Z"), storeCity: "Rinópolis", onClose: () => undefined, onAdvance: noop, onCancel: noop, onPixPaid: noop, slug: "x", storeName: "X", printHref: "/x", ...more })));

  it("o pedido mostra o que o entregador contou e, depois, quem confirmou", () => {
    expect(text(order({ handoff: { ...h, asked: "LEFT_WITH", leftWith: "a vizinha" } }))).toContain("João deixou o pedido com a vizinha.");
    expect(text(order({ status: "COMPLETED", handoff: { ...h, waiting: false, via: "CODE" } }))).toContain("Entrega confirmada com o código do cliente.");
    expect(text(order({ status: "COMPLETED", handoff: { ...h, waiting: false, via: "STORE", by: "Bia" } }))).toContain("Entrega confirmada pela loja (Bia), sem o código.");
  });

  it("concluir sem o código pergunta antes só quando um entregador está com o pedido e não pediu ajuda", () => {
    expect(asksBeforeDone(order({}))).toBe(true);
    for (const more of [{ courier: null }, { handoff: null }, { status: "ACCEPTED" }, { handoff: { ...h, asked: "NO_CODE" } }, { handoff: { ...h, waiting: false } }]) expect(asksBeforeDone(order(more))).toBe(false);
  });

  const board = (...orders: Props["o"][]) =>
    plain(
      renderToStaticMarkup(
        createElement(OrderBoard, { couriers: [{ id: "b", name: "Rosa" }], initial: orders, quotes: { newQuotes: 0, newestQuote: null, quotesVersion: "" } as never, enrollments: { newQuotes: 0, newestQuote: null, quotesVersion: "" } as never, acceptingOrders: true, tz: TZ, slug: "x", storeName: "X", storeOpen: true, pushKey: null, renderedAt: Date.parse("2027-01-08T21:10:00.000Z") }),
      ),
    );

  it("o cartão mostra o pedido de ajuda com um botão só para confirmar", () => {
    const asked = board(order({ handoff: { ...h, asked: "NO_CODE" } }));
    expect(asked).toContain("João está com o cliente e não conseguiu usar o código.");
    expect(asked).toContain("Confirmar entrega");
    expect(asked).not.toContain("Marcar como entregue");
    // sem pedido de ajuda, nem no pedido antigo sem código: como sempre foi
    for (const o of [order({}), order({ handoff: null }), order({ handoff: undefined })]) {
      expect(board(o)).toContain("Marcar como entregue");
      expect(board(o)).not.toContain("Confirmar entrega");
    }
  });

  it("no pedido aberto, o mesmo toque confirma; já entregue, a ajuda pedida antes some", () => {
    const asked = { ...h, asked: "NO_CODE" };
    expect(text(order({ handoff: asked }))).toContain("Confirmar entrega");
    expect(text(order({ handoff: asked }))).not.toContain("Marcar como entregue");
    expect(text(order({ status: "COMPLETED", handoff: { ...asked, waiting: false, via: "STORE" } }))).not.toContain("não tem o código");
    expect(text(order({ status: "CANCELLED", handoff: asked }))).not.toContain("não tem o código");
  });

  it("o cartão diz que o entregador está chegando, só a caminho e sem pedido de ajuda", () => {
    const track = { arrivingAt: "2027-01-08T21:09:00.000Z", spot: null };
    expect(board(order({ track }))).toContain("João está chegando");
    for (const more of [{ track: null }, { track: { ...track, arrivingAt: null } }, { track, status: "ACCEPTED" }, { track, handoff: { ...h, asked: "NO_CODE" } }]) expect(board(order(more))).not.toContain("está chegando");
  });

  const people = { couriers: [{ id: "b", name: "Rosa" }], onCourier: async () => undefined };

  it("entregador que ainda não aceitou: a loja vê que espera e segue como sempre", () => {
    const o = order({ status: "ACCEPTED", handoff: null, offer: { waiting: true, refusedBy: null } });
    for (const t of [board(o), text(o, people)]) {
      expect(t).toContain("Esperando João aceitar");
      expect(t).toContain("Saiu para entrega");
    }
    // o motoboy só recebe o pedido depois que a loja aceita; sem espera, ou já terminado, nada
    for (const more of [{ status: "NEW" }, { offer: null }, { offer: undefined }, { offer: { waiting: false, refusedBy: null } }, { courier: { name: "João", access: "gone" } }, { status: "CANCELLED" }]) {
      expect(board({ ...o, ...more } as typeof o)).not.toContain("Esperando João aceitar");
      expect(text({ ...o, ...more } as typeof o, people)).not.toContain("Esperando João aceitar");
    }
  });

  it("chegou para buscar e pronto para buscar: no cartão e no pedido aberto; depois que saiu, somem", () => {
    const o = order({ status: "ACCEPTED", handoff: null, offer: { waiting: false, refusedBy: null, arrived: true } });
    const desk = { ...people, onPacked: async () => undefined };
    expect(board(o)).toContain("João chegou para buscar");
    expect(text(o, desk)).toContain("João chegou para buscar");
    expect(text(o, desk)).toContain("Avisar que está pronto");
    const packed = { ...o, offer: { waiting: false, refusedBy: null, packed: true } } as typeof o;
    expect(board(packed)).toContain("Com João. Pronto para buscar");
    expect(text(packed, desk)).toContain("João sabe que está pronto.");
    expect(text({ ...o, status: "READY" } as typeof o, desk)).not.toMatch(/chegou para buscar|Avisar que está pronto/);
    // sem a pergunta ao entregador (pedido antigo) não há a quem avisar
    expect(text({ ...o, offer: null } as typeof o, desk)).not.toContain("Avisar que está pronto");
  });

  it("entregador que não pode: a faixa leva a escolher outra pessoa, e o pedido continua livre", () => {
    const o = order({ status: "ACCEPTED", handoff: null, courierId: null, courier: null, offer: { waiting: false, refusedBy: "João" } });
    for (const t of [board(o), text(o, people)]) {
      expect(t).toContain("João não pode levar este pedido. Escolha outra pessoa.");
      expect(t).toContain("Escolher quem leva");
      expect(t).toContain("Saiu para entrega");
    }
    // já com outra pessoa, ou terminado: a faixa sai
    for (const more of [{ courierId: "b", courier: { name: "Rosa" } }, { status: "COMPLETED" }, { status: "CANCELLED" }]) {
      expect(board({ ...o, ...more } as typeof o)).not.toContain("não pode levar");
      expect(text({ ...o, ...more } as typeof o, people)).not.toContain("não pode levar");
    }
  });

  it("o cliente mudou o pagamento na porta: a loja vê de que forma para qual, quem anotou e a hora", () => {
    const change = { from: "CASH", by: "João", at: "2027-01-08T21:20:00.000Z" };
    const pix = { state: "PAY", payload: null, amount: 3000, storeName: "X" };
    const o = order({ payment: "PIX", payChange: change, pix });
    for (const t of [board(o), text(o)]) expect(t).toContain("Mudou de dinheiro para Pix, por João às 18:20");
    expect(text(o)).toContain("Confirmar Pix recebido");
    // já entregue, o Pix que ninguém confirmou continua à mão
    expect(text(order({ status: "COMPLETED", payment: "PIX", payChange: change, pix }))).toContain("Confirmar Pix recebido");
    expect(board(order({ status: "COMPLETED", payment: "PIX", payChange: change, pix }))).toContain("1 Pix para conferir");
    // loja sem chave Pix no app: não há o que confirmar aqui, só lembrar de conferir
    expect(text(order({ payment: "PIX", payChange: change, pix: null }))).toContain("Confira no app do banco se o Pix caiu.");
    // para cartão, e em outro dia
    expect(text(order({ payment: "CARD", payChange: { ...change, from: "PIX", at: "2027-01-07T21:20:00.000Z" } }))).toContain("Mudou de Pix para cartão, por João em 07/01 às 18:20");
    // linha da equipe apagada: sem o nome
    expect(text(order({ payment: "CARD", payChange: { ...change, by: "o entregador" } }))).toContain("para cartão, pelo entregador às 18:20");
    for (const none of [null, undefined]) expect(board(order({ payChange: none }))).not.toContain("Mudou de");
  });
});
