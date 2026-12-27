"use client";

import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bike, CalendarDays, ChevronDown, HandCoins, Loader2, Megaphone, RotateCcw, Zap } from "lucide-react";
import { previewInviteAction, publishAction, sendInviteAction } from "@/app/painel/motoboys/actions";
import type { FormValues, InvitePreview } from "@/lib/courier/queries-store";
import { JOB_AHEAD_DAYS, JOB_DAYS_MAX, NOTE_MAX, noteProblem, priceExample } from "@/lib/courier/rules";
import type { JobTerms } from "@/lib/courier/types";
import { localDayKey } from "@/lib/dates";
import { focusFirstError } from "@/lib/form-focus";
import { parseMoney } from "@/lib/format";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/components/painel/action-state";
import { FormSection, MoneyInput, PillRadio } from "@/components/painel/fields";
import { DraftNotice } from "@/components/ui/draft-notice";
import { Field, Input, Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { useFormDraft } from "@/components/ui/use-draft";
import { useStepBack } from "@/components/ui/use-step-back";
import { useAct } from "./act";
import { Closing } from "./closing";
import { nb, Notice, pillInk } from "./ui";

/**
 * A vaga numa tela só: quando, quanto e a moto. O resto fica em "Mais detalhes", fechado. Com `rider`, é convite
 * direto: o botão leva para o contrato, na mesma tela. Nenhum valor é sugerido: na primeira vez os campos vêm vazios.
 */

const EMPTY: FormValues = { kind: "OPEN", from: "", to: "", pay: "BOTH", daily: "", per: "", bike: "COURIER", fuel: "COURIER", fuelHelp: "", payWhen: "SAME_DAY", far: "", min: "", late: "", slots: "1", area: "", cashMax: "", note: "", needsBag: "", cardMachine: "", cash: "", snack: "", storeModel: "", storePlate: "", storeDocOk: "", storeRedPlate: "UNKNOWN", storeInspection: "UNKNOWN", storeInsurance: "UNKNOWN" };
/** campos que moram em "Mais detalhes": com erro num deles, a parte abre sozinha */
const DETAILS = ["min", "far", "late", "slots", "needsBag", "cardMachine", "cash", "cashMax", "snack", "area", "note"];
const PAY = [{ value: "BOTH", label: "Diária + por entrega" }, { value: "DELIVERY", label: "Por entrega" }, { value: "DAILY", label: "Diária" }];
const YES_NO = [{ value: "YES", label: "Sim" }, { value: "NO", label: "Não" }, { value: "UNKNOWN", label: "Não sei" }];
const HAS = [{ value: "DECLARED", label: "Sim" }, { value: "NO", label: "Não" }, { value: "UNKNOWN", label: "Não sei" }];
const HOUR = 3_600_000;

const cents = (typed: string) => (typed.trim() ? parseMoney(typed) || null : null);

export type JobFormProps = {
  now: string; tz: StoreZone; city: string; last: FormValues | null; storeBike: FormValues | null;
  /** convite direto: quem a loja escolheu */
  rider: { id: string; name: string; hasBike: boolean } | null;
  /** veio de um dia que ficou sem motoboy */
  start: { urgent: boolean; day: string | null; from: string | null; to: string | null };
};

export function JobForm({ now, tz, city, last, storeBike, rider, start }: JobFormProps) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [idemKey] = useState(() => crypto.randomUUID());
  const today = localDayKey(new Date(now), tz);
  // convite: a moto já tem dono escolhido, e quem não tem moto só vai com a da loja
  const own = useMemo(() => {
    const fit = (v: FormValues): FormValues => (!rider ? v : { ...v, bike: !rider.hasBike ? "STORE" : v.bike === "ANY" ? "COURIER" : v.bike });
    const times: FormValues = { ...(start.from && { from: start.from }), ...(start.to && { to: start.to }), ...(start.urgent && { kind: "URGENT" }) };
    return { first: fit({ ...EMPTY, area: city, ...storeBike, ...(start.urgent && last), ...times }), last: last && fit({ ...EMPTY, area: city, ...storeBike, ...last, ...times }) };
  }, [city, last, rider, start.from, start.to, start.urgent, storeBike]);
  const firstDays = [start.day ?? today];
  const [f, setF] = useState<FormValues>(own.first);
  const [days, setDays] = useState<string[]>(firstDays);
  const [state, setState] = useState<ActionResult | null>(null);
  const [preview, setPreview] = useState<{ data: InvitePreview; fd: FormData } | null>(null);
  const { run, pending } = useAct();
  const draft = useFormDraft(rider ? `motoboy:convite:${rider.id}` : "motoboy:vaga", { f, days }, { f: own.first, days: firstDays }, { f: setF, days: setDays }, state);
  useStepBack({ step: preview ? 1 : 0, busy: pending, onBack: () => setPreview(null) });

  const set = (name: string) => (v: string) => setF((x) => ({ ...x, [name]: v }));
  const input = (name: string) => ({ id: name, name, value: f[name], onChange: (e: { target: { value: string } }) => set(name)(e.target.value) });
  const err = (name: string) => state?.errors?.[name];

  const byDay = f.pay !== "DELIVERY", byDelivery = f.pay !== "DAILY", shopBike = f.bike !== "COURIER";
  const example = priceExample({
    pay: f.pay, dailyCents: byDay ? cents(f.daily) : null, perCents: byDelivery ? cents(f.per) : null, farCents: null, minCents: byDelivery ? cents(f.min) : null,
    bike: f.bike, fuel: f.bike === "STORE" ? "STORE" : f.fuel, fuelCents: cents(f.fuelHelp),
  } as JobTerms);
  const note = noteProblem(f.note);

  const options = useMemo(() => {
    const list = Array.from({ length: JOB_AHEAD_DAYS + 1 }, (_, i) => localDayKey(new Date(Date.parse(now) + i * 24 * HOUR), tz));
    return list.map((key, i) => {
      const [, m, d] = key.split("-");
      const week = new Date(`${key}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
      return { key, top: i === 0 ? "Hoje" : i === 1 ? "Amanhã" : week.charAt(0).toUpperCase() + week.slice(1), date: `${d}/${m}` };
    });
  }, [now, tz]);
  const toggle = (key: string) => setDays((l) => (l.includes(key) ? (l.length > 1 ? l.filter((x) => x !== key) : l) : l.length < JOB_DAYS_MAX ? [...l, key].sort() : l));

  const fail = (r: ActionResult) => {
    setState(r);
    // o campo com erro pode estar em "Mais detalhes": espera a parte abrir
    window.setTimeout(() => form.current && r.errors && focusFirstError(form.current, r.errors), 60);
  };

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!rider)
      return run("publish", async () => {
        draft.clear();
        const r = (await publishAction(idemKey, null, fd))!;
        if (r.ok) setState(r);
        else fail(r);
        // o erro aparece no formulário, ao lado do botão
        return r.ok ? r : { ok: false };
      }, (r) => router.replace(`/painel/motoboys/vaga/${r.data?.jobId}`));
    run("preview", async () => {
      const r = await previewInviteAction(rider.id, fd);
      if (!r.ok) {
        fail(r);
        return { ok: false };
      }
      setState(null);
      setPreview({ data: r.preview, fd });
      window.scrollTo({ top: 0 });
      return { ok: true };
    });
  }

  if (preview && rider)
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <button type="button" onClick={() => setPreview(null)} className="inline-flex min-h-11 items-center gap-1.5 justify-self-start text-[14px] font-semibold text-ink">
          <ArrowLeft className="size-4" /> Mudar o combinado
        </button>
        <Closing
          view={preview.data}
          contract={preview.data.contract}
          missingText={preview.data.missingText}
          name={rider.name}
          cta="Assinar e mandar convite"
          busyText="Mandando…"
          sign={async (read) => {
            draft.clear();
            const r = await sendInviteAction({ profileId: rider.id, missingAck: preview.data.missing, idemKey, ...read }, preview.fd);
            setState(r);
            return r;
          }}
          onDone={(r) => router.replace(`/painel/motoboys/combinado/${r.data?.dealId}`)}
        >
          <p className="text-center text-[13px] leading-snug text-fg-2">Você assina primeiro. O combinado só vale quando {rider.name} aceitar.</p>
        </Closing>
      </div>
    );

  return (
    <form ref={form} onSubmit={submit} noValidate className="mx-auto grid w-full max-w-[640px] grid-cols-[minmax(0,1fr)] gap-4">
      <DraftNotice show={draft.restored} onDiscard={draft.discard} label="Confira antes de continuar." />
      {own.last && !draft.restored && !start.urgent && (
        <button type="button" onClick={() => setF((x) => ({ ...own.last!, kind: x.kind }))} className="inline-flex h-11 items-center gap-2 justify-self-start rounded-full bg-card px-4 text-[14px] font-semibold text-ink shadow-float transition-colors hover:bg-hover">
          <RotateCcw className="size-4" /> Repetir o último
        </button>
      )}

      <FormSection icon={<CalendarDays />} title="Quando" description={days.length > 1 ? `${days.length} dias escolhidos, no mesmo horário.` : "Toque em mais de um dia se precisar."}>
        {days.map((d) => <input key={d} type="hidden" name="days" value={d} />)}
        <div className="grid gap-1.5">
          <div role="group" aria-label="Dias" className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
            {options.map((o) => {
              const on = days.includes(o.key);
              return (
                <button key={o.key} type="button" aria-pressed={on} onClick={() => toggle(o.key)} className={cn("grid h-[54px] min-w-[62px] shrink-0 place-content-center rounded-[16px] border-[1.5px] px-2 text-center transition-colors", on ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-ink hover:border-fg-3")}>
                  <span className="text-[13.5px] font-semibold leading-tight">{o.top}</span>
                  <span className={cn("text-[12px] tabular-nums leading-tight", on ? "opacity-80" : "text-fg-2")}>{o.date}</span>
                </button>
              );
            })}
          </div>
          {err("days") && <p className="text-xs text-danger">{err("days")![0]}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Começa" htmlFor="from" error={err("from")}><Input {...input("from")} type="time" /></Field>
          <Field label="Termina" htmlFor="to" error={err("to")}><Input {...input("to")} type="time" /></Field>
        </div>
      </FormSection>

      <FormSection icon={<HandCoins />} title="Quanto você paga" description="Vocês combinam direto. O Vitraa não cobra nem recebe nada.">
        <PillRadio name="pay" value={f.pay} onChange={set("pay")} options={PAY} even />
        <div className="grid grid-cols-2 gap-3">
          {byDay && <Field label="Diária" htmlFor="daily" error={err("daily")}><MoneyInput {...input("daily")} /></Field>}
          {byDelivery && <Field label="Por entrega" htmlFor="per" error={err("per")}><MoneyInput {...input("per")} /></Field>}
        </div>
        {example && <p aria-live="polite" className="rounded-[16px] bg-sunken/70 px-3.5 py-2.5 text-[13.5px] leading-snug text-fg">{nb(example)}</p>}
        <Labeled text="Quando paga">
          <PillRadio name="payWhen" value={f.payWhen} onChange={set("payWhen")} options={[{ value: "SAME_DAY", label: "No fim do dia" }, { value: "NEXT_DAY", label: "Dia seguinte" }, { value: "WEEK", label: "Até 7 dias" }]} even />
        </Labeled>
      </FormSection>

      <FormSection icon={<Bike />} title="Moto">
        {rider && !rider.hasBike ? (
          <>
            <input type="hidden" name="bike" value="STORE" />
            <p className="text-[13.5px] text-fg-2">{rider.name} não tem moto cadastrada: vai com a moto da loja.</p>
          </>
        ) : (
          <PillRadio name="bike" value={f.bike} onChange={set("bike")} options={[{ value: "COURIER", label: "Motoboy usa a dele" }, { value: "STORE", label: "A loja oferece" }, ...(rider ? [] : [{ value: "ANY", label: "Tanto faz" }])]} even />
        )}
        {f.bike !== "STORE" && (
          <Labeled text={f.bike === "ANY" ? "Gasolina, na moto dele" : "Gasolina"}>
            <PillRadio name="fuel" value={f.fuel} onChange={set("fuel")} options={[{ value: "COURIER", label: "Por conta dele" }, { value: "STORE", label: "A loja ajuda" }]} />
            {f.fuel === "STORE" && <Field label="Ajuda por dia" htmlFor="fuelHelp" error={err("fuelHelp")} className="mt-2 max-w-[180px]"><MoneyInput {...input("fuelHelp")} /></Field>}
          </Labeled>
        )}
        {shopBike && (
          <div className="grid gap-4 rounded-[20px] bg-sunken/60 p-4">
            <p className="text-[14.5px] font-semibold text-ink">A moto da loja</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Modelo" htmlFor="storeModel" error={err("storeModel")}><Input {...input("storeModel")} maxLength={60} placeholder="Honda Biz" /></Field>
              <Field label="Placa" htmlFor="storePlate" error={err("storePlate")}><Input {...input("storePlate")} maxLength={8} autoCapitalize="characters" autoComplete="off" className="uppercase" placeholder="ABC1D23" /></Field>
            </div>
            <Labeled text="Documento em dia"><PillRadio name="storeDocOk" value={f.storeDocOk} onChange={set("storeDocOk")} options={YES_NO} /></Labeled>
            <Labeled text="Placa vermelha"><PillRadio name="storeRedPlate" value={f.storeRedPlate} onChange={set("storeRedPlate")} options={HAS} /></Labeled>
            <Labeled text="Vistoria"><PillRadio name="storeInspection" value={f.storeInspection} onChange={set("storeInspection")} options={HAS} /></Labeled>
            <Labeled text="Seguro"><PillRadio name="storeInsurance" value={f.storeInsurance} onChange={set("storeInsurance")} options={YES_NO} /></Labeled>
            <Notice>Emprestar a moto aumenta seu risco: a loja responde pelo estado dela, e isso pesa a favor de vínculo de emprego. Entregar moto a quem não tem CNH válida é crime. Não recomendamos no primeiro dia.</Notice>
          </div>
        )}
      </FormSection>

      {/* aberto por erro num campo de dentro; fora isso, só quem quer abre */}
      <details key={DETAILS.some((k) => err(k)) ? "erro" : "normal"} open={DETAILS.some((k) => err(k)) || undefined} className="group rounded-[28px] bg-card shadow-float">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 text-[16px] font-semibold text-ink sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1 py-3">
            Mais detalhes
            <span className="block text-[13px] font-normal leading-snug text-fg-2">Mínimo do dia, fora da cidade, bag, dinheiro, observação</span>
          </span>
          <ChevronDown className="size-5 shrink-0 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="grid gap-4 px-5 pb-5 sm:px-6">
          {byDelivery && (
            <div className="grid grid-cols-2 items-start gap-3">
              <Field label="Mínimo do dia" htmlFor="min" error={err("min")} hint="A loja completa até aqui."><MoneyInput {...input("min")} /></Field>
              <Field label="Entrega fora da cidade" htmlFor="far" error={err("far")} hint="Cada uma, no lugar do valor normal."><MoneyInput {...input("far")} /></Field>
            </div>
          )}
          <Field label="Se a loja desmarcar em cima da hora, paga" htmlFor="late" error={err("late")} hint="Vale com menos de 3 horas para começar."><MoneyInput {...input("late")} className="max-w-[180px]" /></Field>
          {!rider && (
            <Labeled text="Quantos motoboys por dia">
              <PillRadio name="slots" value={f.slots} onChange={set("slots")} options={["1", "2", "3", "4", "5"].map((n) => ({ value: n, label: n }))} />
            </Labeled>
          )}
          <div className="grid gap-1">
            <Box name="needsBag" on={f.needsBag === "on"} set={set("needsBag")} text="Precisa ter bag" />
            <Box name="cardMachine" on={f.cardMachine === "on"} set={set("cardMachine")} text="Leva a maquininha" />
            <Box name="snack" on={f.snack === "on"} set={set("snack")} text="A loja dá lanche" />
            <Box name="cash" on={f.cash === "on"} set={set("cash")} text="Recebe pagamento em dinheiro" />
            {f.cash === "on" && <Field label="Até quanto por saída" htmlFor="cashMax" error={err("cashMax")} className="ml-8 max-w-[180px]"><MoneyInput {...input("cashMax")} /></Field>}
          </div>
          <Field label="Onde entrega" htmlFor="area" error={err("area")}><Input {...input("area")} maxLength={120} /></Field>
          <Field label="Observação" htmlFor="note" error={note ?? err("note")} hint={`${f.note.length}/${NOTE_MAX}`}><Textarea {...input("note")} maxLength={NOTE_MAX} placeholder="Ex.: estacionar nos fundos" /></Field>
        </div>
      </details>

      {!rider && (
        <FormSection title="Como chamar">
          <input type="hidden" name="kind" value={f.kind} />
          <div role="radiogroup" aria-label="Como chamar" className="grid gap-2.5 sm:grid-cols-2">
            {[
              { value: "OPEN", icon: <Megaphone />, title: "Publicar vaga", text: "Quem quiser se candidata e você escolhe. Fica aberta por 3 dias." },
              { value: "URGENT", icon: <Zap />, title: "Chamar agora", text: "Para começar em até 3 horas. Avisa quem está disponível, por 30 minutos." },
            ].map((o) => {
              const on = f.kind === o.value;
              return (
                <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => { set("kind")(o.value); if (o.value === "URGENT") setDays([today]); }} className={cn("flex items-start gap-3 rounded-[20px] border-[1.5px] p-3.5 text-left transition-colors", on ? "border-ink" : "border-line-2 hover:border-fg-3")}>
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]", on ? "bg-ink text-on-ink" : "bg-sunken text-fg-2")}>{o.icon}</span>
                  <span className="min-w-0">
                    <b className="block text-[15px] font-semibold text-ink">{o.title}</b>
                    <span className="block text-[13px] leading-snug text-fg-2">{o.text}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-[13.5px] text-fg-2">
            Já sabe quem quer?{" "}
            <Link href="/painel/motoboys?aba=motoboys" className="font-semibold text-ink underline underline-offset-2">Convide direto pela lista</Link>.
          </p>
        </FormSection>
      )}

      <div data-save-bar className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 grid gap-2 rounded-[20px] bg-card p-2.5 shadow-pop lg:bottom-4">
        <FormMessage state={state?.ok ? null : state} />
        <button type="submit" disabled={pending} className={cn(pillInk, "h-12! w-full text-[15px]!")}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          {rider ? "Ver o contrato" : f.kind === "URGENT" ? "Chamar agora" : "Publicar vaga"}
        </button>
      </div>
    </form>
  );
}

function Labeled({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-[13px] font-medium text-fg-2">{text}</span>
      {children}
    </div>
  );
}

function Box({ name, on, set, text }: { name: string; on: boolean; set: (v: string) => void; text: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14.5px] text-ink">
      <input type="checkbox" name={name} checked={on} onChange={(e) => set(e.target.checked ? "on" : "")} className="size-5 accent-[var(--color-ink)]" />
      {text}
    </label>
  );
}
