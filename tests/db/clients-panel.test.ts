/** Área de pacientes no painel: quem entra, o aceite, salvar pela tela, a consulta do app que vira ficha e baixar tudo. */
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getClient, listClients, saveClient, saveRecord, voidRecord } from "@/lib/clients/server";
import { sealJson } from "@/lib/clients/secret";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";

let me = { id: "" };
class Redirect extends Error {}
class NotFound extends Error {}
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  notFound: () => {
    throw new NotFound("404");
  },
}));
/** o Next desenha a página de novo na resposta da ação */
let inAction = false;
vi.mock("next/headers", () => ({ headers: async () => new Headers(inAction ? { "next-action": "x" } : {}) }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => me,
  requireMerchant: async () => {
    const store = await db.store.findFirst({ where: { ownerId: me.id, deletedAt: null }, orderBy: { createdAt: "asc" }, include: { category: true } });
    if (!store) throw new Redirect("/cadastro/empresa");
    return { user: me, store };
  },
}));

const { keptClients, requireClients } = await import("@/lib/clients/gate");
const { ClientsKept } = await import("@/components/painel/clients-kept");
const { archiveClient, removeClient, saveClientForm, startClients } = await import("@/app/painel/pacientes/actions");
const { GET } = await import("@/app/painel/pacientes/baixar/route");
const { default: NewPage } = await import("@/app/painel/pacientes/novo/page");
const { default: ClientPage } = await import("@/app/painel/pacientes/[id]/page");

const TAG = `pac-painel-${randomUUID().slice(0, 8)}`;
let ownerId = "";
let otherOwner = "";
let storeId = "";
let otherId = "";
let categoryId = "";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
/** para onde a ação mandou, ou a resposta dela */
const run = async <T>(p: Promise<T>): Promise<T | string> =>
  p.catch((e: unknown) => {
    if (e instanceof Redirect || e instanceof NotFound) return e.message;
    throw e;
  });
