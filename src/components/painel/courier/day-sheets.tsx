"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Minus, Plus } from "lucide-react";
import * as act from "@/app/painel/motoboys/actions";
import { countProblem, dayTotal, FUEL_LEVELS, reais } from "@/lib/courier/rules";
import type { DealTerms } from "@/lib/courier/types";
import { parseMoney } from "@/lib/format";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/components/painel/action-state";
import { MoneyInput } from "@/components/painel/fields";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { openOrdersText } from "@/components/motoboy/text";
import { useAct } from "./act";
import { appCountText, type DayCardData } from "./day-card";
import { CourierSheet } from "./sheet";
import { Notice, pillInk, RiderPhoto, textButton } from "./ui";

/* Janelas do dia: acerto, desmarcar, trocar o motoboy e anotar a moto da loja */

/** - 12 + : número de entregas sem abrir o teclado, e com ele também */
function Counter({ id, label, value, onChange }: { id: string; label: string; value: number; onChange: (n: number) => void }) {
  const step = "grid size-11 place-items-center rounded-full border-[1.5px] border-line-2 bg-card text-ink transition-colors hover:border-ink disabled:opacity-40";
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="min-w-0 text-[14.5px] font-medium leading-snug text-ink">
        {label}
      </label>
      <div className="flex shrink-0 items-center gap-1.5">
        <button type="button" aria-label={`Menos: ${label}`} disabled={value <= 0} onClick={() => onChange(value - 1)} className={step}>
          <Minus className="size-4" />
        </button>
        <input id={id} inputMode="numeric" value={value} onChange={(e) => onChange(Math.min(300, Number(e.target.value.replace(/\D/g, "").slice(0, 3)) || 0))} className="h-11 w-12 rounded-[12px] bg-transparent text-center text-[18px] font-bold tabular-nums text-ink outline-none focus:bg-sunken" />
        <button type="button" aria-label={`Mais: ${label}`} disabled={value >= 300} onClick={() => onChange(value + 1)} className={step}>
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  );
}

/** Acerto do dia: a contagem do app já vem preenchida, a loja soma o que foi por fora e vê o total na hora */
export function SettleSheet({ d, terms, onClose }: { d: DayCardData; terms: DealTerms; onClose: () => void }) {
  const s = d.settle!;
  // a versão que estava na tela quando a janela abriu: se ele mudar o acerto enquanto isso, o servidor recusa e a loja confere
  const [version] = useState(s.version);
  const byDelivery = terms.pay !== "DAILY";
  const typed = (cents: number | null) => (cents ? (cents / 100).toFixed(2).replace(".", ",") : "");
  const [deliveries, setDeliveries] = useState(s.deliveries ?? s.appCount);
  const [far, setFar] = useState(s.far ?? 0);
  const [extra, setExtra] = useState(typed(s.extraCents));
  const [extraNote, setExtraNote] = useState(s.extraNote);
  const [inss, setInss] = useState(typed(s.inssCents));
  const [state, setState] = useState<ActionResult | null>(null);
  const { run, pending } = useAct();
  const extraCents = parseMoney(extra) || 0, inssCents = parseMoney(inss) || 0;
  const problem = countProblem({ deliveries, far, extraCents });
  const total = problem ? null : dayTotal(terms, { deliveries, far, extraCents });
  const outside = deliveries - s.appCount;
  return (
    <CourierSheet
      title="Acerto do dia"
      text={`${d.name} · ${d.when}`}
      onClose={onClose}
      busy={pending}
      footer={
        <>
          <div className="flex items-baseline justify-between gap-3" aria-live="polite">
            <span className="text-[14px] text-fg-2">{inssCents ? `${d.name} recebe` : "Total"}</span>
            <b className="text-[24px] font-bold tabular-nums tracking-[-0.03em] text-ink">{total === null ? "—" : reais(Math.max(0, total - inssCents))}</b>
          </div>
          <button
            type="button"
            disabled={pending || total === null}
            onClick={() => run("settle", async () => {
              const r = await act.settleAction(d.id, { deliveries, far, extra, extraNote, inss, version });
              setState(r.ok ? null : r);
              return r;
            }, onClose)}
            className={cn(pillInk, "h-12! w-full text-[15px]!")}
          >
            {pending && <Loader2 className="size-4 animate-spin" />} Enviar para {d.name} conferir
          </button>
        </>
      }
    >
      <div className="grid gap-4">
        {d.openOrders > 0 && <Notice>{openOrdersText(d.openOrders)}</Notice>}
        {byDelivery && (
          <div className="grid gap-3 rounded-[20px] bg-card p-4 shadow-float">
            <p className="text-[13px] leading-snug text-fg-2">
              {appCountText(s.appCount)}{outside > 0 && ` Com ${outside} por fora, são ${deliveries}.`} Some as que vieram por WhatsApp ou telefone.
            </p>
            <Counter id="settle-deliveries" label="Entregas do dia" value={deliveries} onChange={(n) => { setDeliveries(n); setFar((f) => Math.min(f, n)); }} />
            {terms.farCents !== null && <Counter id="settle-far" label="Dessas, fora da cidade" value={far} onChange={(n) => setFar(Math.min(n, deliveries))} />}
          </div>
        )}
        {!byDelivery && <p className="text-[13.5px] text-fg-2">Diária de {reais(terms.dailyCents ?? 0)}, com qualquer número de entregas.</p>}
        <details className="group" open={Boolean(extra || inss)}>
          <summary className={cn(textButton, "cursor-pointer list-none")}>
            <Plus className="size-4 transition-transform group-open:rotate-45" /> Extra ou desconto do INSS
          </summary>
          <div className="mt-2 grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Extra" htmlFor="settle-extra" error={state?.errors?.extra}>
                <MoneyInput id="settle-extra" value={extra} onChange={(e) => setExtra(e.target.value)} />
              </Field>
              <Field label="O que é" htmlFor="settle-note">
                <Input id="settle-note" value={extraNote} maxLength={120} placeholder="Ex.: pedágio" onChange={(e) => setExtraNote(e.target.value)} />
              </Field>
            </div>
            <Field label="Desconto do INSS" htmlFor="settle-inss" error={state?.errors?.inss} hint="Só se sua loja tem CNPJ e o contador pediu. O motoboy vê o desconto.">
              <MoneyInput id="settle-inss" value={inss} onChange={(e) => setInss(e.target.value)} />
            </Field>
          </div>
        </details>
        {problem && <p role="alert" className="text-[13px] text-danger">{problem}</p>}
        <FormMessage state={state} />
      </div>
    </CourierSheet>
  );
}

