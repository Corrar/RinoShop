/** Cadastro e Perfil guardam o WhatsApp do jeito que a sacola usa: sem o 55 e sem o zero do DDD. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { id: string; name: string; role: string } | null = null;
class Redirect extends Error {}
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
const IP = "203.0.113.77";
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": IP }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), createSession: async () => undefined, getCurrentUser: async () => me }));

const { signup } = await import("@/app/(auth)/actions");
const { updateAccount } = await import("@/app/(site)/perfil/actions");
const { rateLimitStoreKey } = await import("@/lib/rate-limit");
const { PHONE_CHANGES, phoneChangeKey } = await import("@/lib/account-phone");

const TAG = `fone-${randomUUID().slice(0, 8)}`;
const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};
const phoneOf = async () => (await db.user.findFirstOrThrow({ where: { email: `${TAG}@teste.vitraa` } })).phone;

afterAll(async () => {
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  const keys = [`signup:ip:${IP}`, ...(me ? [phoneChangeKey(me.id)] : [])];
  await db.rateLimit.deleteMany({ where: { key: { in: keys.map(rateLimitStoreKey) } } });
  await db.$disconnect();
});

describe("WhatsApp com o zero antes do DDD", () => {
  it("cadastro guarda DDD + número", async () => {
    const fields = { name: "Ana Souza", email: `${TAG}@teste.vitraa`, password: "Girassol-azul-42" };
    await expect(signup(null, form({ ...fields, phone: "(018) 99876-5432" }))).rejects.toThrow(Redirect);
    expect(await phoneOf()).toBe("18998765432");
  });
  it("Perfil também, e recusa número que a sacola não aceitaria", async () => {
    me = await db.user.findFirstOrThrow({ where: { email: `${TAG}@teste.vitraa` }, select: { id: true, name: true, role: true } });
    expect((await updateAccount(null, form({ name: "Ana Souza", phone: "+55 (018) 99111-2233" })))?.ok).toBe(true);
    expect(await phoneOf()).toBe("18991112233");
    const bad = await updateAccount(null, form({ name: "Ana Souza", phone: "1899111223344" }));
    expect(bad?.errors?.phone).toBeTruthy();
    expect(await phoneOf()).toBe("18991112233");
    // tirar o número continua valendo
    expect((await updateAccount(null, form({ name: "Ana Souza", phone: "" })))?.ok).toBe(true);
    expect(await phoneOf()).toBeNull();
  });
  it("trocas de WhatsApp têm limite por dia; salvar o resto e tirar o número não gastam", async () => {
    const save = async (name: string, phone: string) => {
      me = await db.user.findFirstOrThrow({ where: { email: `${TAG}@teste.vitraa` } });
      return updateAccount(null, form({ name, phone }));
    };
    await db.rateLimit.deleteMany({ where: { key: rateLimitStoreKey(phoneChangeKey(me!.id)) } });
    for (let i = 0; i < PHONE_CHANGES; i++) expect((await save("Ana Souza", `1899111000${i}`))?.ok).toBe(true);
    const last = await phoneOf();
    const no = await save("Ana Souza", "18991119999");
    expect(no).toMatchObject({ ok: false, message: expect.stringMatching(/trocou o WhatsApp muitas vezes/) });
    expect(await phoneOf()).toBe(last);
    expect((await save("Ana Lima", last!))?.ok).toBe(true);
    expect((await save("Ana Lima", ""))?.ok).toBe(true);
  });
});
