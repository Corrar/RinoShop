"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bike, CalendarDays, Copy, Headset, UserPlus, UsersRound } from "lucide-react";
import type { StaffRole } from "@prisma/client";
import { inviteStaffAction, removeStaffAction, renewInviteAction, type InviteResult } from "@/app/painel/equipe/actions";
import { runAction } from "@/lib/safe-action";
import type { StaffRow } from "@/lib/staff";
import { STAFF_ROLE_LABEL, STAFF_ROLE_TEXT } from "@/lib/staff-roles";
import { cn } from "@/lib/utils";
import { WhatsAppIcon } from "@/components/site/icons";
import { toast } from "@/components/ui/toast";
import { FormSection } from "./fields";

const ROLES: StaffRole[] = ["ATTENDANT", "COURIER"];
const ICON = { ATTENDANT: <Headset />, COURIER: <Bike /> };
/** `until`: até quando tem acesso, já escrito no relógio da loja ("domingo, 10/01") */
type Row = StaffRow & { until: string | null };
const STATUS: Record<StaffRow["status"], string> = { ACTIVE: "Com acesso", INVITED: "Convite enviado", EXPIRED: "Convite vencido" };
/** "Com acesso", "acesso até domingo, 10/01" ou "Convite enviado · acesso até domingo, 10/01" */
const accessText = (s: Row) => [(s.status !== "ACTIVE" || !s.until) && STATUS[s.status], s.until && `acesso até ${s.until}`].filter(Boolean).join(" · ");
const pill = "inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-4 text-[14px] font-semibold transition-colors disabled:opacity-60";

const field = "h-12 w-full rounded-full border-[1.5px] border-line-2 bg-card px-4 text-[16px] text-ink outline-none focus:border-ink";

