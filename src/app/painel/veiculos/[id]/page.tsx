import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { phone } from "@/lib/format";
import { openedMark } from "@/lib/opened-mark";
import { vehicleTitle } from "@/lib/vehicles";
import { BigHeader } from "@/components/painel/surface";
import { VehicleForm } from "@/components/painel/vehicle-form";
import { toFormItem } from "../data";

export const metadata: Metadata = { title: "Editar veículo" };

export default async function EditVehiclePage(props: PageProps<"/painel/veiculos/[id]">) {
  const { id } = await props.params;
  const { store } = await requireMerchant();
  const row = await db.vehicle.findFirst({ where: { id, storeId: store.id } });
  if (!row) notFound();
  return (
    <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6">
      <BigHeader eyebrow="Veículos" title="Editar veículo" description={vehicleTitle(row)} />
      <VehicleForm item={toFormItem(row)} opened={openedMark("vehicle", row)} storePhone={store.whatsapp ? (phone(store.whatsapp) ?? "") : ""} storeSlug={store.slug} />
    </div>
  );
}
