/** Pedido aberto no painel: quem leva, também quando o entregador escolhido perdeu o acesso à equipe. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
// o desenho no servidor não aceita portal: aqui o conteúdo sai no lugar
vi.mock("react-dom", async (load) => ({ ...(await load<typeof import("react-dom")>()), createPortal: (node: unknown) => node }));
const { OrderDialog } = await import("@/components/painel/order-dialog");
type Props = Parameters<typeof OrderDialog>[0];

beforeAll(() => void vi.stubGlobal("document", { body: {} }));
afterAll(() => vi.unstubAllGlobals());

const order = (more: object) =>
  ({
    id: "p1", number: 12, status: "READY", mode: "DELIVERY", customerName: "Ana Lima", customerPhone: "18900000001", address: "Rua B, 2, Centro", reference: null, items: [],
    createdAt: "2027-01-08T21:00:00.000Z", tz: "America/Sao_Paulo", totalCents: 3000, subtotalCents: 3000, deliveryFeeCents: 0, payment: "CASH", courierId: null, courier: null, ...more,
  }) as unknown as Props["o"];
const noop = async () => true;
const text = (o: Props["o"], couriers: Props["couriers"]) =>
  renderToStaticMarkup(
    createElement(OrderDialog, { o, couriers, now: Date.parse("2027-01-08T21:10:00.000Z"), storeCity: "Rinópolis", onClose: () => undefined, onAdvance: noop, onCancel: noop, onPixPaid: noop, onCourier: async () => undefined, slug: "pizzaria-x", storeName: "Pizzaria X", printHref: "/x" }),
  ).replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const joao = (access?: string) => ({ courierId: "a", courier: { name: "João", access } });

it("entregador sem acesso, com a equipe vazia ou não: a loja vê e troca", () => {
  for (const team of [[], [{ id: "b", name: "Zé" }]]) {
    const t = text(order(joao("gone")), team);
    expect(t).toContain("Quem leva");
    expect(t).toContain("João não tem mais acesso às entregas. Escolha outra pessoa.");
    expect(t).toContain("Ninguém ainda");
  }
});

it("entregador na equipe, ou loja sem entregador: nada muda", () => {
  // a lista desta tela pode estar atrasada (entrou agora, em outro aparelho): vale o que veio com o pedido
  for (const team of [[{ id: "a", name: "João" }], []]) {
    const t = text(order(joao()), team);
    expect(t).toContain("Quem leva");
    expect(t).not.toContain("não tem mais acesso");
  }
  expect(text(order({}), [])).not.toContain("Quem leva");
});

it("prazo acabou no meio da entrega: a loja não é mandada trocar", () => {
  const t = text(order(joao("ending")), []);
  expect(t).toContain("O prazo de João acabou, mas ainda dá para terminar esta entrega.");
  expect(t).not.toContain("Escolha outra pessoa");
});
