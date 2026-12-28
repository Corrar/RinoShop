import "server-only";
import { momentText } from "@/components/motoboy/text";
import type { StoreZone } from "@/lib/store-zone";
import { ownCases } from "./cases";

export type CaseInfo = { id: string | null; due: string | null; said: boolean; appeal: string | null };
/** O caso aberto contra ele (pausa) e o pedido de nova análise, só com o que ele pode saber */
export async function ownCaseInfo(userId: string, now: string, tz: StoreZone): Promise<CaseInfo> {
  const all = await ownCases({ userId, side: "COURIER" });
  const open = all.find((c) => c.canDefend) ?? null;
  const appeal = all.find((c) => c.appeal) ?? null;
  return {
    id: open?.id ?? null, due: open?.defenseDue && open.defenseDue > now ? momentText(open.defenseDue, now, tz) : null, said: Boolean(open?.said),
    appeal: appeal ? (appeal.closed ? `Nova análise respondida${appeal.resolution ? `: ${appeal.resolution}` : "."}` : "Seu pedido de nova análise foi enviado. A resposta sai em até 5 dias úteis.") : null,
  };
}
