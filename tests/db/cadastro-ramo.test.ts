/** Cadastro da empresa: o ramo do serviço nasce certo (fotografia não vira ar-condicionado) e nunca troca o que a loja escolheu. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let user: { id: string; role: string; name: string; email: string } | null = null;
vi.mock("next/navigation", () => ({
  RedirectType: { replace: "replace", push: "push" },
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/rate-limit", async (real) => ({ ...(await real<typeof import("@/lib/rate-limit")>()), clientIp: async () => "qa-foto", rateLimit: async () => ({ ok: true }) }));
vi.mock("@/lib/pilot", () => ({ claimPilotSeat: async () => null }));
vi.mock("@/lib/push", () => ({ notifyAdmins: async () => {} }));
vi.mock("@/lib/store-verification/run", () => ({ verificationEnabled: () => true, verifyStore: async () => null }));
vi.mock("@/lib/auth", () => ({
  createSession: async () => {},
  hashPassword: async () => "x",
  getCurrentUser: async () => user,
  requireMerchant: async () => ({ user, store: await db.store.findFirstOrThrow({ where: { ownerId: user!.id }, include: { category: true } }) }),
}));

import { registerBusiness, saveStoreLook } from "@/app/cadastro/empresa/actions";

const cats: Record<string, string> = {};
const stores: string[] = [];
const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};
const mine = () => db.store.findFirstOrThrow({ where: { ownerId: user!.id }, select: { id: true, serviceKind: true, offersServices: true, tagline: true } });

async function signUp(o: Record<string, string>) {
  const base = { storeName: "qa-foto Loja", otherOn: "", categoryOther: "", document: "", whatsapp: "18999990000", address: "Rua Teste, 1", neighborhood: "Centro", offersServices: "" };
  await expect(registerBusiness(null as never, form({ ...base, ...o }))).rejects.toThrow("redirect:/cadastro/empresa");
  const s = await mine();
  stores.push(s.id);
  return s;
}
async function look(tagline: string) {
  await expect(saveStoreLook(null as never, form({ tagline, brandColor: "#112233", logoUrl: "" }))).rejects.toThrow("redirect:/painel?bem-vindo=1");
  return mine();
}

beforeAll(async () => {
  for (const c of await db.category.findMany({ where: { slug: { in: ["servicos", "beleza", "moda"] } }, select: { id: true, slug: true } })) cats[c.slug] = c.id;
  const u = await db.user.create({ data: { name: "qa-foto", email: `qa-foto-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  user = { id: u.id, role: "MERCHANT", name: u.name, email: u.email };
});
afterEach(async () => {
  await db.store.deleteMany({ where: { id: { in: stores.splice(0) } } });
});
afterAll(async () => {
  if (user) await db.user.delete({ where: { id: user.id } });
  await db.$disconnect();
});

describe("ramo no cadastro", () => {
  it("pesquisou fotografia, ou o nome diz: Fotografia e vídeo", async () => {
    expect(await signUp({ categoryIds: cats.servicos, serviceKind: "photo" })).toMatchObject({ serviceKind: "photo", offersServices: false });
  });
  it("só pelo nome da loja", async () => {
    expect((await signUp({ categoryIds: cats.servicos, storeName: "qa-foto Ana Fotógrafa" })).serviceKind).toBe("photo");
  });
  it("“Outro: Fotografia” com serviço ligado", async () => {
    expect((await signUp({ otherOn: "1", categoryOther: "Fotografia", offersServices: "1" })).serviceKind).toBe("photo");
  });
  it("eletricista segue Instalação; dica inventada ou em categoria que já diz o ramo não vale", async () => {
    expect((await signUp({ categoryIds: cats.servicos, serviceKind: "pirata" })).serviceKind).toBe("install");
  });
  it("“foto e vídeo” no nome basta; gráfica com dica de foto continua gráfica", async () => {
    expect((await signUp({ categoryIds: cats.servicos, storeName: "qa-foto Lima Foto e Vídeo" })).serviceKind).toBe("photo");
  });
  it("dica presa de uma pesquisa antiga não vale para gráfica", async () => {
    expect((await signUp({ categoryIds: cats.servicos, storeName: "qa-foto Gráfica Rápida", serviceKind: "photo" })).serviceKind).toBe("install");
  });
  it("escola e aulas entram em Outros serviços, pelo nome ou pela pesquisa, e não em Instalação", async () => {
    expect((await signUp({ categoryIds: cats.servicos, storeName: "qa-foto Escola Exemplo" })).serviceKind).toBe("other");
    await db.store.deleteMany({ where: { id: { in: stores.splice(0) } } });
    expect((await signUp({ categoryIds: cats.servicos, serviceKind: "other" })).serviceKind).toBe("other");
  });
  it("salão com dica de foto continua Beleza", async () => {
    expect((await signUp({ categoryIds: cats.beleza, serviceKind: "photo" })).serviceKind).toBe("beauty");
  });
  it("loja de produto não ganha ramo de serviço", async () => {
    expect((await signUp({ categoryIds: cats.moda, serviceKind: "photo" })).serviceKind).toBeNull();
  });
});

describe("a frase do passo 3", () => {
  it("diz fotografia: a loja recém-criada passa para o ramo", async () => {
    await signUp({ categoryIds: cats.servicos });
    expect(await look("Ensaios fotográficos e filmagem")).toMatchObject({ serviceKind: "photo", tagline: "Ensaios fotográficos e filmagem" });
  });
  it("frase de outro assunto não muda nada", async () => {
    await signUp({ categoryIds: cats.servicos });
    expect((await look("Fotocópias e impressão na hora")).serviceKind).toBe("install");
  });
  it("a frase não passa por cima do nome da loja", async () => {
    await signUp({ categoryIds: cats.servicos, storeName: "qa-foto Gráfica Central" });
    expect((await look("Fotografia e muito mais")).serviceKind).toBe("install");
  });
  it("quem já mexeu na loja fica com o ramo que está lá, mesmo sendo o da categoria", async () => {
    const s = await signUp({ categoryIds: cats.servicos });
    await db.store.update({ where: { id: s.id }, data: { serviceKind: "install", updatedAt: new Date(Date.now() + 60_000) } });
    expect((await look("Fotografia de obras")).serviceKind).toBe("install");
  });
  it("ramo escolhido diferente nunca é trocado", async () => {
    const s = await signUp({ categoryIds: cats.servicos });
    await db.store.update({ where: { id: s.id }, data: { serviceKind: "project" } });
    expect((await look("Fotografia de festas")).serviceKind).toBe("project");
  });
});
