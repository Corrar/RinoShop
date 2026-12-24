import type { Metadata } from "next";
import { UsersRound } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { date } from "@/lib/format";
import { referralReport } from "@/lib/referral";
import { storeZone } from "@/lib/store-zone";
import { FormSection } from "@/components/painel/fields";
import { ReferralForm } from "@/components/painel/referral-form";
import { BigHeader } from "@/components/painel/surface";

export const metadata: Metadata = { title: "Indique um amigo" };

export default async function PainelIndicacaoPage() {
  const { store } = await requireMerchant();
  const { invited, ordered, rows } = await referralReport(store.id);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader
        eyebrow="Cupons"
        title="Indique um amigo"
        description="Seu cliente chama um amigo e os dois ganham desconto na sua loja. O desconto sai do seu preço, como em qualquer cupom."
      />
      <ReferralForm
        enabled={store.referralEnabled}
        type={store.referralType === "FIXED" ? "FIXED" : "PERCENT"}
        value={store.referralValue}
        minOrder={store.referralMinOrder}
      />
      <FormSection
        icon={<UsersRound />}
        title="Amigos indicados"
        description={invited ? `${invited} ${invited === 1 ? "aceitou" : "aceitaram"} · ${ordered} ${ordered === 1 ? "já pediu" : "já pediram"}` : "Quem aceitar um convite aparece aqui."}
      >
        {rows.length > 0 && (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <span className="min-w-0 leading-tight">
                  <b className="block truncate text-[15px] font-semibold text-ink">{r.friend}</b>
                  <span className="text-[13px] text-fg-2">
                    Indicação de {r.by} · {date(r.at, { day: "2-digit", month: "short", timeZone: storeZone(store.state) })}
                  </span>
                </span>
                <span className={r.ordered ? "shrink-0 text-[13px] font-medium text-mint" : "shrink-0 text-[13px] text-fg-3"}>{r.ordered ? "Pediu" : "Ainda não pediu"}</span>
              </li>
            ))}
          </ul>
        )}
      </FormSection>
    </div>
  );
}
