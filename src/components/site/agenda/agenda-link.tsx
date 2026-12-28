"use client";

import { CalendarDays } from "lucide-react";
import { RowLink } from "@/app/(site)/perfil/parts";
import { useNow } from "@/components/agenda/use-store-now";
import { nextHint, type MyAgendaItem } from "@/lib/my-agenda";
import { useAgenda } from "./use-agenda";

/** A entrada da agenda em Meus pedidos, com o próximo horário. Quem nunca marcou nada não a vê */
export function AgendaLink({ own, nowIso }: { own: MyAgendaItem[]; nowIso: string }) {
  const now = useNow(nowIso);
  const { items } = useAgenda(own);
  if (!items.length) return null;
  return (
    <div className="rise overflow-hidden rounded-[20px] bg-card shadow-float sm:rounded-[26px]">
      <RowLink href="/agenda" icon={<CalendarDays />} title="Minha agenda" hint={nextHint(items, now)} />
    </div>
  );
}