const REASONS = [
  { key: "NO_SERVICE", label: "Não vai ter serviço" },
  { key: "RAIN", label: "Chuva forte" },
  { key: "ILLNESS", label: "Doença" },
  { key: "ACCIDENT", label: "Acidente" },
  { key: "BREAKDOWN", label: "Defeito na moto" },
  { key: "OTHER", label: "Outro motivo" },
] as const;
const EXCUSED = new Set(["RAIN", "ILLNESS", "ACCIDENT", "BREAKDOWN"]);

function Radio({ name, options, value, onChange }: { name: string; options: readonly { key: string; label: string }[]; value: string; onChange: (k: string) => void }) {
  return (
    <div role="radiogroup" aria-label={name} className="grid gap-1">
      {options.map((o) => (
        <label key={o.key} className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl px-3.5 text-[14.5px] text-ink transition-colors", value === o.key ? "bg-sunken font-semibold" : "hover:bg-hover")}>
          <input type="radio" name={name} checked={value === o.key} onChange={() => onChange(o.key)} className="size-4 accent-[var(--color-ink)]" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

/** Encerrar com entrega ainda na rua: a tela avisa antes, porque ela só conta depois de entregue */
export function EndSheet({ d, onClose }: { d: DayCardData; onClose: () => void }) {
  const { run, pending } = useAct();
  return (
    <CourierSheet
      title="Encerrar o dia?"
      text={`${d.name} · ${d.when}`}
      onClose={onClose}
      busy={pending}
      footer={
        <button type="button" disabled={pending} onClick={() => run("end", () => act.endDayAction(d.id), onClose)} className={cn(pillInk, "h-12! w-full")}>
          {pending && <Loader2 className="size-4 animate-spin" />} Encerrar o dia
        </button>
      }
    >
      <Notice>{openOrdersText(d.openOrders)}</Notice>
    </CourierSheet>
  );
}

/** Alguém já resolveu este dia enquanto a tela estava aberta: a janela fecha, a tela diz o que houve e se atualiza */
function useOver(onClose: () => void) {
  const router = useRouter();
  const ref = useRef<(text: string) => void>(() => {});
  useEffect(() => {
    ref.current = (text) => {
      toast(text);
      onClose();
      router.refresh();
    };
  });
  return ref;
}

type Preview = Exclude<Awaited<ReturnType<typeof act.cancelPreviewAction>>, { over: string }>;

/** Desmarcar. Antes do toque a tela diz se fica registrado e quanto a loja paga pelo contrato */
export function CancelSheet({ d, onClose, onReport }: { d: DayCardData; onClose: () => void; onReport: () => void }) {
  const working = d.stage === "WORKING";
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<Preview | "loading" | "failed">(working ? null : "loading");
  const { run, pending } = useAct();
  const over = useOver(onClose);
  useEffect(() => {
    if (working) return;
    let on = true;
    void runAction(() => act.cancelPreviewAction(d.id)).then((p) => {
      if (!on) return;
      if (p && "over" in p) return over.current(p.over);
      setPreview(p ?? "failed");
    });
    return () => void (on = false);
  }, [d.id, working, over]);
  const p = preview && typeof preview === "object" ? preview : null;
  const fee = p ? (EXCUSED.has(reason) ? p.feeIfExcusedCents : p.feeCents) : null;
  if (working)
    return (
      <CourierSheet
        title="Encerrar agora?"
        text={`${d.name} já foi conferido na porta, então o dia não se desmarca: ele acaba agora.`}
        onClose={onClose}
        busy={pending}
        footer={
          <button type="button" disabled={pending} onClick={() => run("cancel", () => act.cancelAction(d.id, "OTHER"), onClose)} className={cn(pillInk, "h-12! w-full bg-coral! text-white!")}>
            {pending && <Loader2 className="size-4 animate-spin" />} Encerrar e cortar o acesso
          </button>
        }
      >
        <ul className="grid list-disc gap-1.5 pl-5 text-[14px] leading-snug text-fg">
          <li>O acesso dele aos endereços acaba na hora.</li>
          <li>Pedido que está com ele fica sem entregador.</li>
          <li>O que já foi feito é devido: falta fazer o acerto.</li>
        </ul>
        {d.profileId && (
          <button type="button" onClick={onReport} className={cn(textButton, "mt-3 text-coral-deep!")}>
            Aconteceu algo grave? Denunciar
          </button>
        )}
      </CourierSheet>
    );
  return (
    <CourierSheet
      title="Desmarcar o dia"
      text={`${d.name} · ${d.when}`}
      onClose={onClose}
      busy={pending}
      footer={
        <button type="button" disabled={pending || !reason || typeof preview === "string"} onClick={() => run("cancel", () => act.cancelAction(d.id, reason), onClose)} className={cn(pillInk, "h-12! w-full bg-coral! text-white!")}>
          {pending && <Loader2 className="size-4 animate-spin" />} {fee ? `Desmarcar e pagar ${reais(fee)}` : "Desmarcar"}
        </button>
      }
    >
      <div className="grid gap-4">
        <Radio name="Por que vai desmarcar?" options={REASONS} value={reason} onChange={setReason} />
        <div aria-live="polite">
          {preview === "loading" && <p className="text-[13px] text-fg-3">Vendo o que diz o contrato…</p>}
          {preview === "failed" && <p className="text-[13.5px] leading-snug text-fg-2">Não deu para ver o que diz o contrato agora. Feche e tente de novo.</p>}
          {p?.kind === "FREE" && <p className="text-[13.5px] leading-snug text-fg-2">Desmarcar agora não tem custo e não fica registrado.</p>}
          {p?.kind === "LATE" && (
            <Notice>
              {fee ? <>Pelo contrato, a loja paga <b className="font-semibold">{reais(fee)}</b> a {d.name}, porque está em cima da hora. </> : null}
              Desmarcar em cima da hora fica no histórico da loja.
            </Notice>
          )}
        </div>
      </div>
    </CourierSheet>
  );
}

type Options = Awaited<ReturnType<typeof act.replaceOptionsAction>>;

/** Trocar: escolhe outra pessoa da lista, vê antes o custo, e a loja assina o convite dela na tela seguinte */
export function ReplaceSheet({ d, onClose, onDone }: { d: DayCardData; onClose: () => void; onDone: (dealId: string) => void }) {
  const [o, setO] = useState<Options | null | "failed">(null);
  const [who, setWho] = useState("");
  const { run, pending } = useAct();
  const over = useOver(onClose);
  useEffect(() => {
    let on = true;
    void runAction(() => act.replaceOptionsAction(d.id)).then((r) => {
      if (!on) return;
      if (r?.over) return over.current(r.over);
      setO(r ?? "failed");
    });
    return () => void (on = false);
  }, [d.id, over]);
  const ready = o && o !== "failed" ? o : null;
  const picked = ready?.riders.find((r) => r.id === who);
  return (
    <CourierSheet
      title="Trocar o motoboy"
      text={`Mesmo dia e mesmos valores: ${d.when}.`}
      onClose={onClose}
      busy={pending}
      footer={
        ready?.riders.length ? (
          <button type="button" disabled={pending || !picked} onClick={() => run("replace", () => act.replaceAction(d.id, who), (r) => onDone(String(r.data?.dealId)))} className={cn(pillInk, "h-12! w-full")}>
            {pending && <Loader2 className="size-4 animate-spin" />} {picked ? `Trocar por ${picked.name}` : "Escolha quem vai no lugar"}
          </button>
        ) : undefined
      }
    >
      {!o && <p className="py-6 text-center text-[13.5px] text-fg-3">Buscando quem está disponível…</p>}
      {o === "failed" && <p className="py-6 text-center text-[13.5px] text-fg-2">Não deu para buscar agora. Feche e tente de novo.</p>}
      {ready && (
        <div className="grid gap-3">
          <Notice icon={Boolean(ready.fee)} className={ready.fee ? "" : "bg-sunken! text-fg!"}>
            {ready.fee ? (
              <>Pelo contrato, a loja paga <b className="font-semibold">{reais(ready.fee)}</b> a {d.name}, porque está em cima da hora. Se a outra pessoa recusar, o dia fica sem motoboy.</>
            ) : (
              <>Trocar agora não tem custo. O dia sai de {d.name} e só fecha de novo quando a outra pessoa aceitar.</>
            )}
          </Notice>
          {ready.riders.length === 0 ? (
            <p className="py-4 text-center text-[13.5px] text-fg-2">{ready.message ?? "Ninguém mais disponível agora. Desmarque o dia e chame outro motoboy."}</p>
          ) : (
            <ul role="radiogroup" aria-label="Quem vai no lugar" className="grid gap-2">
              {ready.riders.map((r) => (
                <li key={r.id}>
                  <label className={cn("flex cursor-pointer items-center gap-3 rounded-[20px] border-[1.5px] bg-card p-3 transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10", who === r.id ? "border-ink" : "border-line-2 hover:border-fg-3")}>
                    <input type="radio" name="substituto" className="sr-only" checked={who === r.id} onChange={() => setWho(r.id)} />
                    <RiderPhoto name={r.name} photo={r.photo} size={40} />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[15px] font-semibold text-ink">{r.name}</b>
                      <span className="block text-[12.5px] leading-snug text-fg-2">{r.worked ? "Já trabalhou com você" : r.city}{r.missingText && ` · ${r.missingText}`}</span>
                    </span>
                    <span aria-hidden className={cn("size-5 shrink-0 rounded-full border-2", who === r.id ? "border-ink bg-ink shadow-[inset_0_0_0_3px_var(--color-card)]" : "border-line-2")} />
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </CourierSheet>
  );
}

/** Moto da loja, na saída e na volta: quilometragem, gasolina e danos. O outro lado confere */
export function BikeSheet({ d, moment, onClose }: { d: DayCardData; moment: "OUT" | "BACK"; onClose: () => void }) {
  const old = moment === "OUT" ? d.bike?.out : d.bike?.back;
  const [km, setKm] = useState(old ? String(old.km) : "");
  const [fuel, setFuel] = useState(old?.fuel ?? "");
  const [damage, setDamage] = useState(old?.damage ?? "");
  const { run, pending } = useAct();
  return (
    <CourierSheet
      title={moment === "OUT" ? "Saída da moto" : "Volta da moto"}
      text={`Anote com ${d.name} do lado. Ele confere no celular dele.`}
      onClose={onClose}
      busy={pending}
      footer={
        <button type="button" disabled={pending || !km || !fuel} onClick={() => run("bike", () => act.noteBikeAction(d.id, moment, { km, fuel, damage }), onClose)} className={cn(pillInk, "h-12! w-full")}>
          {pending && <Loader2 className="size-4 animate-spin" />} Guardar
        </button>
      }
    >
      <div className="grid gap-4">
        <Field label="Quilometragem" htmlFor="bike-km">
          <Input id="bike-km" inputMode="numeric" value={km} placeholder="Ex.: 23450" onChange={(e) => setKm(e.target.value.replace(/\D/g, "").slice(0, 6))} />
        </Field>
        <div className="grid gap-1.5">
          <span className="text-[13px] font-medium text-fg-2">Gasolina</span>
          <div role="radiogroup" aria-label="Gasolina" className="flex flex-wrap gap-1.5">
            {FUEL_LEVELS.map((f) => (
              <button key={f} type="button" role="radio" aria-checked={fuel === f} onClick={() => setFuel(f)} className={cn("h-11 rounded-full border px-4 text-[13.5px] font-medium", fuel === f ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-fg hover:border-fg-3")}>
                {f}
              </button>
            ))}
          </div>
        </div>
        <Field label="Danos (opcional)" htmlFor="bike-damage" hint="Risco, amassado, luz queimada. Em branco = sem danos.">
          <Input id="bike-damage" value={damage} maxLength={300} onChange={(e) => setDamage(e.target.value)} />
        </Field>
      </div>
    </CourierSheet>
  );
}
