"use client";

import { useState } from "react";
import { Ban, Flag, Loader2, Undo2 } from "lucide-react";
import { muteAction, reportAction } from "@/app/painel/motoboys/actions";
import { CASE_REASONS } from "@/lib/courier/rules";
import { cn } from "@/lib/utils";
import { useActionForm } from "@/components/painel/fields";
import { Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { useAct } from "./act";
import { CourierSheet } from "./sheet";
import { pillInk, textButton } from "./ui";

/** o que uma loja pode contar de um motoboy; os outros motivos são de quem trabalha */
const REASONS = (["THEFT", "FAKE_ID", "VIOLENCE", "HARASSMENT", "ASKED_DATA", "CUSTOMER_DATA", "OTHER"] as const).map((key) => ({ key, label: CASE_REASONS[key] }));

/** Denúncia: vai para uma pessoa do Vitraa. O motoboy não fica sabendo quem contou */
export function ReportSheet({ name, profileId, dayId, onClose }: { name: string; profileId: string; dayId: string | null; onClose: () => void }) {
  const { state, pending, onSubmit } = useActionForm(reportAction.bind(null, { profileId, dayId }));
  const [reason, setReason] = useState("");
  if (state?.ok)
    return (
      <CourierSheet title="Recebemos" onClose={onClose} footer={<button type="button" onClick={onClose} className={cn(pillInk, "h-12! w-full")}>Fechar</button>}>
        <p role="status" className="text-[14.5px] leading-snug text-fg">{state.message?.replace(/^Recebemos\. /, "")}</p>
      </CourierSheet>
    );
  return (
    <CourierSheet title={`Denunciar ${name}`} text="Uma pessoa do Vitraa lê e ouve os dois lados." onClose={onClose} busy={pending}>
      <form onSubmit={onSubmit} className="grid gap-3">
        <p className="rounded-[16px] bg-coral-soft px-3.5 py-2.5 text-[14px] font-semibold text-coral-deep">
          Perigo agora? <a href="tel:190" className="underline underline-offset-2">Ligue 190</a>.
        </p>
        <fieldset className="grid gap-1">
          <legend className="sr-only">O que aconteceu?</legend>
          {REASONS.map((r) => (
            <label key={r.key} className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl px-3.5 text-[14.5px] text-ink transition-colors", reason === r.key ? "bg-sunken font-semibold" : "hover:bg-hover")}>
              <input type="radio" name="reason" value={r.key} required checked={reason === r.key} onChange={() => setReason(r.key)} className="size-4 accent-[var(--color-ink)]" />
              {r.label}
            </label>
          ))}
        </fieldset>
        <div className="grid gap-1.5">
          <label htmlFor="report-details" className="text-[13px] font-medium text-fg-2">Conte o que aconteceu</label>
          <Textarea id="report-details" name="details" maxLength={1000} required aria-invalid={Boolean(state?.errors?.details)} />
          <p className="text-[12.5px] leading-snug text-fg-3">{name} não fica sabendo quem contou. Denúncia falsa de propósito também quebra as regras.</p>
        </div>
        <FormMessage state={state} />
        <button type="submit" disabled={pending} className={cn(pillInk, "h-12! w-full")}>
          {pending && <Loader2 className="size-4 animate-spin" />} Enviar denúncia
        </button>
      </form>
    </CourierSheet>
  );
}

/** "Não chamar mais" (só a loja sabe) e "Denunciar", discretos no fim da tela */
export function RiderActions({ name, profileId, muted, dayId = null }: { name: string; profileId: string; /** null = a tela não sabe */ muted: boolean | null; dayId?: string | null }) {
  const { run, busy, pending } = useAct();
  const [open, setOpen] = useState<"mute" | "report" | null>(null);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6">
      {muted ? (
        <button type="button" disabled={pending} onClick={() => run("mute", () => muteAction(profileId, false))} className={textButton}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />} Voltar a chamar
        </button>
      ) : (
        <button type="button" onClick={() => setOpen("mute")} className={textButton}>
          <Ban className="size-4 text-fg-3" /> Não chamar mais
        </button>
      )}
      <button type="button" onClick={() => setOpen("report")} className={textButton}>
        <Flag className="size-4 text-fg-3" /> Denunciar
      </button>
      {open === "mute" && (
        <CourierSheet
          title={`Não chamar mais ${name}?`}
          text="Ele sai da sua lista e não vê mais suas vagas. Só você sabe disso. Dias já combinados continuam valendo."
          onClose={() => setOpen(null)}
          busy={pending}
          footer={
            <button type="button" disabled={pending} onClick={() => run("mute", () => muteAction(profileId, true), () => setOpen(null))} className={cn(pillInk, "h-12! w-full")}>
              {pending && <Loader2 className="size-4 animate-spin" />} Não chamar mais
            </button>
          }
        >
          <span className="sr-only">Você pode voltar atrás no perfil dele.</span>
        </CourierSheet>
      )}
      {open === "report" && <ReportSheet name={name} profileId={profileId} dayId={dayId} onClose={() => setOpen(null)} />}
    </div>
  );
}