/** Dono monta a equipe: convida por link (entregador, se quiser, só até um dia), manda outro link e tira o acesso */
export function TeamManager({ staff, storeName, full, range }: { staff: Row[]; storeName: string; full: boolean; /** dias que o "Até um dia" aceita */ range: { min: string; max: string } }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [role, setRole] = useState<StaffRole>("ATTENDANT");
  /** null = sem data; "" = escolheu "Até um dia" e ainda não disse qual */
  const [until, setUntil] = useState<string | null>(null);
  const [invite, setInvite] = useState<{ id: string; name: string; role: StaffRole; link: string; /** link novo de quem já está na lista: aparece na linha da pessoa */ again?: true } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const go = (fn: () => Promise<InviteResult>, done: (r: InviteResult) => void) =>
    start(async () => {
      const r = await runAction(fn);
      if (!r?.ok) return;
      done(r);
      router.refresh();
    });

  const team = staff.filter((s) => !s.hired);
  const hired = staff.filter((s) => s.hired);
  const row = (s: Row) => (
    <li key={s.id} className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-[18px]">{ICON[s.role]}</span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[15px] font-semibold text-ink">{s.name}</p>
          <p className="mt-0.5 text-[13px] text-fg-2">
            {!s.hired && `${STAFF_ROLE_LABEL[s.role]} · `}
            <span className={s.status === "ACTIVE" ? "font-medium text-mint" : undefined}>{accessText(s)}</span>
          </p>
          {s.account && s.account !== s.name && <p className="truncate text-[12.5px] text-fg-3">Conta: {s.account}</p>}
        </div>
        {removing !== s.id && (
          <button type="button" onClick={() => setRemoving(s.id)} aria-label={`Tirar ${s.name} da equipe`} className={cn(pill, "px-3! text-fg-2 hover:bg-hover hover:text-ink")}>
            Tirar
          </button>
        )}
      </div>
      {s.status !== "ACTIVE" && removing !== s.id && (
        <button
          type="button"
          disabled={busy}
          onClick={() => go(() => renewInviteAction(s.id), (r) => setInvite({ id: s.id, name: s.name, role: s.role, link: r.link!, again: true }))}
          className={cn(pill, "ml-[52px] mt-2 border-[1.5px] border-line-2 text-ink hover:border-ink")}
        >
          Gerar outro link
        </button>
      )}
      {invite?.again && invite.id === s.id && s.status !== "ACTIVE" && removing !== s.id && (
        <InviteLink {...invite} storeName={storeName} onClose={() => setInvite(null)} />
      )}
      {removing === s.id && (
        <div role="alertdialog" aria-label={`Tirar ${s.name} da equipe`} className="mt-3 rounded-[20px] bg-sunken p-4">
          <p className="text-[14px] leading-snug text-fg">
            <b className="font-semibold text-ink">Tirar {s.name}?</b> O acesso acaba na hora{s.role === "COURIER" ? " e as entregas em aberto ficam sem entregador" : ""}.{s.hired ? " O dia combinado termina agora, e o que já foi feito continua para acertar." : ""}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                go(
                  () => removeStaffAction(s.id),
                  () => {
                    setRemoving(null);
                    if (invite?.id === s.id) setInvite(null);
                  },
                )
              }
              className={cn(pill, "bg-coral text-white hover:opacity-90")}
            >
              Tirar da equipe
            </button>
            <button type="button" onClick={() => setRemoving(null)} className={cn(pill, "text-fg-2 hover:bg-hover")}>
              Voltar
            </button>
          </div>
        </div>
      )}
    </li>
  );

  return (
    <>
      {invite && !invite.again && <InviteLink {...invite} storeName={storeName} onClose={() => setInvite(null)} />}

      <FormSection icon={<UserPlus />} title="Convidar uma pessoa" description="Você recebe um link para mandar no WhatsApp. Ele vale por 7 dias e serve para uma pessoa só.">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            go(
              () => inviteStaffAction({ name, role, until: role === "COURIER" ? until : null }),
              (r) => {
                setInvite({ id: r.id!, name: name.trim(), role, link: r.link! });
                setName("");
                setUntil(null);
              },
            );
          }}
        >
          <div role="radiogroup" aria-label="O que a pessoa vai fazer" className="grid gap-3 sm:grid-cols-2">
            {ROLES.map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={role === r}
                onClick={() => setRole(r)}
                className={cn("flex items-start gap-3 rounded-[20px] border-[1.5px] p-4 text-left transition-colors", role === r ? "border-ink" : "border-line-2 hover:border-fg-3")}
              >
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]", role === r ? "bg-ink text-on-ink" : "bg-sunken text-fg-2")}>{ICON[r]}</span>
                <span className="grid gap-0.5">
                  <b className="text-[15px] font-semibold text-ink">{STAFF_ROLE_LABEL[r]}</b>
                  <span className="text-[13px] leading-snug text-fg-2">{STAFF_ROLE_TEXT[r]}</span>
                </span>
              </button>
            ))}
          </div>
          <label className="grid gap-1.5">
            <span className="text-[13.5px] font-medium text-ink">Nome da pessoa</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              maxLength={40}
              autoComplete="off"
              placeholder="Ex.: João"
              className={field}
            />
          </label>
          {role === "COURIER" && (
            <div className="grid gap-2">
              <span id="ate-quando" className="text-[13.5px] font-medium text-ink">
                Até quando?
              </span>
              <div role="radiogroup" aria-labelledby="ate-quando" className="grid grid-cols-2 gap-2">
                {([["Sem data", null], ["Até um dia", ""]] as const).map(([label, value]) => {
                  const on = (until === null) === (value === null);
                  return (
                    <button
                      key={label}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => !on && setUntil(value)}
                      className={cn(pill, "border-[1.5px]", on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-fg-3")}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {until !== null && (
                <label className="grid gap-1.5">
                  <span className="text-[13px] text-fg-2">Último dia com acesso. Vale até o fim desse dia e acaba sozinho.</span>
                  <input type="date" value={until} min={range.min} max={range.max} required onChange={(e) => setUntil(e.target.value)} className={field} />
                </label>
              )}
            </div>
          )}
          <button type="submit" disabled={busy || full} className={cn(pill, "h-12 bg-ink text-on-ink hover:opacity-90")}>
            {busy ? "Um instante…" : "Criar convite"}
          </button>
          {full && <p className="text-[13px] text-fg-2">Sua equipe está completa. Tire alguém para convidar outra pessoa.</p>}
        </form>
      </FormSection>

      <FormSection icon={<UsersRound />} title="Sua equipe" description={team.length ? undefined : "Ninguém ainda. Quem você convidar aparece aqui."}>
        {team.length > 0 && (
          <ul className="divide-y divide-line">
            {team.map(row)}
          </ul>
        )}
      </FormSection>

      {hired.length > 0 && (
        <FormSection icon={<CalendarDays />} title="Contratados por dia" description="Motoboys que você contratou pelo Vitraa. O acesso acaba sozinho e eles não ocupam vaga da equipe.">
          <ul className="divide-y divide-line">{hired.map(row)}</ul>
        </FormSection>
      )}
    </>
  );
}

function InviteLink({ name, role, link, again, storeName, onClose }: { name: string; role: StaffRole; link: string; again?: true; storeName: string; onClose: () => void }) {
  const card = useRef<HTMLElement>(null);
  // o link aparece só uma vez e o anterior já não vale: o cartão novo não pode ficar fora da tela
  useEffect(() => {
    card.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [link]);
  const text = `Oi, ${name.split(" ")[0]}! Este é o seu convite para entrar na equipe de ${storeName} no Vitraa como ${STAFF_ROLE_LABEL[role].toLowerCase()}. Abra e toque em entrar: ${link}`;
  return (
    <section
      ref={card}
      tabIndex={-1}
      aria-label={`Convite de ${name}`}
      className={cn("rounded-[28px] bg-card p-5 shadow-float outline-none ring-2 ring-ink sm:p-6", again && "mt-4")}
    >
      <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-ink">Mande o convite para {name}</h2>
      <p className="mt-1 text-[13.5px] leading-snug text-fg-2">O link aparece só agora. {again ? "Se perder, gere outro." : "Se perder, gere outro na lista abaixo."}</p>
      <p className="mt-3 break-all rounded-[16px] bg-sunken p-3 text-[13px] text-fg">{link}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className={cn(pill, "bg-ink text-on-ink hover:opacity-90 max-sm:w-full")}>
          <WhatsAppIcon className="size-4" /> Mandar no WhatsApp
        </a>
        <button
          type="button"
          onClick={() =>
            navigator.clipboard
              .writeText(link)
              .then(() => toast.success("Link copiado."))
              .catch(() => toast.error("Não deu para copiar. Segure o dedo no link e copie."))
          }
          className={cn(pill, "border-[1.5px] border-ink text-ink hover:bg-sunken/60")}
        >
          <Copy className="size-4" /> Copiar link
        </button>
        <button type="button" onClick={onClose} className={cn(pill, "text-fg-2 hover:bg-hover")}>
          Fechar
        </button>
      </div>
    </section>
  );
}
