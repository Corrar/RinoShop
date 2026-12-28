/** Combinado, contrato e vaga dentro do app do motoboy: mesma conferência de dono do site, e nenhum link para fora. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closedDeal, later } from "./courier-day-kit";
import { dealWorld, form, HOUR, must } from "./courier-deal-kit";
import type { TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
class Redirect extends Error {}
class NotFound extends Error {}
const fresh = vi.hoisted(() => [] as string[]);
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => { throw new Redirect(to); },
  notFound: () => { throw new NotFound("404"); },
  useRouter: () => ({ refresh() {}, push() {}, back() {} }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<typeof import("@/lib/public-cache")>()), revalidatePath: (p: string) => void fresh.push(p) }));
vi.mock("@/lib/courier/notify", () => ({ announce: () => undefined }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => me,
  requireUser: async (_roles?: string[], next?: string) => {
    if (!me) throw new Redirect(`/entrar?next=${encodeURIComponent(next ?? "")}`);
    return me;
  },
}));

const Deal = (await import("@/app/motoboy/trabalhos/combinado/[id]/page")).default;
const Contract = (await import("@/app/motoboy/trabalhos/combinado/[id]/contrato/page")).default;
const Job = (await import("@/app/motoboy/trabalhos/vaga/[code]/page")).default;
const SiteDeal = (await import("@/app/(site)/motoboys/combinado/[id]/page")).default;
const { DealScreen } = await import("@/components/motoboy/deal-screen");
const { ContractScreen } = await import("@/components/motoboy/contract-screen");
const { JobScreen } = await import("@/components/motoboy/job-screen");
const { goingAction } = await import("@/app/(site)/motoboys/actions");
const { publishJob } = await import("@/lib/courier/deal");

const w = dealWorld(`moto-rotas-${randomUUID().slice(0, 8)}`);
const deal = (id: string) => ({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });
const job = (code: string) => ({ params: Promise.resolve({ code }), searchParams: Promise.resolve({}) });
const hrefs = (html: string) => [...html.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]);

let shop: Awaited<ReturnType<typeof w.store>>, joao: Awaited<ReturnType<typeof w.rider>>, outro: typeof joao;
let made: Awaited<ReturnType<typeof closedDeal>>;
beforeAll(async () => {
  await w.network();
  [shop, joao, outro] = [await w.store(), await w.rider(), await w.rider()];
  made = await closedDeal(shop, joao, [{ start: later(new Date(), 20 * HOUR) }]);
});
beforeEach(() => void (me = null));
afterAll(() => w.clean());

describe("quem abre", () => {
  it("sem conta, entra e volta para a mesma tela do app", async () => {
    const id = made.deal.id;
    await expect(Deal(deal(id))).rejects.toThrow(`/entrar?next=${encodeURIComponent(`/motoboy/trabalhos/combinado/${id}`)}`);
    await expect(Contract(deal(id))).rejects.toThrow(encodeURIComponent(`/motoboy/trabalhos/combinado/${id}/contrato`));
    await expect(Job(job("abcd1234"))).rejects.toThrow(encodeURIComponent("/motoboy/trabalhos/vaga/abcd1234"));
  });
  it("combinado de outra pessoa não existe, nem o contrato", async () => {
    me = outro.user;
    await expect(DealScreen({ id: made.deal.id, at: "app" })).rejects.toThrow(NotFound);
    await expect(DealScreen({ id: made.deal.id, at: "site" })).rejects.toThrow(NotFound);
    for (const at of ["app", "site"] as const) await expect(ContractScreen({ id: made.deal.id, at })).rejects.toThrow(NotFound);
  });
  it("quem não entrega vai para o começo do app; a loja não abre a tela do motoboy", async () => {
    me = shop.owner;
    await expect(Deal(deal(made.deal.id))).rejects.toThrow("/motoboy/comecar");
    await expect(DealScreen({ id: made.deal.id, at: "site" })).rejects.toThrow(NotFound);
  });
  it("vaga que não existe", async () => {
    me = joao.user;
    await expect(JobScreen({ code: "zzzz9999", at: "app" })).rejects.toThrow(NotFound);
  });
});

describe("links", () => {
  it("combinado: no app tudo fica em /motoboy; no site, como antes", async () => {
    me = joao.user;
    const app = hrefs(renderToStaticMarkup(await DealScreen({ id: made.deal.id, at: "app" })));
    expect(app).toContain(`/motoboy/trabalhos/combinado/${made.deal.id}/contrato`);
    expect(app.filter((h) => !h.startsWith("/motoboy/"))).toEqual([]);
    const site = hrefs(renderToStaticMarkup(await DealScreen({ id: made.deal.id, at: "site" })));
    expect(site).toEqual(["/motoboys/meu?aba=combinados", `/motoboys/combinado/${made.deal.id}/contrato`]);
    expect(await SiteDeal(deal(made.deal.id))).toBeTruthy();
  });
  it("vaga aberta: no app a volta é para Trabalhos; no site, para as vagas", async () => {
    const { code } = must(await publishJob(shop.store.id, form({ days: [new Date(Date.now() + 72 * HOUR).toISOString().slice(0, 10)], slots: "1" }), randomUUID(), new Date()));
    me = joao.user;
    expect(hrefs(renderToStaticMarkup(await JobScreen({ code, at: "app" })))).toEqual(["/motoboy/trabalhos"]);
    expect(hrefs(renderToStaticMarkup(await JobScreen({ code, at: "site" })))).toEqual(["/motoboys/meu"]);
  });
  it("no site, o convite que anda pelo WhatsApp continua servindo a quem não tem conta", async () => {
    const real = await w.store({ isTest: false });
    const { code } = must(await publishJob(real.store.id, form({ days: [new Date(Date.now() + 72 * HOUR).toISOString().slice(0, 10)] }), randomUUID(), new Date()));
    expect(hrefs(renderToStaticMarkup(await JobScreen({ code, at: "site" })))).toContain(`/entrar?next=${encodeURIComponent(`/m/${code}`)}`);
  });
});

it("responder 'você vai?' atualiza também as telas do app", async () => {
  me = joao.user;
  fresh.length = 0;
  must(await goingAction(made.day.id, true));
  expect(fresh).toContain("/motoboy");
});
