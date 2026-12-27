import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { STAFF_MAX, listStaff } from "@/lib/staff";
import { untilRange, untilText } from "@/lib/staff-until";
import { storeZone } from "@/lib/store-zone";
import { BigHeader } from "@/components/painel/surface";
import { TeamManager } from "@/components/painel/team-manager";

export const metadata: Metadata = { title: "Equipe" };

export default async function PainelEquipePage() {
  const { store } = await requireMerchant();
  const tz = storeZone(store.state);
  const now = new Date();
  // o texto da data sai pronto daqui: no relógio da loja, e igual no servidor e no celular
  const staff = (await listStaff(store.id)).map((s) => ({ ...s, until: s.endsAt && untilText(new Date(s.endsAt), now, tz) }));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader eyebrow="Loja" title="Equipe" description="Cada pessoa entra com a conta dela, sem saber a sua senha. Seus números, cupons e configurações continuam só com você." />
      <TeamManager staff={staff} storeName={store.name} full={staff.filter((s) => !s.hired).length >= STAFF_MAX} range={untilRange(now, tz)} />
    </div>
  );
}
