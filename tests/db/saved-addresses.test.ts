/**
 * Endereços na conta: salvar, repetir, limite de 5, escopo por conta e exclusão da conta.
 * Cria contas e lojas próprias (prefixo TAG) e apaga tudo no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { eraseAccount } from "@/lib/account-deletion";
import {
  MAX_SAVED_ADDRESSES,
  SavedAddressError,
  deleteSavedAddress,
  listSavedAddresses,
  renameSavedAddress,
  saveSavedAddress,
  rememberOrderAddress,
  touchSavedAddress,
} from "@/lib/saved-addresses";

const TAG = `addr-${randomUUID().slice(0, 8)}`;
let categoryId: string;
let n = 0;
const users: string[] = [];

beforeAll(async () => {
  categoryId = (await db.category.findFirstOrThrow({ select: { id: true } })).id;
});

afterAll(async () => {
  const stores = await db.store.findMany({ where: { slug: { startsWith: TAG } }, select: { id: true } });
  await db.store.deleteMany({ where: { id: { in: stores.map((s) => s.id) } } });
  await db.user.deleteMany({ where: { OR: [{ id: { in: users } }, { email: { startsWith: TAG } }] } });
  await db.$disconnect();
});

async function newUser(role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") {
  const u = await db.user.create({ data: { email: `${TAG}-${++n}@teste.vitraa`, name: `${TAG} pessoa`, passwordHash: "x", role } });
  users.push(u.id);
  return u;
}

const newStore = (ownerId: string, extra: { city?: string; state?: string } = {}) =>
  db.store.create({
    data: {
      slug: `${TAG}-${++n}`,
      ownerId,
      categoryId,
      name: `${TAG} loja`,
      document: "12345678909",
      legalName: "Fulana da Silva",
      phone: "1833330000",
      whatsapp: "18999990000",
      email: "fulana@teste.vitraa",
      address: "Rua das Flores, 10",
      calendarToken: `${TAG}-${n}`,
      ...extra,
    },
  });

const addr = (street: string, extra: Record<string, string> = {}) => ({ street, number: "10", city: "rinopolis", ...extra });
const count = (userId: string) => db.savedAddress.count({ where: { userId } });

describe("saveSavedAddress", () => {
  it("primeiro vira Casa, segundo Endereço, e o apelido dado vale", async () => {
    const u = await newUser();
    expect((await saveSavedAddress(u.id, addr("Rua A"))).label).toBe("Casa");
    expect((await saveSavedAddress(u.id, addr("Rua B"))).label).toBe("Endereço");
    expect((await saveSavedAddress(u.id, addr("Rua C", { label: "Trabalho" }))).label).toBe("Trabalho");
  });

  it("lista pelo último uso; usar sobe o endereço", async () => {
    const u = await newUser();
    const a = await saveSavedAddress(u.id, addr("Rua A"));
    await new Promise((r) => setTimeout(r, 5));
    await saveSavedAddress(u.id, addr("Rua B"));
    expect((await listSavedAddresses(u.id)).map((x) => x.street)).toEqual(["Rua B", "Rua A"]);
    await new Promise((r) => setTimeout(r, 5));
    await touchSavedAddress(u.id, a.id);
    expect((await listSavedAddresses(u.id))[0].street).toBe("Rua A");
  });

  it("mesmo endereço com acento, maiúscula ou espaço diferente não duplica", async () => {
    const u = await newUser();
    await saveSavedAddress(u.id, addr("Rua São João"));
    await saveSavedAddress(u.id, addr("rua sao  joao", { neighborhood: "Centro" }));
    const list = await listSavedAddresses(u.id);
    expect(list).toHaveLength(1);
    expect(list[0].neighborhood).toBe("Centro");
  });

  it("repetido: o manual troca o apelido, o do pedido mantém", async () => {
    const u = await newUser();
    await saveSavedAddress(u.id, addr("Rua A"));
    expect((await saveSavedAddress(u.id, addr("Rua A", { label: "Trabalho" }))).label).toBe("Trabalho");
    expect((await saveSavedAddress(u.id, addr("Rua A", { label: "Outro" }), { fromOrder: true })).label).toBe("Trabalho");
  });

  it("sexto manual é recusado com o aviso; continuam 5", async () => {
    const u = await newUser();
    for (let i = 0; i < MAX_SAVED_ADDRESSES; i++) await saveSavedAddress(u.id, addr(`Rua ${i}`));
    await expect(saveSavedAddress(u.id, addr("Rua Nova"))).rejects.toThrow("Você já tem 5 endereços. Apague um para salvar outro.");
    expect(await count(u.id)).toBe(5);
  });

  it("sexto vindo do pedido troca o usado há mais tempo; continuam 5", async () => {
    const u = await newUser();
    for (let i = 0; i < MAX_SAVED_ADDRESSES; i++) {
      await saveSavedAddress(u.id, addr(`Rua ${i}`));
      await new Promise((r) => setTimeout(r, 3));
    }
    await saveSavedAddress(u.id, addr("Rua Nova"), { fromOrder: true });
    const streets = (await listSavedAddresses(u.id)).map((x) => x.street);
    expect(streets).toHaveLength(5);
    expect(streets).toContain("Rua Nova");
    expect(streets).not.toContain("Rua 0");
  });

  it("com id atualiza o mesmo endereço", async () => {
    const u = await newUser();
    const a = await saveSavedAddress(u.id, addr("Rua A"));
    const b = await saveSavedAddress(u.id, addr("Rua A", { number: "12" }), { id: a.id });
    expect(b.id).toBe(a.id);
    expect(b.number).toBe("12");
    expect(await count(u.id)).toBe(1);
  });

  it("cidade fora das atendidas e rua inválida são recusadas", async () => {
    const u = await newUser();
    await expect(saveSavedAddress(u.id, addr("Rua A", { city: "sao-paulo" }))).rejects.toThrow();
    await expect(saveSavedAddress(u.id, addr(", 1"))).rejects.toThrow();
    expect(await count(u.id)).toBe(0);
  });
});

describe("escopo por conta", () => {
  it("id de outra conta: erro em usar, renomear, apagar e salvar, e nada muda", async () => {
    const a = await newUser();
    const b = await newUser();
    const mine = await saveSavedAddress(a.id, addr("Rua A"));
    await expect(touchSavedAddress(b.id, mine.id)).rejects.toBeInstanceOf(SavedAddressError);
    await expect(renameSavedAddress(b.id, mine.id, "Hack")).rejects.toBeInstanceOf(SavedAddressError);
    await expect(deleteSavedAddress(b.id, mine.id)).rejects.toBeInstanceOf(SavedAddressError);
    await expect(saveSavedAddress(b.id, addr("Rua X"), { id: mine.id })).rejects.toBeInstanceOf(SavedAddressError);
    const row = await db.savedAddress.findUniqueOrThrow({ where: { id: mine.id } });
    expect(row).toMatchObject({ userId: a.id, label: "Casa", street: "Rua A" });
    expect(await count(b.id)).toBe(0);
  });

  it("renomear e apagar na própria conta", async () => {
    const u = await newUser();
    const a = await saveSavedAddress(u.id, addr("Rua A"));
    await renameSavedAddress(u.id, a.id, "  Mãe  ");
    expect((await listSavedAddresses(u.id))[0].label).toBe("Mãe");
    await deleteSavedAddress(u.id, a.id);
    expect(await count(u.id)).toBe(0);
  });
});

describe("exclusão da conta", () => {
  it("cliente: os endereços somem", async () => {
    const u = await newUser();
    await saveSavedAddress(u.id, addr("Rua A"));
    await eraseAccount(u.id);
    expect(await count(u.id)).toBe(0);
  });

  it("lojista com loja (conta anonimizada): os endereços somem", async () => {
    const u = await newUser("MERCHANT");
    await newStore(u.id);
    await saveSavedAddress(u.id, addr("Rua A"));
    await eraseAccount(u.id);
    expect(await count(u.id)).toBe(0);
  });
});

describe("rememberOrderAddress", () => {
  const parts = { street: "Rua das Flores", number: "123", neighborhood: "Centro", reference: "" };
  const full = "Rua das Flores, 123 — Centro";

  it("pedido de loja de Rinópolis guarda o endereço na cidade da loja", async () => {
    const u = await newUser();
    const s = await newStore(u.id, { city: "Rinópolis", state: "SP" });
    const saved = await rememberOrderAddress(u.id, s.id, full, parts);
    expect(saved).toMatchObject({ street: "Rua das Flores", city: "rinopolis", label: "Casa" });
    expect(await count(u.id)).toBe(1);
  });

  it("loja fora das cidades atendidas: nada é guardado", async () => {
    const u = await newUser();
    const s = await newStore(u.id, { city: "Bauru", state: "SP" });
    expect(await rememberOrderAddress(u.id, s.id, full, parts)).toBeNull();
    expect(await count(u.id)).toBe(0);
  });

  it("partes que não batem com o endereço do pedido: nada é guardado", async () => {
    const u = await newUser();
    const s = await newStore(u.id);
    expect(await rememberOrderAddress(u.id, s.id, "Avenida Brasil, 9", parts)).toBeNull();
    expect(await count(u.id)).toBe(0);
  });

  it("loja inexistente: nada é guardado e não lança erro", async () => {
    const u = await newUser();
    expect(await rememberOrderAddress(u.id, "nao-existe-123", full, parts)).toBeNull();
    expect(await count(u.id)).toBe(0);
  });
});
