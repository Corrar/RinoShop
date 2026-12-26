import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { phone } from "@/lib/format";
import { VEHICLE_MAX_ITEMS } from "@/lib/vehicles";
import { BigHeader } from "@/components/painel/surface";
import { VehicleForm } from "@/components/painel/vehicle-form";
import { newFormItem } from "../data";

export const metadata: Metadata = { title: "Novo veículo" };

export default async function NewVehiclePage() {
  const { store } = await requireMerchant();
  if (!store.sellsVehicles) redirect("/painel/veiculos");
  const [count, last] = await Promise.all([
    db.vehicle.count({ where: { storeId: store.id } }),
    db.vehicle.findFirst({ where: { storeId: store.id }, orderBy: { createdAt: "desc" } }),
  ]);
  if (count >= VEHICLE_MAX_ITEMS) redirect("/painel/veiculos");
  return (
    <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6">
      <BigHeader eyebrow="Veículos" title="Novo veículo" description="Fotos, marca e modelo bastam para publicar; quanto mais detalhes, menos pergunta repetida." />
      <VehicleForm item={newFormItem(last)} storePhone={store.whatsapp ? (phone(store.whatsapp) ?? "") : ""} storeSlug={store.slug} />
    </div>
  );
}
