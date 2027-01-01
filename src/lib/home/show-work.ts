import "server-only";
import { db } from "@/lib/db";
import type { HomeCtx } from "./types";
import { wordsOf } from "./words";

/** "um corte que você fez": o que fotografar na loja que ainda não mostrou nenhum trabalho. null = já mostrou, ou a profissão não mostra */
export async function workToShow({ store, pack, discreet }: Pick<HomeCtx, "store" | "pack" | "discreet">): Promise<string | null> {
  const photo = pack ? wordsOf(pack)?.photo : "um trabalho que você fez";
  if (!photo || discreet) return null;
  return (await db.portfolioItem.findFirst({ where: { storeId: store.id }, select: { id: true } })) ? null : photo;
}
