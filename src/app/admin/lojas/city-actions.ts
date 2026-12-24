"use server";

import { z } from "zod";
import { revalidatePath } from "@/lib/public-cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { inBackground, syncWalletPlace } from "@/lib/google-wallet-sync";
import type { ActionState } from "@/components/admin/action-state";
import { fail, formObject, invalid, ok } from "../_lib/action-utils";
import { servedCityId } from "./city-schema";

const citySchema = z.object({ id: z.string().min(1), cityId: servedCityId });

/**
 * Corrige a cidade de uma loja (o lojista não muda sozinho). A vitrine, a busca e o relógio da
 * loja seguem a cidade; o ponto do mapa era da cidade antiga, então é procurado de novo.
 */
export async function setStoreCity(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = citySchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const { id, cityId: city } = p.data;
  const store = await db.store.findFirst({
    where: { id, deletedAt: null, status: { not: "DELETED" } },
    select: { id: true, name: true, city: true, state: true },
  });
  if (!store) return fail("Loja não encontrada.");
  // já está nela: o ponto certo do mapa não se perde
  if (store.city === city.name && store.state === city.uf) return ok(`${store.name} já está em ${city.name}.`);
  await db.store.update({
    where: { id: store.id },
    data: { city: city.name, state: city.uf, latitude: null, longitude: null, geocodedAt: null },
  });
  inBackground(() => syncWalletPlace(store.id));
  revalidatePath("/", "layout");
  revalidatePath("/admin/lojas");
  revalidatePath(`/admin/lojas/${store.id}`);
  return ok(`${store.name} agora é de ${city.name} (${city.uf}). Confira também o endereço e o bairro com o lojista.`);
}
