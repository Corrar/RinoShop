/** Novo e editar paciente não guardam rascunho: a saída pergunta antes, no link e no Voltar do celular. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const exit = vi.hoisted(() => ({ calls: [] as unknown[][], state: null as object | null }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useRouter: () => ({}) }));
vi.mock("@/app/painel/pacientes/actions", () => ({ saveClientForm: async () => null }));
vi.mock("@/components/painel/nutrition/use-entry-exit", () => ({ useEntryExit: (...a: unknown[]) => void exit.calls.push(a) }));
vi.mock("@/components/painel/fields", async (orig) => ({
  ...(await orig<typeof import("@/components/painel/fields")>()),
  useActionForm: () => ({ state: exit.state, pending: false, onSubmit: () => {}, err: () => undefined }),
}));

import { ClientForm } from "@/components/painel/clients/client-form";
import { clientDataSchema } from "@/lib/clients/types";

const show = (id?: string) => {
  exit.calls = [];
  renderToStaticMarkup(createElement(ClientForm, { client: { id, name: "Ana Lima", phone: "", data: clientDataSchema.parse({}) }, today: "2026-12-30" }));
  return exit.calls.at(-1);
};
beforeEach(() => void (exit.state = null));

it("sai para a lista na ficha nova e para a ficha ao editar", () => {
  expect(show()).toEqual(["/painel/pacientes", { dirty: false, busy: false, saved: false }]);
  expect(show("c1")).toEqual(["/painel/pacientes/c1", { dirty: false, busy: false, saved: false }]);
});
it("editou e salvou: volta para a ficha de onde veio", () => {
  exit.state = { ok: true, data: { id: "c1" } };
  expect(show("c1")).toEqual(["/painel/pacientes/c1", { dirty: false, busy: false, saved: true }]);
});
