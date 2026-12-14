/**
 * Vagas do projeto piloto contra o banco: cadastros ao mesmo tempo nunca pegam o
 * mesmo número, e depois da décima vaga a loja entra sem número.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { claimPilotSeat, getPilotSeats, PILOT_SEATS } from "@/lib/pilot";

const created: string[] = [];
let ownerId = "";

afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: created } } });
  if (ownerId) await db.user.delete({ where: { id: ownerId } }).catch(() => {});
});

describe("projeto piloto", () => {
  it("cinco cadastros simultâneos recebem vagas diferentes e seguidas", async () => {
    const category = await db.category.findFirstOrThrow({ select: { id: true } });
    const owner = await db.user.create({
      data: { name: "Piloto Vitest", email: `piloto-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" },
    });
    ownerId = owner.id;
    const before = await getPilotSeats();

    const numbers = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        db.$transaction(async (tx) => {
          const pilotNumber = await claimPilotSeat(tx);
          const store = await tx.store.create({
            data: { slug: `piloto-vitest-${randomUUID().slice(0, 8)}-${i}`, ownerId: owner.id, categoryId: category.id, name: `Piloto ${i}`, pilotNumber },
          });
          created.push(store.id);
          return store.pilotNumber;
        }),
      ),
    );

    const expected = Array.from({ length: 5 }, (_, i) => before.taken + i + 1).filter((n) => n <= PILOT_SEATS);
    const given = numbers.filter((n): n is number => n != null).sort((a, b) => a - b);
    expect(given).toEqual(expected);
    expect(numbers.filter((n) => n == null)).toHaveLength(5 - expected.length);
  });
});
