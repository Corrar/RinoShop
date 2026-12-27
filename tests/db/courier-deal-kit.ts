/** Peças dos testes de vaga, proposta e contrato: relógio fixo, formulário preenchido e pessoas que podem assinar. */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { dayStart, localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { seal } from "@/lib/courier/secret";
import type { Sign } from "@/lib/courier/deal";
import { CPF, CPF_2, courierWorld } from "./courier-fixtures";

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
/** amanhã, às 10h de Rinópolis: os testes não dependem da hora em que rodam */
export const NOW = new Date(dayStart(localDayKey(new Date(Date.now() + DAY))).getTime() + 10 * HOUR);
export const after = (ms: number, from = NOW) => new Date(from.getTime() + ms);
/** o dia daqui a n dias, no relógio de Rinópolis */
export const dayKey = (n = 0) => localDayKey(after(n * DAY));
export const PIX = "chave-pix-da-pessoa@exemplo.invalid";

/** O que a tela da loja manda: R$ 80 + R$ 6 por entrega, das 18h às 23h de depois de amanhã */
export const form = (more: Record<string, unknown> = {}) => ({
  days: [dayKey(2)], from: "18:00", to: "23:00", pay: "BOTH", daily: "80,00", per: "6,00", bike: "COURIER", payWhen: "SAME_DAY", area: "Rinópolis", ...more,
});
export const storeBike = { bike: "STORE", storeModel: "Honda Biz", storePlate: "XYZ9A87", storeDocOk: "YES", storeInsurance: "NO" };
export const key = () => randomUUID();
export const signBy = (userId: string, at = NOW): Sign => ({ userId, read: true, readAt: at, evidence: { ip: "203.0.113.7", userAgent: "Celular de teste" } });
/** o que falta para o motoboy de courier-fixtures com a moto dele, na ordem em que missingOf devolve */
export const MISSING = ["course", "redPlate", "inspection"] as const;

export function dealWorld(tag: string) {
  const w = courierWorld(tag);
  const confirm = (id: string) => db.user.update({ where: { id }, data: { emailConfirmedAt: NOW } });
  return {
    ...w,
    async store(more: Partial<Prisma.StoreUncheckedCreateInput> = {}, entry: Partial<Prisma.CourierStoreUncheckedCreateInput> = {}) {
      const s = await w.store(more, { signerCpfSealed: seal(CPF_2, "cpf"), ...entry });
      await confirm(s.owner.id);
      return s;
    },
    async rider(more: Partial<Prisma.CourierProfileUncheckedCreateInput> = {}) {
      const r = await w.rider({ cpfSealed: seal(CPF, "cpf"), pixSealed: seal(PIX, "pix"), ...more });
      await confirm(r.user.id);
      return r;
    },
  };
}

/** o motivo da recusa; falha se passou */
export const refused = (r: { ok: boolean; message?: string; code?: string }) => {
  if (r.ok) throw new Error("deixou passar");
  return { code: r.code, message: r.message };
};
export const must = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(`recusou: ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
};
