import { Check } from "lucide-react";
import type { Delivery } from "@/lib/staff";

/** Na coleta: o que a loja avisou e o que ela já sabe, numa faixa só. Nada a dizer, não aparece */
export function PickupStatus({ d }: { d: Delivery }) {
  if (!d.ask || d.status !== "ACCEPTED" || !(d.ask.packed || d.ask.arrived)) return null;
  return (
    <p role="status" className="mt-3 flex items-center gap-2 rounded-[14px] bg-mint-soft px-3 py-2.5 text-[14.5px] font-semibold leading-snug text-mint-deep">
      <Check className="size-[18px] shrink-0" aria-hidden /> {[d.ask.packed && "Pronto para buscar", d.ask.arrived && "A loja sabe que você chegou"].filter(Boolean).join(". ")}
    </p>
  );
}
