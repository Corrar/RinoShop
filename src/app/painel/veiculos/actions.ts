"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "@/lib/public-cache";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { elsewhereText } from "@/lib/opened-mark";
import { lockStore } from "@/lib/product-import-save";
import { checked, formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { vehicleInput } from "@/lib/vehicle-input";
import { VEHICLE_MAX_ITEMS, VEHICLE_STATUS, type VehicleStatus } from "@/lib/vehicles";

function refresh(slug: string) {
  revalidatePath("/painel/veiculos");
  revalidatePath("/painel");
  revalidatePath(`/loja/${slug}`);
}

/** Cria (sem id) ou edita (com id) um veículo da própria loja. Situação e destaque mudam na lista. */
export async function saveVehicle(_: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  if (!store.sellsVehicles) return { ok: false, message: "A garagem está desligada. Ligue em Veículos para cadastrar." };
  const raw = formToObject(fd);
  const parsed = vehicleInput().safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const acceptsTrade = checked(fd, "acceptsTrade");
  const data = { ...parsed.data, acceptsTrade, tradeNote: acceptsTrade ? parsed.data.tradeNote : "" };

  const id = raw.id?.trim();
  if (id) {
    const refused = await db.$transaction(async (tx) => {
      // travada: dois aparelhos salvando juntos, o segundo já vê o que o primeiro gravou
      await lockStore(tx, store.id);
      const now = await tx.vehicle.findFirst({ where: { id, storeId: store.id } });
      if (!now) return "Esse veículo não existe mais. Volte para a lista.";
      const elsewhere = elsewhereText("vehicle", fd.get("opened"), now, data);
      if (!elsewhere) await tx.vehicle.updateMany({ where: { id, storeId: store.id }, data });
      return elsewhere;
    });
    if (refused) return { ok: false, message: refused };
  } else {
    const created = await db.$transaction(async (tx) => {
      // dois envios juntos: um espera o outro e o limite vale de verdade
      await lockStore(tx, store.id);
      if ((await tx.vehicle.count({ where: { storeId: store.id } })) >= VEHICLE_MAX_ITEMS) return false;
      await tx.vehicle.create({ data: { ...data, storeId: store.id } });
      return true;
    });
    if (!created) return { ok: false, message: `Você chegou ao limite de ${VEHICLE_MAX_ITEMS} veículos. Apague os vendidos antigos para abrir espaço.` };
  }

  refresh(store.slug);
  redirect("/painel/veiculos");
}

export async function setVehicleStatus(id: string, status: VehicleStatus): Promise<void> {
  const { store } = await requireMerchant();
  if (!VEHICLE_STATUS.includes(status)) return;
  await db.vehicle.updateMany({
    // já está assim: não mexe (a data da venda conta os dias que ele ainda aparece)
    where: { id, storeId: store.id, status: { not: status } },
    data: { status, soldAt: status === "SOLD" ? new Date() : null },
  });
  refresh(store.slug);
}

export async function setVehicleFeatured(id: string, featured: boolean): Promise<void> {
  const { store } = await requireMerchant();
  await db.vehicle.updateMany({ where: { id, storeId: store.id }, data: { featured: featured === true } });
  refresh(store.slug);
}

export async function deleteVehicle(id: string): Promise<void> {
  const { store } = await requireMerchant();
  await db.vehicle.deleteMany({ where: { id, storeId: store.id } });
  refresh(store.slug);
}

/** Liga a garagem direto da tela Veículos (a chave também fica em Minha loja) */
export async function turnOnGarage(): Promise<void> {
  const { store } = await requireMerchant();
  await db.store.update({ where: { id: store.id }, data: { sellsVehicles: true } });
  revalidatePath("/painel", "layout");
  refresh(store.slug);
}
