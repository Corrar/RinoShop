/** "Como sua loja aparece": salvar com a categoria da loja escondida pelo admin. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let storeId = "";
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/google-wallet-sync", () => ({ inBackground: () => undefined, syncWalletPlace: async () => undefined, syncWalletStore: async () => undefined }));
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ store: await db.store.findUniqueOrThrow({ where: { id: storeId } }) }) }));

const { updateStore } = await import("@/app/painel/loja/actions");

const TAG = `salvar-${randomUUID().slice(0, 8)}`;
const cats: Record<"own" | "hidden" | "open", string> = { own: "", hidden: "", open: "" };
let ownerId = "";

beforeAll(async () => {
  for (const k of ["own", "hidden", "open"] as const)
    cats[k] = (await db.category.create({ data: { slug: `${TAG}-${k}`, name: `${TAG} ${k}`, icon: "Store", active: k === "open" }, select: { id: true } })).id;
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: cats.own, name: "Loja da Ana", status: "ACTIVE" }, select: { id: true } })).id;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.category.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.$disconnect();
});

const form = (over: Record<string, string>) => {
  const f = new FormData();
  const base = {
    name: "Loja da Ana",
    tagline: "",
    description: "",
    brandColor: "#112233",
    whatsapp: "18997123456",
    address: "Rua A, 1",
    neighborhood: "Centro",
    priceLevel: "2",
    tags: "",
    pickupAvailable: "on",
    openingHours: JSON.stringify({ 1: [["08:00", "18:00"]] }),
  };
  for (const [k, v] of Object.entries({ ...base, ...over })) f.set(k, v);
  return f;
};

describe("updateStore", () => {
  it("categoria da loja saiu do app: salva o resto; outra categoria escondida continua recusada", async () => {
    expect(await updateStore(null as never, form({ categoryId: cats.own, address: "Rua B, 2" }))).toMatchObject({ ok: true });
    expect(await db.store.findUniqueOrThrow({ where: { id: storeId } })).toMatchObject({ address: "Rua B, 2", categoryId: cats.own });
    expect(await updateStore(null as never, form({ categoryId: cats.hidden }))).toMatchObject({ ok: false, errors: { categoryId: expect.any(Array) } });
    expect(await updateStore(null as never, form({ categoryId: cats.open }))).toMatchObject({ ok: true });
    // depois de trocar, a escondida não volta
    expect(await updateStore(null as never, form({ categoryId: cats.own }))).toMatchObject({ ok: false });
  });

  it("formas de pagamento: guarda as marcadas, exige uma e não mexe quando a tela não mostrou", async () => {
    const saved = () => db.store.findUniqueOrThrow({ where: { id: storeId }, select: { payments: true } }).then((s) => s.payments);
    const send = (over: Record<string, string>) => updateStore(null as never, form({ categoryId: cats.open, ...over }));
    expect(await saved()).toBe("PIX,CARD,CASH");
    expect(await send({ payments: "CASH,PIX" })).toMatchObject({ ok: true });
    expect(await saved()).toBe("PIX,CASH");
    expect(await send({ payments: "" })).toMatchObject({ ok: false, errors: { payments: expect.any(Array) } });
    expect(await send({})).toMatchObject({ ok: true });
    expect(await saved()).toBe("PIX,CASH");
  });

  it("desmarcou o Pix com uma chave errada digitada: salva o resto e mantém a chave que valia", async () => {
    const key = () => db.store.findUniqueOrThrow({ where: { id: storeId }, select: { pixKey: true } }).then((s) => s.pixKey);
    const send = (over: Record<string, string>) => updateStore(null as never, form({ categoryId: cats.open, ...over }));
    expect(await send({ payments: "PIX", pixKey: "loja@teste.vitraa" })).toMatchObject({ ok: true });
    expect(await send({ payments: "CASH", pixKey: "minha chave" })).toMatchObject({ ok: true });
    expect(await key()).toBe("loja@teste.vitraa");
    // com Pix marcado, a chave errada continua sendo avisada
    expect(await send({ payments: "PIX", pixKey: "minha chave" })).toMatchObject({ ok: false, errors: { pixKey: expect.any(Array) } });
  });

  it("descrição guarda as linhas, e o Enter conta como um caractere", async () => {
    // o navegador envia cada quebra de linha como \r\n
    const text = Array.from({ length: 80 }, () => "polimento").join("\r\n"); // 799 com \n, 878 com \r\n
    expect(await updateStore(null as never, form({ categoryId: cats.open, description: text }))).toMatchObject({ ok: true });
    expect((await db.store.findUniqueOrThrow({ where: { id: storeId } })).description).toBe(text.replace(/\r/g, ""));
  });
});