/** salva pela tela e devolve o id da ficha */
const save = async (o: Record<string, string>) => {
  const r = await run(saveClientForm(null, fd(o)));
  expect(r).toMatchObject({ ok: true, data: { id: expect.any(String) } });
  return (r as unknown as { data: { id: string } }).data.id;
};
const add = async (name: string, store = storeId, data = {}) => {
  const r = await saveClient(store, { name, phone: "18990000000", data: clientDataSchema.parse(data) });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const order = (store: string, over = {}) =>
  db.order.create({ data: { storeId: store, items: [], itemCount: 1, subtotal: 0, total: 0, customerName: "Nina Rocha", customerPhone: "18991112222", ...over }, select: { id: true } });

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  categoryId = (await db.category.create({ data: { slug: TAG, name: TAG, icon: "x" } })).id;
  const user = async (n: string) => (await db.user.create({ data: { name: n, email: `${TAG}-${n}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  ownerId = await user("a");
  otherOwner = await user("b");
  const store = async (slug: string, owner: string) =>
    (await db.store.create({ data: { slug, name: "Consultório de teste", description: "", address: "", ownerId: owner, categoryId, trade: "nutri", clientsTermsAt: new Date() } })).id;
  storeId = await store(TAG, ownerId);
  otherId = await store(`${TAG}-2`, otherOwner);
});
beforeEach(async () => {
  me = { id: ownerId };
  await db.store.update({ where: { id: storeId }, data: { name: "Consultório de teste", trade: "nutri", serviceKind: null, clientsTermsAt: new Date() } });
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [storeId, otherId] } } });
  await db.store.deleteMany({ where: { id: { in: [storeId, otherId] } } });
  await db.category.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { id: { in: [ownerId, otherOwner] } } });
  vi.unstubAllEnvs();
});

describe("porta", () => {
  it("abre só para a profissão com fichas, com o cofre pronto e o aceite dado", async () => {
    expect((await requireClients()).kit.people.many).toBe("Pacientes");

    await db.store.update({ where: { id: storeId }, data: { clientsTermsAt: null } });
    expect(await run(requireClients())).toBe("/painel/pacientes/comecar");
    expect(await run(saveClientForm(null, fd({ name: "Ana" })))).toBe("/painel/pacientes/comecar");
    expect(await run(GET())).toBe("/painel/pacientes/comecar");

    await db.store.update({ where: { id: storeId }, data: { trade: "psico" } });
    expect(await run(requireClients())).toBe("/painel");

    await db.store.update({ where: { id: storeId }, data: { trade: "nutri" } });
    vi.stubEnv("COURIER_SECRET", "curto");
    expect(await run(requireClients())).toBe("/painel");
    vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  });

  it("quem já tem fichas continua entrando depois de mudar de profissão ou marcar Outra", async () => {
    for (const trade of ["psico", "other", null]) {
      await db.store.update({ where: { id: storeId }, data: { trade } });
      expect((await requireClients()).kit.people.many, String(trade)).toBe("Pacientes");
    }
  });

  it("começar guarda a profissão que o nome dizia: trocar o nome depois não muda o painel", async () => {
    const start = () => run(startClients(null, fd({ proName: "Lia Prado", region: "3", number: "12345", terms: "on" })));
    const trade = async () => (await db.store.findUniqueOrThrow({ where: { id: storeId } })).trade;
    await db.store.update({ where: { id: storeId }, data: { name: "Nutri Lia", trade: null, serviceKind: "health", clientsTermsAt: null } });
    await start();
    expect(await trade()).toBe("nutri");
    // a que ela escolheu não muda
    await db.store.update({ where: { id: storeId }, data: { trade: "other" } });
    await start();
    expect(await trade()).toBe("other");
  });

  it("começar pede o aceite uma vez; depois só corrige nome e CRN, sem mudar a data do aceite", async () => {
    await db.store.update({ where: { id: storeId }, data: { clientsTermsAt: null } });
    const no = await run(startClients(null, fd({ proName: "Lia Prado", region: "3", number: "12345" })));
    expect(no).toMatchObject({ ok: false, errors: { terms: expect.any(Array) } });
    expect(await run(startClients(null, fd({ proName: "Lia Prado", region: "3", number: "12345", terms: "on" })))).toBe("/painel/pacientes");
    const first = await db.store.findUniqueOrThrow({ where: { id: storeId } });
    expect(first).toMatchObject({ proName: "Lia Prado", councilId: "CRN-3 12345" });
    expect(first.clientsTermsAt).not.toBeNull();

    await run(startClients(null, fd({ proName: "Lia Prado", region: "4", number: "999" })));
    const later = await db.store.findUniqueOrThrow({ where: { id: storeId } });
    expect(later.councilId).toBe("CRN-4 999");
    expect(later.clientsTermsAt).toEqual(first.clientsTermsAt);
  });
});

describe("salvar pela tela", () => {
  it("cria, muda e diz qual é a ficha; ficha de outra loja não muda", async () => {
    const id = await save({ name: "Ana Lima", sex: "F", goal: "dormir melhor" });
    expect((await getClient(storeId, id))?.data.goal).toBe("dormir melhor");

    expect(await save({ id, name: "Ana Lima Reis" })).toBe(id);
    expect((await getClient(storeId, id))?.name).toBe("Ana Lima Reis");

    const theirs = await add("Outra", otherId);
    expect(await run(saveClientForm(null, fd({ id: theirs, name: "Invasão" })))).toMatchObject({ ok: false });
    expect((await getClient(otherId, theirs))?.name).toBe("Outra");
  });

  it("arquiva e volta; apaga só ficha vazia e sem consulta na agenda", async () => {
    const id = await add("Bia Nunes");
    expect(await archiveClient(id, true)).toMatchObject({ ok: true });
    expect((await getClient(storeId, id))?.archived).toBe(true);
    await archiveClient(id, false);

    const visit = await db.storeVisit.create({ data: { storeId, clientId: id, slot: "2099-01-05|09:00", minutes: 30 } });
    expect(await run(removeClient(id))).toMatchObject({ ok: false });
    await db.storeVisit.update({ where: { id: visit.id }, data: { status: "CANCELLED" } });
    expect(await run(removeClient(id))).toBe("/painel/pacientes");
    expect(await getClient(storeId, id)).toBeNull();

    const full = await add("Com avaliação");
    await saveRecord(storeId, full, { kind: "NUTRI", day: "2026-12-01", data: { weightG: 70_000, heightMm: 1700 } });
    expect(await run(removeClient(full))).toMatchObject({ ok: false });

    const theirs = await add("Outra", otherId);
    expect(await run(removeClient(theirs))).toMatchObject({ ok: false });
    expect(await archiveClient(theirs, true)).toMatchObject({ ok: false });
  });
});

it("Nova ficha: o DDD da loja vai para o formulário, para o contato salvo sem ele", async () => {
  type Tree = { props?: { children?: unknown; ddd?: string; client?: unknown } };
  const form = (n: unknown): Tree["props"] | undefined => (Array.isArray(n) ? n.map(form).find(Boolean) : n && typeof n === "object" ? ((n as Tree).props?.client ? (n as Tree).props : form((n as Tree).props?.children)) : undefined);
  const ddd = async (whatsapp: string) => {
    await db.store.update({ where: { id: storeId }, data: { whatsapp } });
    return form(await run(NewPage({ searchParams: Promise.resolve({}), params: Promise.resolve({}) })))?.ddd;
  };
  expect(await ddd("5518990001111")).toBe("18");
  expect(await ddd("(67) 99000-1111")).toBe("67");
  expect(await ddd("")).toBeUndefined();
});

describe("consulta do app sem ficha", () => {
  const open = (pedido: string) => run(NewPage({ searchParams: Promise.resolve({ pedido, nome: "Nome Pela Tela" }), params: Promise.resolve({}) }));

  it("nome e telefone vêm do pedido da própria loja, nunca do endereço, e salvar liga o pedido", async () => {
    const o = await order(storeId);
    const page = JSON.stringify(await open(o.id));
    expect(page).toContain("Nina Rocha");
    expect(page).toContain("18991112222");
    expect(page).not.toContain("Nome Pela Tela");

    const id = await save({ name: "Nina Rocha", pedido: o.id });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).clientId).toBe(id);
    // já tem ficha: abre a que existe em vez de criar outra
    expect(await open(o.id)).toBe(`/painel/pacientes/${id}`);
    // na resposta do próprio salvar, quem sai é a tela: dois caminhos ao mesmo tempo deixavam a página parada
    inAction = true;
    expect(typeof (await open(o.id))).toBe("object");
    inAction = false;
  });

  it("ela apagou o número que veio do pedido (é o da mãe): a ligação não põe de volta", async () => {
    const o = await order(storeId, { customerName: "Carla Reis" });
    const id = await save({ name: "Davi Reis", phone: "", pedido: o.id });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).clientId).toBe(id);
    expect((await getClient(storeId, id))!.phone).toBe("");
    // o que ela deixou no campo fica
    const b = await order(storeId, { customerPhone: "18995550009" });
    expect((await getClient(storeId, await save({ name: "Nina Rocha", phone: "(18) 99555-0009", pedido: b.id })))!.phone).toBe("18995550009");
  });

  it("pedido de outra loja não mostra nada nem é ligado", async () => {
    const o = await order(otherId);
    expect(JSON.stringify(await open(o.id))).not.toContain("Nina Rocha");
    await run(saveClientForm(null, fd({ name: "Nina", pedido: o.id })));
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).clientId).toBeNull();
  });
});

describe("ficha", () => {
  it("de outra loja: não existe", async () => {
    const theirs = await add("Outra", otherId);
    expect(await run(ClientPage({ params: Promise.resolve({ id: theirs }), searchParams: Promise.resolve({}) }))).toBe("404");
  });
});

describe("baixar tudo", () => {
  it("a dona baixa enquanto houver fichas, em qualquer profissão e sem o aceite; sem o cofre, não", async () => {
    await add("Rita Gomes");
    await db.store.update({ where: { id: storeId }, data: { trade: "psico", clientsTermsAt: null } });
    expect(await ((await GET()) as Response).text()).toContain("Rita Gomes");
    vi.stubEnv("COURIER_SECRET", "curto");
    expect(await run(GET())).toBe("/painel");
    vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  });

  describe("loja removida", () => {
    const DAY = 86_400_000;
    const gone = (days: number) => db.store.update({ where: { id: storeId }, data: { status: "DELETED", deletedAt: new Date(Date.now() - days * DAY) } });
    afterEach(() => db.store.update({ where: { id: storeId }, data: { status: "PENDING", deletedAt: null } }));

    it("a dona ainda baixa por 90 dias, e só isso; o aviso diz até quando", async () => {
      await add("Rosa Maia");
      expect(await keptClients(ownerId)).toBeNull();
      await gone(89);
      expect(await ((await GET()) as Response).text()).toContain("Rosa Maia");
      expect(await run(requireClients())).toBe("/cadastro/empresa");
      const kept = (await keptClients(ownerId))!;
      const notice = renderToStaticMarkup(createElement(ClientsKept, { until: kept.until }));
      const [, m, d] = slotDay(new Date(), 0).split("-");
      expect(notice).toContain(`até ${d}/${m}`);
      expect(notice).toContain('href="/painel/pacientes/baixar"');
      await gone(90);
      expect(await keptClients(ownerId)).toBeNull();
      expect(await run(GET())).toBe("/cadastro/empresa");
    });

    it("outra pessoa não baixa; sem o cofre, nem a dona; com loja nova sem fichas, as da antiga ainda saem", async () => {
      await add("Rosa Maia");
      await gone(1);
      me = { id: otherOwner };
      await add("Paciente alheio", otherId);
      expect(await ((await GET()) as Response).text()).not.toContain("Rosa Maia");
      expect(await keptClients(otherOwner)).toBeNull();
      me = { id: ownerId };
      vi.stubEnv("COURIER_SECRET", "curto");
      expect(await keptClients(ownerId)).toBeNull();
      expect(await run(GET())).toBe("/cadastro/empresa");
      vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
      const fresh = await db.store.create({ data: { slug: `${TAG}-3`, name: "Loja nova", description: "", address: "", ownerId, categoryId } });
      try {
        expect(await ((await GET()) as Response).text()).toContain("Rosa Maia");
      } finally {
        await db.store.delete({ where: { id: fresh.id } });
      }
    });
  });

  it("perto do corte, o IMC sai igual ao da ficha e do relatório", async () => {
    const id = await add("Iara Teles", storeId, { birth: "1990-05-10", sex: "F" });
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-01", data: { weightG: 63_900, heightMm: 1600 } });
    expect(await ((await GET()) as Response).text()).toContain("<b>IMC:</b> 24,96");
  });

  it("a correção que mudou o dia mostra o dia de antes", async () => {
    const id = await add("Davi Melo");
    const rec = await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-11-20", data: { weightG: 90_000, heightMm: 1750 } });
    if (!rec.ok) throw new Error(rec.error);
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-11-03", data: { weightG: 90_000, heightMm: 1750 } }, rec.id);
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-11-03", data: { weightG: 91_000, heightMm: 1750 } }, rec.id);
    const mine = (await ((await GET()) as Response).text()).split("<article>").find((a) => a.includes("Davi Melo"))!;
    expect(mine).toContain("<h3>Avaliação de 03/11/2026</h3>");
    // só a primeira correção mudou o dia
    expect(mine.match(/<b>Dia:<\/b> [^<]+/g)).toEqual(["<b>Dia:</b> 20/11/2026"]);
  });

  it("traz só as fichas da loja, com arquivadas, anuladas e versões antigas, sem deixar o texto virar código", async () => {
    const evil = `</script><script>alert(1)</script><img src=x onerror="x">`;
    const id = await add(`Caio ${evil}`.slice(0, 80), storeId, { goal: evil, about: { ...clientDataSchema.parse({}).about, note: "tem alergia a camarão" } });
    const rec = await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-01", data: { weightG: 81_200, heightMm: 1750, conduct: `beber água ${evil}` } });
    if (!rec.ok) throw new Error(rec.error);
    await saveRecord(storeId, id, { kind: "NUTRI", day: "2026-12-01", data: { weightG: 80_200, heightMm: 1750 } }, rec.id);
    await voidRecord(storeId, id, rec.id, true);
    await saveRecord(storeId, id, { kind: "PLAN", day: "2026-12-02", data: { meals: [{ time: "07:00", name: "Café da manhã", text: "ovos", swap: "queijo" }], notes: "" } });
    const reportId = randomUUID();
    await db.clientReport.create({ data: { id: reportId, storeId, clientId: id, data: sealJson("report", storeId, reportId, { v: 1, recado: "até logo" }) } });
    await archiveClient(id, true);
    await add("Paciente alheio", otherId);
    // ficha que não abre entra pelo nome, com aviso
    const broken = await add("Ficha trancada");
    await db.storeClient.update({ where: { id: broken }, data: { data: "v1.a.b.c" } });

    const res = (await GET()) as Response;
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="pacientes-\d{4}-\d{2}-\d{2}\.html"$/);
    const html = await res.text();
    expect(html).not.toContain("Paciente alheio");
    expect(html).toContain("Ficha trancada");
    expect(html).toContain("não abriu");
    expect(html).toContain("80,2 kg");
    expect(html).toContain("81,2 kg");
    expect(html).toContain("Anulada");
    expect(html).toContain("Café da manhã");
    // nenhuma etiqueta nasce do texto digitado
    expect(html).not.toMatch(/<script>|<img/);
    expect(html.match(/<script /g)?.length).toBe(html.match(/<\/script>/g)?.length);

    const blocks = [...html.matchAll(/<script type="application\/json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    expect(blocks.length).toBe((await listClients(storeId)).length + (await listClients(storeId, { archived: true })).length);
    const mine = blocks.find((b) => b.id === id);
    expect(mine.data.goal).toBe(evil);
    expect(mine.assessments[0].data.history[0].was.weightG).toBe(81_200);
    expect(mine.reports[0].data.recado).toBe("até logo");
  });
});

describe("formulário aberto antes de a ficha mudar", () => {
  it("o que o paciente preencheu no meio-tempo fica; o que ela apagou de propósito sai", async () => {
    const id = await add("Bia Modelo", storeId, { goal: "Dormir" });
    await saveClient(storeId, {
      name: "Bia Modelo",
      phone: "18990000000",
      data: clientDataSchema.parse({ birth: "1990-05-10", sex: "F", goal: "Dormir", guardian: { name: "Rui Modelo", phone: "" }, about: { allergies: "Camarão", medicines: "remedio-dela" } }),
    }, id);
    const blank = "birth,sex,guardianName,guardianPhone,allergies,conditions,medicines,avoids,routine,note";
    await save({ id, name: "Bia Modelo", phone: "18991112222", goal: "", conditions: "escrito-agora", blank });
    const c = (await getClient(storeId, id))!;
    expect(c.phone).toBe("18991112222");
    expect(c.data).toMatchObject({ birth: "1990-05-10", sex: "F", goal: "", guardian: { name: "Rui Modelo", phone: "" }, about: { allergies: "Camarão", medicines: "remedio-dela", conditions: "escrito-agora" } });
    // abriu depois, com tudo à vista: apagar vale
    await save({ id, name: "Bia Modelo", phone: "18991112222", birth: "1990-05-10", blank: "sex" });
    expect((await getClient(storeId, id))!.data).toMatchObject({ sex: "F", guardian: null, about: { allergies: "", medicines: "" } });
  });
});
