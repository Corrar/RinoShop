import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronDown, CircleDashed, HelpCircle, Minus, ShieldCheck } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { riderCard } from "@/lib/courier/queries-store";
import { DOOR_TEXT, PERSON_TEXT, SEAL_TEXT } from "@/lib/courier/rules";
import type { ItemState } from "@/lib/courier/types";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { Back } from "@/components/painel/courier/back";
import { RiderActions } from "@/components/painel/courier/rider-actions";
import { cityText, offerText, weekLine } from "@/components/painel/courier/rider-row";
import { Missing } from "@/components/motoboy/missing";
import { checkedText, cnhText, Empty, pillInk, recordText, RiderPhoto } from "@/components/painel/courier/ui";

export const metadata: Metadata = { title: "Motoboy" };

const LOOK: Record<ItemState, { icon: React.ReactNode; tone: string }> = {
  CHECKED: { icon: <Check strokeWidth={3} />, tone: "bg-mint-soft text-mint-deep" },
  DECLARED: { icon: <CircleDashed />, tone: "bg-sunken text-fg-2" },
  NO: { icon: <Minus />, tone: "bg-sunken text-fg-2" },
  UNKNOWN: { icon: <HelpCircle />, tone: "bg-sunken text-fg-2" },
};

/** Sem atualização automática: cada abertura conta no limite de 30 perfis por hora */
export default async function MotoboyPerfilPage(props: { params: Promise<{ profileId: string }> }) {
  const { store } = await requireMerchant();
  const { profileId } = await props.params;
  const got = await riderCard(store.id, profileId, new Date());
  const page = "mx-auto grid w-full max-w-[640px] grid-cols-[minmax(0,1fr)] gap-4";
  if (!got.ok) {
    if (got.code === "NOT_FOUND") notFound();
    return (
      <div className={page}>
        <Back href="/painel/motoboys?aba=motoboys" />
        <Empty icon={<ShieldCheck />} title={got.message} />
      </div>
    );
  }
  const r = got.rider;
  const tz = storeZone(store.state);
  const items = [...r.items.map((i) => ({ key: i.key as string, label: i.label, state: i.state, text: i.text })), { key: "mei", label: "MEI", state: (r.mei ? "DECLARED" : "NO") as ItemState, text: r.mei ? "ele declarou" : "não tem" }];
  return (
    <div className={page}>
      <Back href="/painel/motoboys?aba=motoboys" />
      <section className="rounded-[28px] bg-card p-5 shadow-float">
        <div className="flex items-center gap-4">
          <RiderPhoto name={r.name} photo={r.photo} size={84} />
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold leading-tight tracking-[-0.035em] text-ink [overflow-wrap:anywhere]">{r.name}</h1>
            <p className="mt-0.5 text-[14px] leading-snug text-fg-2">{cityText(r)}</p>
          </div>
        </div>
        <p className="mt-4 text-[14.5px] leading-snug text-ink">{offerText(r)}</p>
        {r.week.length > 0 && <p className="mt-1 text-[14px] leading-snug text-fg-2">{weekLine(r)}</p>}
        <p className="mt-1 text-[14px] leading-snug text-fg-2">{recordText(r.record)}</p>
        <details className="group mt-3 rounded-[18px] bg-sunken/70 px-3.5">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 py-2.5 text-[13.5px] font-semibold leading-snug text-ink [&::-webkit-details-marker]:hidden">
            <ShieldCheck className="size-[18px] shrink-0 text-mint" aria-hidden />
            <span className="min-w-0 flex-1">
              {checkedText(r.checkedAt, tz)}
              <span className="flex items-center justify-between gap-2 font-normal text-fg-2">
                {cnhText(r.cnhExpires)}
                <span className="inline-flex shrink-0 items-center gap-0.5 text-[12.5px] font-semibold text-ink">Entenda <ChevronDown className="size-4 text-fg-3 transition-transform group-open:rotate-180" aria-hidden /></span>
              </span>
            </span>
          </summary>
          <p className="pb-3 text-[13px] leading-snug text-fg-2">
            {SEAL_TEXT} {PERSON_TEXT} <b className="font-semibold text-ink">{DOOR_TEXT}</b> {r.items.find((i) => i.key === "phone")?.state !== "CHECKED" && "O WhatsApp é o que ele declarou. "}Nada disso garante como a pessoa vai trabalhar.
          </p>
        </details>
      </section>

      <section aria-labelledby="itens" className="rounded-[28px] bg-card p-5 shadow-float">
        <h2 id="itens" className="text-[18px] font-semibold tracking-[-0.01em] text-ink">Documentos e moto</h2>
        <ul className="mt-2 divide-y divide-line">
          {items.map((i) => (
            <li key={i.key} className="flex min-h-11 items-center gap-3 py-2">
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full [&_svg]:size-3.5", LOOK[i.state].tone)} aria-hidden>{LOOK[i.state].icon}</span>
              <span className="min-w-0 flex-1 text-[14.5px] text-ink first-letter:uppercase">{i.label}</span>
              <span className={cn("shrink-0 text-[13px]", i.state === "CHECKED" ? "font-semibold text-mint-deep" : "text-fg-2")}>{i.text}</span>
            </li>
          ))}
        </ul>
      </section>

      {r.missingText && (
        <p className="px-1 text-[14px] leading-snug text-fg-2">
          <Missing text={r.missingText} /> Você pode chamar assim mesmo, mas a loja pode responder por isso.
        </p>
      )}
      {r.invite ? (
        <p className="rounded-[18px] bg-sunken px-4 py-3 text-center text-[14px] text-fg-2">{r.invite}</p>
      ) : (
        <Link href={`/painel/motoboys/nova?para=${r.id}`} className={cn(pillInk, "h-13! w-full text-[16px]!")}>Convidar {r.name}</Link>
      )}
      <RiderActions name={r.name} profileId={r.id} muted={r.muted} />
    </div>
  );
}
