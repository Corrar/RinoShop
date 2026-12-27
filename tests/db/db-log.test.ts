/** O que o app imprime quando o banco recusa uma gravação: útil para achar o erro, sem os dados da linha. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const tag = `erro-banco-${randomUUID().slice(0, 8)}`;
afterAll(() => db.$disconnect());

/** roda, espera a recusa e devolve o que saiu no console e no erro (que o Next também imprime e o registro de erros guarda) */
async function refused(run: () => Promise<unknown>) {
  const said: string[] = [];
  const spies = (["error", "warn", "log", "info"] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a) => void said.push(a.join(" "))));
  try {
    const e = await run().then(() => { throw new Error("não recusou"); }, (x: Error) => x);
    return { log: said.join("\n"), thrown: `${e.message}\n${e.stack}`, error: e as Error & { code?: string } };
  } finally {
    spies.forEach((s) => s.mockRestore());
  }
}
const DATA = /João Pereira|Pizzaria X|18900001111|exemplo\.invalid/;

describe("gravação recusada pelo banco", () => {
  it("rede de motoboys: nem nome, nem WhatsApp; ficam a operação, o código e a regra", async () => {
    const deal = { idemKey: tag, storeName: "Pizzaria X", courierName: "João Pereira", waitingFor: "STORE" as const, terms: {}, termsHash: "h", expiresAt: new Date(), modelVersion: "m" };
    const r = await refused(() => db.courierDeal.create({ data: { ...deal, status: "ACCEPTED" } }));
    expect(r.log).toBe("prisma:error courierDeal.create: 23514 CourierDeal_signed");
    expect(r.thrown).not.toMatch(DATA);
    expect(r.thrown).toMatch(/23514 CourierDeal_signed[\s\S]*\n {4}at /);
  });

  it("dentro de uma transação e com campo inválido também", async () => {
    const profile = { userId: 5 as unknown as string, citySlug: "rinopolis", legalName: "João Pereira", phone: "18900001111" };
    for (const [run, text] of [
      [() => db.$transaction((tx) => tx.courierProfile.create({ data: profile })), "campo userId"],
      [() => db.$transaction((tx) => tx.courierProfile.create({ data: { ...profile, userId: "nao-existe" } })), "CourierProfile_userId_fkey"],
      [() => db.$executeRaw`INSERT INTO "CourierProfile" ("id", "legalName", "phone", "updatedAt") VALUES (${tag}, 'João Pereira', '18900001111', now())`, "23502"],
    ] as const) {
      const r = await refused(run);
      expect(r.log).toContain(text);
      expect(r.log).not.toMatch(DATA);
      if (text !== "23502") expect(r.thrown).not.toMatch(DATA);
    }
  });

  it("outras tabelas: a mensagem do Prisma continua, e o código do erro também", async () => {
    const u = await db.user.create({ data: { email: `${tag}@exemplo.invalid`, name: "João Pereira", passwordHash: "x" } });
    const again = await refused(() => db.user.create({ data: { email: u.email, name: "João Pereira", passwordHash: "x" } }));
    await db.user.delete({ where: { id: u.id } });
    expect(again.log).toMatch(/^prisma:error[\s\S]*user\.create[\s\S]*Unique constraint failed on the fields: \(`email`\)/);
    expect([again.error.code, again.error.name]).toEqual(["P2002", "PrismaClientKnownRequestError"]);
    const row = await refused(() => db.$executeRaw`INSERT INTO "User" ("id", "name", "phone") VALUES (${tag}, 'João Pereira', '18900001111')`);
    expect(row.log).toContain("Failing row contains (…)");
    expect(row.log).not.toMatch(DATA);
  });
});
