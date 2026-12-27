"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { RotateCcw } from "lucide-react";
import { cancelDayAction, cancelPreviewAction, noteBikeAction, settleAction } from "@/app/(site)/motoboys/actions";
import { MoneyInput } from "@/components/painel/fields";
import { Field, Input } from "@/components/ui/field";
import type { DayView } from "@/lib/courier/deal-view";
import { countProblem, FUEL_LEVELS, reais } from "@/lib/courier/rules";
import type { DealTerms } from "@/lib/courier/types";
import { money, parseMoney } from "@/lib/format";
import { runAction } from "@/lib/safe-action";
import { ActSheet, Choices, MainButton } from "./sheets";
import { toast } from "@/components/ui/toast";
import { accountText, keepMoney, openOrdersText } from "./text";
import { Note, softButton } from "./ui";

type Base = { open: boolean; onClose: () => void; day: DayView; onDone: () => void };

const REASONS = [
  { key: "ILLNESS", label: "Doença" },
  { key: "ACCIDENT", label: "Acidente" },
  { key: "BREAKDOWN", label: "Defeito na moto" },
  { key: "RAIN", label: "Chuva forte" },
  { key: "OTHER", label: "Outro motivo" },
] as const;

/** Desmarcar um dia. Antes de tudo, diz se fica registro */
export function CancelSheet({ open, onClose, day, onDone }: Base) {
  const [kind, setKind] = useState<"FREE" | "LATE" | "END" | null>(null);
  const [reason, setReason] = useState<(typeof REASONS)[number]["key"] | null>(null);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  const [busy, start] = useTransition();
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  useEffect(() => {
    if (!open) return;
    let gone = false;
    void runAction(async () => ({ got: await cancelPreviewAction(day.id) })).then((r) => {
      if (gone) return;
      if (!r) return setFailed(true);
      // alguém já resolveu este dia enquanto a tela estava aberta: fecha e mostra como ele ficou
      if (r.got && "over" in r.got) {
        toast(r.got.over);
        return doneRef.current();
      }
      setKind(r.got?.kind ?? "END");
    });
    return () => {
      gone = true;
    };
  }, [open, day.id, turn]);
  const ends = kind === "END";
  return (
    <ActSheet
      open={open}
      onClose={onClose}
      busy={busy}
      title={ends ? "Parar por hoje?" : "Desmarcar este dia?"}
      foot={
        <MainButton
          busy={busy}
          disabled={!kind || !reason}
          onClick={() =>
            start(async () => {
              const r = await runAction(() => cancelDayAction(day.id, reason!));
              if (r?.ok) onDone();
            })
          }
        >
          {ends ? "Encerrar o dia" : "Desmarcar"}
        </MainButton>
      }
    >
      {kind === null && failed ? (
        <div className="grid justify-items-start gap-2" role="alert">
          <p className="text-[14px] font-medium leading-snug text-ink">Não deu para carregar.</p>
          <button type="button" onClick={() => (setFailed(false), setTurn((n) => n + 1))} className={softButton}>
            <RotateCcw className="size-4" /> Tentar de novo
          </button>
        </div>
      ) : kind === null ? (
        <div className="h-14 animate-pulse rounded-[16px] bg-sunken" role="status" aria-label="Carregando" />
      ) : kind === "FREE" ? (
        <Note tone="good">Não fica nenhum registro, e ninguém paga nada. A loja é avisada agora.</Note>
      ) : kind === "LATE" ? (
        <Note>Está em cima da hora: fica um registro, que só você, a loja e o Vitraa veem. Doença, acidente, defeito e chuva forte não geram cobrança.</Note>
      ) : (
        <Note tone="plain">O dia já começou. Ele acaba agora, e você recebe pelo que fez.</Note>
      )}
      <Choices name="reason" label="O que houve?" value={reason} options={REASONS} onChange={setReason} />
    </ActSheet>
  );
}

const FUEL = FUEL_LEVELS.map((label) => ({ key: label, label }));

