import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { seatsFrom, type PilotSeats } from "@/lib/pilot-shared";

export { PILOT_SEATS, pilotLabel, seatsFrom, type PilotSeats } from "@/lib/pilot-shared";

/**
 * Vagas do projeto piloto no banco. A vaga é da loja para sempre (Store.pilotNumber);
 * uma loja apagada não devolve o número, então nunca há duas "nº 3".
 */
export async function getPilotSeats(): Promise<PilotSeats> {
  const { _max } = await db.store.aggregate({ _max: { pilotNumber: true } });
  return seatsFrom(_max.pilotNumber);
}

/**
 * Reserva a próxima vaga dentro da transação que cria a loja. O lock serializa
 * cadastros simultâneos (dois não pegam a mesma vaga); a coluna única é a garantia final.
 */
export async function claimPilotSeat(tx: Prisma.TransactionClient): Promise<number | null> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('vitraa:pilot'))`;
  const { _max } = await tx.store.aggregate({ _max: { pilotNumber: true } });
  return seatsFrom(_max.pilotNumber).next;
}

