/**
 * Painel › Veículos (garagem): criar, editar, situação, destaque e apagar, só na própria loja;
 * e o que a página da loja, a busca e o checklist fazem com eles.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

import { deleteVehicle, saveVehicle, setVehicleFeatured, setVehicleStatus, turnOnGarage } from "@/app/painel/veiculos/actions";
import { clearPublicCache } from "@/lib/public-cache";
import { getSearchIndex, search } from "@/lib/search";
import { readinessCounts } from "@/lib/queries/readiness";
import { getStoreVehicles, vehicleContacts } from "@/lib/queries/vehicles";

const img = (n: number) => `/api/uploads/${String(n).padStart(8, "0")}-0000-4000-8000-000000000000.webp`;
let storeId = "";
let otherId = "";

async function load() {
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
}
function form(fields: Record<string, string> = {}) {
  const fd = new FormData();
  const base = { kind: "CAR", brand: "Fiat", model: "Uno", version: "", yearMade: "2012", yearModel: "2013", km: "98.000", price: "25.900", images: JSON.stringify([img(1), img(2)]), payments: '["CASH"]', features: "[]" };
  for (const [k, v] of Object.entries({ ...base, ...fields })) fd.set(k, v);
  return fd;
}
/** salva; o sucesso termina em redirect (lança NEXT_REDIRECT) */
async function save(fields: Record<string, string> = {}) {
  try {
    const r = await saveVehicle(null, form(fields));
    if (!r) throw new Error("a ação devolveu nada");
    return r;
  } catch (e) {
    if ((e as Error).message === "NEXT_REDIRECT") return { ok: true as const };
    throw e;
  }
}
const mine = () => db.vehicle.findMany({ where: { storeId }, orderBy: { createdAt: "asc" } });
const make = (data: Record<string, unknown> = {}) => db.vehicle.create({ data: { storeId, brand: "Fiat", model: "Uno", images: [img(1)], ...data } });

beforeAll(async () => {
  storeId = (await db.store.findUniqueOrThrow({ where: { slug: "cantina-da-nonna" } })).id;
  otherId = (await db.store.findUniqueOrThrow({ where: { slug: "burguer-do-ze" } })).id;
});
beforeEach(async () => {
  await db.vehicle.deleteMany({ where: { storeId: { in: [storeId, otherId] } } });
  await db.store.update({ where: { id: storeId }, data: { sellsVehicles: true } });
  await load();
});
afterAll(async () => {
  await db.vehicle.deleteMany({ where: { storeId: { in: [storeId, otherId] } } });
  await db.storeEvent.deleteMany({ where: { storeId, refId: "veiculo-teste" } });
  await db.store.update({ where: { id: storeId }, data: { sellsVehicles: false } });
  clearPublicCache();
  await db.$disconnect();
});

describe("saveVehicle", () => {
  it("cria com várias fotos, troca e contato", async () => {
    expect((await save({ acceptsTrade: "on", tradeNote: "Aceito moto", contactName: "João", contactPhone: "(18) 99876-5432" })).ok).toBe(true);
    const [v] = await mine();
    expect(v).toMatchObject({ brand: "Fiat", price: 2_590_000, km: 98000, acceptsTrade: true, tradeNote: "Aceito moto", contactPhone: "18998765432", status: "AVAILABLE", images: [img(1), img(2)] });
  });

  it("troca desligada não guarda a observação", async () => {
    await save({ tradeNote: "Aceito moto" });
    expect(await mine()).toMatchObject([{ acceptsTrade: false, tradeNote: "" }]);
  });

  it("garagem desligada e limite de 100 veículos: recusa com aviso", async () => {
    await db.vehicle.createMany({ data: Array.from({ length: 100 }, () => ({ storeId, brand: "A", model: "B", images: [img(1)] })) });
    const full = await save();
    expect(full.ok).toBe(false);
    expect("message" in full && full.message).toMatch(/limite de 100/);
    await db.store.update({ where: { id: storeId }, data: { sellsVehicles: false } });
    await load();
    expect((await save()).ok).toBe(false);
    expect(await db.vehicle.count({ where: { storeId } })).toBe(100);
  });

  it("edita o próprio sem mexer na situação; o de outra loja não muda", async () => {
    const own = await make({ status: "RESERVED", featured: true });
    const foreign = await make({ storeId: otherId });
    expect((await save({ id: own.id, model: "Palio" })).ok).toBe(true);
    expect(await db.vehicle.findUniqueOrThrow({ where: { id: own.id } })).toMatchObject({ model: "Palio", status: "RESERVED", featured: true });
    expect((await save({ id: foreign.id, model: "Invadido" })).ok).toBe(false);
    expect((await db.vehicle.findUniqueOrThrow({ where: { id: foreign.id } })).model).toBe("Uno");
  });
});

