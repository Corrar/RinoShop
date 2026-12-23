import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { STAFF_MAX, listStaff } from "@/lib/staff";
import { BigHeader } from "@/components/painel/surface";
import { TeamManager } from "@/components/painel/team-manager";

export const metadata: Metadata = { title: "Equipe" };

export default async function PainelEquipePage() {
  const { store } = await requireMerchant();
  const staff = await listStaff(store.id);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader eyebrow="Loja" title="Equipe" description="Cada pessoa entra com a conta dela, sem saber a sua senha. Seus números, cupons e configurações continuam só com você." />
      <TeamManager staff={staff} storeName={store.name} full={staff.length >= STAFF_MAX} />
    </div>
  );
}
