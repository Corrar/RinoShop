import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { requireDayDesk } from "@/lib/courier/gate";
import { doorView } from "@/lib/courier/queries-store";
import { Back } from "@/components/painel/courier/back";
import { DoorCheck } from "@/components/painel/courier/door-check";

export const metadata: Metadata = { title: "Conferir na porta" };

export default async function PortaPage(props: { params: Promise<{ dayId: string }> }) {
  const { store } = await requireMerchant();
  const { dayId } = await props.params;
  const { day } = await requireDayDesk(dayId);
  if (day.deal.store?.id !== store.id) notFound();
  return (
    <div className="mx-auto grid w-full max-w-[520px] grid-cols-[minmax(0,1fr)] gap-4">
      <Back href="/painel/motoboys" />
      <h1 className="px-1 text-[24px] font-bold leading-tight tracking-[-0.035em] text-ink">Conferir na porta</h1>
      <DoorCheck door={await doorView(dayId, new Date())} back="/painel/motoboys" />
    </div>
  );
}