describe("situação, destaque e apagar", () => {
  it("vendido grava a data uma vez; voltar a vender limpa", async () => {
    const v = await make({ featured: true });
    await setVehicleStatus(v.id, "SOLD");
    const sold = await db.vehicle.findUniqueOrThrow({ where: { id: v.id } });
    expect(sold.status).toBe("SOLD");
    expect(sold.soldAt).toBeInstanceOf(Date);
    await setVehicleStatus(v.id, "SOLD");
    expect((await db.vehicle.findUniqueOrThrow({ where: { id: v.id } })).soldAt).toEqual(sold.soldAt);
    await setVehicleStatus(v.id, "AVAILABLE");
    expect(await db.vehicle.findUniqueOrThrow({ where: { id: v.id } })).toMatchObject({ status: "AVAILABLE", soldAt: null });
  });

  it("situação inventada é ignorada", async () => {
    const v = await make();
    await setVehicleStatus(v.id, "QUEBRADO" as never);
    expect((await db.vehicle.findUniqueOrThrow({ where: { id: v.id } })).status).toBe("AVAILABLE");
  });

  it("nada mexe no veículo de outra loja", async () => {
    const f = await make({ storeId: otherId });
    await setVehicleStatus(f.id, "SOLD");
    await setVehicleFeatured(f.id, true);
    await deleteVehicle(f.id);
    expect(await db.vehicle.findUnique({ where: { id: f.id } })).toMatchObject({ status: "AVAILABLE", featured: false });
    const own = await make();
    await setVehicleFeatured(own.id, true);
    expect((await db.vehicle.findUniqueOrThrow({ where: { id: own.id } })).featured).toBe(true);
    await deleteVehicle(own.id);
    expect(await db.vehicle.findUnique({ where: { id: own.id } })).toBeNull();
  });

  it("liga a garagem", async () => {
    await db.store.update({ where: { id: storeId }, data: { sellsVehicles: false } });
    await load();
    await turnOnGarage();
    expect((await db.store.findUniqueOrThrow({ where: { id: storeId } })).sellsVehicles).toBe(true);
  });
});

describe("vitrine, contatos, checklist e busca", () => {
  it("a página recebe os à venda e os vendidos recentes", async () => {
    const a = await make();
    const recent = await make({ status: "SOLD", soldAt: new Date() });
    await make({ status: "SOLD", soldAt: new Date(Date.now() - 40 * 86_400_000) });
    expect((await getStoreVehicles(storeId)).map((v) => v.id).sort()).toEqual([a.id, recent.id].sort());
  });

  it("conta os contatos de cada veículo", async () => {
    await db.storeEvent.createMany({ data: [{ storeId, type: "WHATSAPP_CLICK", refId: "veiculo-teste" }, { storeId, type: "PHONE_CLICK", refId: "veiculo-teste" }, { storeId, type: "SHARE", refId: "veiculo-teste" }] });
    expect((await vehicleContacts(storeId, ["veiculo-teste"])).get("veiculo-teste")).toBe(2);
  });

  it("checklist conta só os que estão à venda", async () => {
    await make();
    await make({ status: "RESERVED" });
    await make({ status: "SOLD", soldAt: new Date() });
    expect((await readinessCounts([storeId])).get(storeId)?.vehicles).toBe(2);
  });

  it("palavra solta (troca, usado) não traz carro para quem procura outra coisa", async () => {
    await make({ model: "Zabumbinha", acceptsTrade: true });
    clearPublicCache();
    const cars = async (q: string) => (await search(q)).products.filter((p) => p.vehicle).length;
    expect(await cars("troca de óleo")).toBe(0);
    expect(await cars("celular usado")).toBe(0);
    expect(await cars("carro usado")).toBeGreaterThan(0);
  });

  it("busca: acha pelo modelo e pelo tipo, com foto; vendido e garagem desligada não aparecem", async () => {
    const fresh = async () => {
      clearPublicCache();
      await getSearchIndex();
      await getSearchIndex();
    };
    const v = await make({ kind: "MOTO", brand: "Honda", model: "Zabumba 300", price: null });
    await make({ brand: "Fiat", model: "Zabumbinha", status: "SOLD", soldAt: new Date() });
    await fresh();
    const r = await search("zabumba");
    expect(r.products.filter((p) => p.vehicle)).toMatchObject([{ id: v.id, name: "Honda Zabumba 300", priceType: "ASK", vehicle: true, imageUrl: img(1) }]);
    expect((await search("moto")).products.map((p) => p.id)).toContain(v.id);
    expect((await search("zabumbinha")).products.map((p) => p.name)).not.toContain("Fiat Zabumbinha");
    await db.store.update({ where: { id: storeId }, data: { sellsVehicles: false } });
    await fresh();
    expect((await search("zabumba")).products.filter((p) => p.vehicle)).toEqual([]);
  });
});