/** Moto da loja: quilometragem, gasolina e danos, na saída e na volta. Corrigir abre com o que já estava anotado */
export function BikeSheet({ open, onClose, day, onDone, moment }: Base & { moment: "OUT" | "BACK" }) {
  const old = moment === "OUT" ? day.bike?.out : day.bike?.back;
  const [km, setKm] = useState(old ? String(old.km) : "");
  const [fuel, setFuel] = useState<string | null>(old?.fuel ?? null);
  const [damage, setDamage] = useState(old?.damage ?? "");
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, start] = useTransition();
  return (
    <ActSheet
      open={open}
      onClose={onClose}
      busy={busy}
      title={moment === "OUT" ? "Como você pegou a moto" : "Como você devolveu a moto"}
      foot={
        <MainButton
          busy={busy}
          disabled={!km || !fuel}
          onClick={() =>
            start(async () => {
              const fd = new FormData();
              fd.set("km", km);
              fd.set("fuel", fuel ?? "");
              fd.set("damage", damage);
              const r = await runAction(async () => (await noteBikeAction(day.id, moment, null, fd)) ?? { ok: false });
              if (r?.ok) onDone();
              else setErrors(r?.errors ?? {});
            })
          }
        >
          Anotar
        </MainButton>
      }
    >
      <Field label="Quilometragem no painel" htmlFor="moto-km" error={errors.km}>
        <Input id="moto-km" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="off" placeholder="25430" />
      </Field>
      <Choices name="fuel" label="Gasolina" value={fuel} options={FUEL} onChange={setFuel} />
      <Field label="Riscos ou defeitos" htmlFor="moto-danos" hint="A loja confere. Guarde fotos no seu celular." error={errors.damage}>
        <Input id="moto-danos" value={damage} onChange={(e) => setDamage(e.target.value)} maxLength={300} autoComplete="off" placeholder="Nenhum" />
      </Field>
    </ActSheet>
  );
}

/** Acerto do dia: entregas, fora da cidade e extras, com a soma na hora */
export function SettleSheet({ open, onClose, day, onDone, terms }: Base & { terms: DealTerms }) {
  const s = day.settle;
  // a versão que estava na tela quando a janela abriu: se a loja mudar o acerto enquanto isso, o servidor recusa e ele confere
  const [version] = useState(s?.version ?? 0);
  const [deliveries, setDeliveries] = useState(String(s?.deliveries ?? s?.appCount ?? 0));
  const [far, setFar] = useState(String(s?.far ?? 0));
  const [extra, setExtra] = useState(s?.extraCents ? money(s.extraCents).replace(/[^\d,.]/g, "") : "");
  const [extraNote, setExtraNote] = useState(s?.extraNote ?? "");
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, start] = useTransition();
  const byDelivery = terms.pay !== "DAILY";
  const count = { deliveries: Number(deliveries || Number.NaN), far: Number(far || 0), extraCents: parseMoney(extra) };
  const problem = countProblem(count);
  const sum = problem ? null : accountText(terms, { app: s?.appCount ?? 0, ...count });
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 3);
  return (
    <ActSheet
      open={open}
      onClose={onClose}
      busy={busy}
      title="Acerto do dia"
      foot={
        <>
          <p aria-live="polite" className="text-[13px] leading-snug text-fg-2">
            {sum ? (
              <>
                {sum.count} {sum.sum && `${keepMoney(sum.sum)} = `}
                <b className="text-[15px] font-bold text-ink">{reais(sum.total)}</b>
              </>
            ) : (
              problem
            )}
          </p>
          <MainButton
            busy={busy}
            disabled={!sum}
            onClick={() =>
              start(async () => {
                const fd = new FormData();
                for (const [k, v] of Object.entries({ deliveries, far: far || "0", extra, extraNote })) fd.set(k, v);
                const r = await runAction(async () => (await settleAction(day.id, version, null, fd)) ?? { ok: false });
                if (r?.ok) onDone();
                else setErrors(r?.errors ?? {});
              })
            }
          >
            Mandar para a loja conferir
          </MainButton>
        </>
      }
    >
      <p className="text-[13px] leading-snug text-fg-2">Pelo app {s?.appCount === 1 ? "foi 1 entrega" : `foram ${s?.appCount ?? 0} entregas`}. Some as que você fez por fora.</p>
      {day.openOrders > 0 && <Note>{openOrdersText(day.openOrders)}</Note>}
      <div className="flex gap-3 [&>*]:min-w-0 [&>*]:flex-1">
        <Field label="Total de entregas" htmlFor="conta-total" error={errors.deliveries}>
          <Input id="conta-total" value={deliveries} onChange={(e) => setDeliveries(digits(e.target.value))} inputMode="numeric" autoComplete="off" />
        </Field>
        {byDelivery && terms.farCents !== null && (
          <Field label="Dessas, fora da cidade" htmlFor="conta-fora" error={errors.far}>
            <Input id="conta-fora" value={far} onChange={(e) => setFar(digits(e.target.value))} inputMode="numeric" autoComplete="off" />
          </Field>
        )}
      </div>
      <div className="flex gap-3 [&>*]:min-w-0 [&>*]:flex-1">
        <Field label="Extras combinados" htmlFor="conta-extra" error={errors.extraCents ?? errors.extra}>
          <MoneyInput id="conta-extra" value={extra} onChange={(e) => setExtra(e.target.value)} />
        </Field>
        <Field label="Do que foi" htmlFor="conta-motivo" error={errors.extraNote}>
          <Input id="conta-motivo" value={extraNote} onChange={(e) => setExtraNote(e.target.value)} maxLength={80} autoComplete="off" placeholder="Gelo, pedágio" />
        </Field>
      </div>
      <p className="text-[12.5px] leading-snug text-fg-2">Só vale quando você e a loja confirmam o mesmo acerto.</p>
    </ActSheet>
  );
}
