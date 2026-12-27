/** Painel › Equipe: até quando cada pessoa tem acesso, e os contratados por dia separados da equipe fixa. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/app/painel/equipe/actions", () => ({ inviteStaffAction: vi.fn(), removeStaffAction: vi.fn(), renewInviteAction: vi.fn() }));
const { TeamManager } = await import("@/components/painel/team-manager");

const person = (id: string, name: string, more: object = {}) => ({ id, name, role: "COURIER" as const, status: "ACTIVE" as const, account: null, endsAt: null, hired: false, until: null, ...more });
const render = (staff: ReturnType<typeof person>[], full = false) =>
  renderToStaticMarkup(createElement(TeamManager, { staff, storeName: "Pizzaria X", full, range: { min: "2027-01-08", max: "2027-04-08" } }));
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

it("mostra a data de quem tem e separa os contratados", () => {
  const t = text(
    render([
      person("a", "Zé"),
      person("b", "João", { endsAt: "x", until: "domingo, 10/01" }),
      person("c", "Caio", { endsAt: "x", until: "amanhã", status: "INVITED" }),
      person("d", "Pedro", { endsAt: "x", until: "hoje, 1h", hired: true }),
    ]),
  );
  const [fixed, hired] = t.split("Contratados por dia");
  expect(fixed).toContain("Zé|Entregador · |Com acesso");
  expect(fixed).toContain("João|Entregador · |acesso até domingo, 10/01");
  expect(fixed).toContain("Caio|Entregador · |Convite enviado · acesso até amanhã");
  expect(fixed).not.toContain("Pedro");
  expect(hired).toContain("Pedro|acesso até hoje, 1h");
});

it("sem contratado, a tela é a de sempre", () => {
  const t = text(render([person("a", "Zé")]));
  expect(t).not.toContain("Contratados");
  // a data só é perguntada para entregador
  expect(t).not.toContain("Até quando?");
});
