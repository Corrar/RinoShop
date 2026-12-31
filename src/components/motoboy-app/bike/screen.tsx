"use client";

import { useState, type ReactNode } from "react";
import { CircleDot, Disc3, Droplet, FileText, Fuel, Link2, Lock, ShieldCheck } from "lucide-react";
import { GlassCard } from "@/components/motoboy/glass-card";
import { GroupLabel, inkButton, PageHead, softButton, Tag } from "@/components/motoboy/ui";
import { CARE_KINDS, CARES, careStatus, kmText, type BikeView, type CareKind } from "@/lib/courier/bike-text";
import { dayText } from "@/lib/courier/rules";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { list, RowBody, rowClass } from "../profile/rows";
import { CareSheet } from "./care-sheet";
import { KmSheet } from "./km-sheet";

const ICON: Record<CareKind, ReactNode> = { OIL: <Droplet />, CHAIN: <Link2 />, BRAKES: <Disc3 />, TIRES: <CircleDot />, LICENSE: <FileText />, INSURANCE: <ShieldCheck /> };

/** Os km, a gasolina por km e os lembretes. Ninguém além da pessoa vê, e nada aqui libera nem impede trabalho */
export function BikeScreen({ view: v }: { view: BikeView }) {
  const [open, setOpen] = useState<CareKind | "km" | null>(null);
  const close = () => setOpen(null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <PageHead back={{ href: "/motoboy/perfil", label: "Perfil" }} title="Minha moto" />

      <GlassCard liquid tone="brand" label="Quilometragem">
        {v.km === null ? (
          <p className="text-[15px] leading-snug text-fg">
            <b className="block text-[17px] font-bold tracking-[-0.02em] text-ink">Quantos km a moto tem?</b> Com esse número, o app lembra você da troca de óleo e das outras.
          </p>
        ) : (
          <div>
            <p className="text-[34px] font-bold leading-tight tracking-[-0.03em] tabular-nums text-ink">
              {v.now.guess && <span className="text-[17px] font-semibold tracking-[-0.01em]">cerca de </span>}
              {kmText(v.now.km ?? v.km)}
            </p>
            <p className="text-[13.5px] leading-snug text-fg-2">
              {v.now.guess ? `Conta do app, pelo seu ritmo. Você anotou ${kmText(v.km)} em ${dayText(v.kmDay ?? v.today)}.` : v.kmDay && `Anotado em ${dayText(v.kmDay)}`}
            </p>
          </div>
        )}
        <button type="button" onClick={() => setOpen("km")} className={cn(v.km === null ? inkButton : softButton, "min-h-12! w-full")}>
          {v.km === null ? "Anotar os km" : "Atualizar os km"}
        </button>
        <p className="flex items-start gap-2.5 border-t border-line pt-3 text-[13.5px] leading-snug text-fg-2">
          <Fuel className="mt-px size-4 shrink-0 text-ink" aria-hidden />
          {v.perKm === null ? (
            <span>Anote os km junto com a gasolina, em Ganhos. Depois de abastecer duas vezes, aparece aqui quanto ela custa por km.</span>
          ) : (
            <span>
              <b className="block text-[15px] font-semibold text-ink">Gasolina: cerca de {money(v.perKm)} por km</b> Pelas suas anotações dos últimos 90 dias.
            </span>
          )}
        </p>
      </GlassCard>

      <GroupLabel>Lembretes</GroupLabel>
      <div className={list}>
        {CARE_KINDS.map((kind) => {
          const s = careStatus(kind, v.care[kind], v.now.km, v.today, v.now);
          return (
            <button key={kind} type="button" onClick={() => setOpen(kind)} className={rowClass}>
              <RowBody icon={ICON[kind]} title={CARES[kind].label} hint={s.text} />
              {s.state === "late" ? <Tag tone="bad">Agora</Tag> : s.state === "soon" ? <Tag tone="wait">Perto</Tag> : s.state === "ok" ? <Tag tone="good">Em dia</Tag> : <span className="text-[13px] font-semibold text-ink">{v.care[kind] ? "Ver" : "Criar"}</span>}
            </button>
          );
        })}
      </div>

      <p className="flex items-start gap-2 px-1 text-[12.5px] leading-snug text-fg-2">
        <Lock className="mt-px size-3.5 shrink-0" aria-hidden /> Só você vê. O app avisa no celular quando estiver perto. São lembretes do que você anotou: o Vitraa não confere a moto.
      </p>

      {open === "km" && <KmSheet km={v.km} onClose={close} />}
      {open && open !== "km" && <CareSheet key={open} kind={open} care={v.care[open]} km={v.now.km} guess={v.now.guess} onClose={close} />}
    </div>
  );
}
