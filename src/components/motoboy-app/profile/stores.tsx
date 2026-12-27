import { StoreLogo } from "@/components/brand/store-visuals";
import { GroupLabel, softButton, upper } from "@/components/motoboy/ui";
import { untilText } from "@/lib/staff-until";
import { storeZone } from "@/lib/store-zone";
import { cn, whatsappLink } from "@/lib/utils";
import { list } from "./rows";

export type WorkStore = { id: string; name: string; logoUrl: string | null; brandColor: string; city: string; state: string; whatsapp: string | null; phone: string | null; endsAt: string | null };

function until(s: WorkStore, now: Date): string {
  if (!s.endsAt) return s.city;
  const end = new Date(s.endsAt);
  // ainda aparece porque sobrou entrega na mão dele (workingStaff)
  return end <= now ? "O prazo acabou. Termine a entrega que está aberta." : `${s.city}. ${upper(`até ${untilText(end, now, storeZone(s.state))}`)}`;
}

/** Lojas em que entrega agora, até quando, e como falar com cada uma */
export function WorkStores({ stores, now }: { stores: WorkStore[]; now: string }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <GroupLabel>Lojas em que você entrega</GroupLabel>
      {stores.length ? (
        <ul className={list}>
          {stores.map((s) => {
            const talk = whatsappLink(s.whatsapp) ?? (s.phone ? `tel:${s.phone.replace(/[^\d+]/g, "")}` : null);
            return (
              <li key={s.id} className="flex min-h-[64px] items-center gap-3 px-3.5 py-2.5">
                <StoreLogo name={s.name} logoUrl={s.logoUrl} color={s.brandColor} size={40} />
                <span className="min-w-0 flex-1 leading-tight">
                  <b className="block text-[14px] font-semibold text-ink [overflow-wrap:anywhere]">{s.name}</b>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">{until(s, new Date(now))}</span>
                </span>
                {talk && (
                  <a href={talk} aria-label={`Falar com ${s.name}`} className={cn(softButton, "shrink-0 text-[13px]!")} {...(talk.startsWith("https") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                    Falar
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-[20px] bg-card px-3.5 py-3 text-[13.5px] leading-snug text-fg shadow-float">Você não está em nenhuma loja agora.</p>
      )}
    </section>
  );
}
