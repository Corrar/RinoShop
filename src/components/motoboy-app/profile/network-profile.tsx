import Link from "next/link";
import { CalendarClock, HandCoins, MapPin, Motorbike, Phone } from "lucide-react";
import { Absences, canUpdate, ChangeNotes, OpenCase, ProfileCard, SeenByStore, Situation } from "@/components/motoboy/profile-parts";
import { Verification } from "@/components/motoboy/verification";
import { checkCard, checkState } from "@/components/motoboy/verification-rules";
import { PixForm } from "@/components/motoboy/profile-panel";
import { WeekRow } from "../jobs/week-row";
import { EmergencyForm } from "./emergency-form";
import { keepMoney, momentText } from "@/components/motoboy/text";
import { card, Facts, softButton, Tag, type Tone } from "@/components/motoboy/ui";
import { maskPhone } from "@/components/painel/phone-mask";
import type { CaseInfo } from "@/lib/courier/own-case";
import { PLACES } from "@/lib/courier/places";
import type { CourierProfilePage } from "@/lib/courier/queries-courier";
import { dayText, reais } from "@/lib/courier/rules";
import { localDayKey } from "@/lib/dates";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";

const TONE: Record<string, Tone> = { APPROVED: "good", PENDING: "wait", FIX: "wait", DRAFT: "plain" };
/** por que os dados não mudam agora; quem está em rascunho ou correção tem o botão na situação */
const LOCKED: Record<string, string> = { PENDING: "Dá para mudar depois da resposta.", PAUSED: "Dá para mudar quando a pausa acabar." };
const EMERGENCY = {
  SAVED: "Guardado. Aparece para você em Emergência e vai nos próximos contratos que você fechar.",
  NONE: "Você não informou. Vai no contrato, para o caso de acidente.",
  NOT_ASKED: "Informe agora ou quando aceitar o primeiro trabalho.",
} as const;

/** Perfil de quem tem cadastro na rede. `on`: a rede recebe cadastro e documento agora */
export function NetworkProfile({ view: v, account, phone, bikeColor, emergency, pausedUntil, caseInfo, on, tz, now }: {
  view: CourierProfilePage; account: string; phone: string | null; bikeColor: string; emergency: keyof typeof EMERGENCY; pausedUntil: string | null; caseInfo: CaseInfo; on: boolean; tz: StoreZone; now: string;
}) {
  const s = v.situation;
  const check = checkCard(v);
  // pausado ou fora da rede, a situação já traz o caso
  const inSituation = ["PAUSED", "REJECTED", "REMOVED"].includes(s.key);
  const title = s.key === "APPROVED" ? "Aprovado" : s.key === "PAUSED" && pausedUntil ? `Pausado até ${momentText(pausedUntil, now, tz)}` : s.title;
  const urgent = v.absences.some((a) => a.canAnswer);
  const absences = v.absences.length > 0 && (
    <div id="faltas" className="scroll-mt-4">
      <Absences view={v} tz={tz} />
    </div>
  );
  const edit = on && canUpdate(v);
  const prices = [v.dailyFrom !== null && `Diária a partir de ${reais(v.dailyFrom)}`, v.deliveryFrom !== null && `Entrega a partir de ${reais(v.deliveryFrom)}`].filter((t) => t !== false);
  return (
    <>
      <Verification card={check} at="app" on={on} now={now} />
      {/* pausado ou fora da rede, "você pode trabalhar assim mesmo" não vale */}
      <ProfileCard tz={tz} view={{ ...v, name: v.name || account, missingText: inSituation ? "" : v.missingText }} tag={<Tag tone={TONE[s.key] ?? "bad"} className="mt-1.5">{title}</Tag>} />

      <div id="relato" className="grid scroll-mt-4 grid-cols-[minmax(0,1fr)] gap-3 empty:hidden">
        {!s.canAccept && !checkState(check) && <Situation on={on} view={v} answers caseInfo={inSituation ? caseInfo : null} at="app" />}
        {!inSituation && caseInfo.id && <OpenCase caseInfo={caseInfo} />}
      </div>
      <ChangeNotes view={v} on={on} at="app" />
      {urgent && absences}

      <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3.5`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-ink">Meus dados</h2>
          {edit && (
            <Link href={PLACES.app.signup} className={cn(softButton, "shrink-0 text-[13px]!")}>
              Mudar
            </Link>
          )}
        </div>
        <Facts
          rows={[
            { icon: <Phone />, label: "WhatsApp", value: phone ? maskPhone(phone) : "Não informado" },
            { icon: <MapPin />, label: "Cidades em que atende", value: new Intl.ListFormat("pt-BR").format([v.city, ...v.alsoServes].filter(Boolean)) || "Não informado" },
            { icon: <Motorbike />, label: "Moto", value: v.hasBike ? [v.bikeModel, bikeColor, v.plate && `placa ${v.plate}`].filter(Boolean).join(", ") || "Não informada" : "Só com a da loja" },
            { icon: <HandCoins />, label: "Valores mínimos", value: prices.length ? prices.map((t) => <span key={t} className="block">{keepMoney(t)}</span>) : "Não informados" },
            { icon: <CalendarClock />, label: "CNH vale até", value: v.cnhExpires ? dayText(v.cnhExpires) : "Não informado" },
          ]}
        />
        {LOCKED[s.key] && <p className="text-[12.5px] leading-snug text-fg-2">{LOCKED[s.key]}</p>}
      </section>

      <WeekRow week={v.week} />

      <section className="overflow-hidden rounded-[20px] vd">
        <SeenByStore view={v} tz={tz} />
        {edit && (
          <div className="px-3.5 pb-3.5">
            <Link href={PLACES.app.signup} className={cn(softButton, "w-full")}>
              Mandar documento ou foto nova
            </Link>
          </div>
        )}
      </section>

      <PixForm set={v.pixSet} changed={v.pixChangedAt && dayText(localDayKey(new Date(v.pixChangedAt), tz))} />

      <EmergencyForm saved={emergency === "SAVED"} text={EMERGENCY[emergency]} />

      {!urgent && absences}
    </>
  );
}
