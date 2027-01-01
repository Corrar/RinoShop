"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ComponentType, type MouseEvent, type ReactNode } from "react";
import { CalendarClock, Check, ReceiptText, UserRoundX } from "lucide-react";
import { stepRow } from "@/app/painel/agenda/today-actions";
import { changeVisit, orderMissed } from "@/app/painel/agenda/visit-actions";
import { cancelOrderAction } from "@/app/painel/pedidos/actions";
import { CourierSheet } from "@/components/painel/courier/sheet";
import { WhatsAppIcon } from "@/components/site/icons";
import { toast } from "@/components/ui/toast";
import { heldKeys, later, onHeld, undoLater } from "@/lib/home/later";
import type { RowAct, RowTap } from "@/lib/home/row-act";
import { NO_SHOW } from "@/lib/order-details";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

const NOBODY: ReadonlySet<string> = new Set();
const SAID = { Atendi: "atendimento concluído", Concluir: "trabalho concluído", Entreguei: "encomenda entregue", "Já entreguei": "encomenda entregue", Pronta: "encomenda pronta", Saiu: "saiu para entrega" } as Record<string, string>;
type Answer = { ok: boolean; message: string; tell?: string | null };

export type ActRowProps = {
  /** null = pede conferência ou é aula: o toque abre `href` direto */
  act: RowAct | null;
  /** a tela completa */
  href: string;
  name: string;
  /** embaixo do nome, na folha: hora e serviço (nunca o serviço na saúde e na advocacia) */
  text?: string;
  /** "Abrir pedido", "Ver a ficha" */
  open?: string;
  className?: string;
  /** classes do toque da linha */
  link: string;
  /** fim da linha quando não há botão: seta ou "Responder" */
  end?: ReactNode;
  /** outro botão no lugar do da ação: Avaliar */
  side?: ReactNode;
  children: ReactNode;
};

/** Uma pessoa do Início: o botão resolve agora, e o toque na linha abre o resto numa folha curta */
export function ActRow({ act, href, name, text, open: openLabel = "Abrir pedido", className, link, end, side, children }: ActRowProps) {
  const router = useRouter();
  const held = useSyncExternalStore(onHeld, heldKeys, () => NOBODY);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = act ? `${act.id}:${act.from}` : "";
  const done = held.has(key);

  /** nunca lança: a falha vira aviso e a linha volta */
  async function send(run: () => Promise<Answer>, quiet = false): Promise<boolean> {
    try {
      const r = await run();
      if (!r.ok) toast.error(r.message);
      else if (r.tell) toast.success(r.message, { href: r.tell, label: "Avisar pelo WhatsApp", newTab: true, only: true, of: act?.id });
      else if (!quiet || r.tell === null) toast.success(r.message);
      router.refresh();
      return r.ok;
    } catch (e) {
      reportActionFailure(e);
      return false;
    }
  }
  /** o que não volta atrás no servidor espera o tempo do aviso */
  function hold(said: string, run: () => Promise<Answer>) {
    later(key, () => send(run, true));
    toast.success(`${name}: ${said}.`, { label: "Desfazer", run: () => undoLater(key) || toast.error("Já foi enviado. Abra para mudar.") });
  }
  /** o que volta atrás vai na hora, e Desfazer manda de volta */
  async function swap(said: string, run: () => Promise<Answer>, back: () => Promise<Answer>) {
    setBusy(true);
    if (await send(run, true)) toast.success(`${name}: ${said}.`, { label: "Desfazer", run: () => void send(back) });
    setBusy(false);
  }
  async function tap(t: RowTap) {
    if (!act) return;
    setSheet(false);
    if (act.kind === "visit") return swap(SAID[t.label], () => changeVisit(act.id, "DONE"), () => changeVisit(act.id, "BOOKED"));
    const step = () => stepRow({ orderId: act.id, from: act.from, to: t.to, seen: act.seen });
    if (t.to !== "ACCEPTED") return hold(SAID[t.label], step);
    setBusy(true);
    await send(step);
    setBusy(false);
  }
  function missed() {
    if (!act) return;
    setSheet(false);
    if (act.missed === "visit") return void swap("falta anotada", () => changeVisit(act.id, "MISSED"), () => changeVisit(act.id, "BOOKED"));
    if (act.missed === "file") return void swap("falta anotada", () => orderMissed(act.id, true), () => orderMissed(act.id, false));
    hold("não veio", async () => {
      const r = await cancelOrderAction({ orderId: act.id, reason: NO_SHOW });
      return r.ok && !r.told ? { ok: true, message: "Cancelado. O cliente não recebe aviso sozinho.", tell: act.gone } : r;
    });
  }
  function show(e: MouseEvent) {
    // outra aba e leitor com link continuam valendo: só o toque simples abre a folha
    if (!act || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (!done) setSheet(true);
  }

  return (
    <li className={cn("group/item flex items-center transition-opacity duration-200", (done || busy) && "opacity-55", className)}>
      <Link href={href} onClick={show} aria-haspopup={act ? "dialog" : undefined} className={cn("group min-w-0 flex-1", link)}>
        {children}
        {!side && !act?.tap && !done && end}
      </Link>
      {done ? (
        <span className="mr-4 grid size-9 shrink-0 place-items-center rounded-full bg-mint-soft text-mint-deep sm:mr-5">
          <Check className="size-[18px]" aria-label="Resolvido" />
        </span>
      ) : (
        (side ??
        (act?.tap && (
          <button
            type="button"
            onClick={() => void tap(act.tap!)}
            disabled={busy}
            aria-label={`${act.tap.label}: ${name}`}
            className={cn(
              "hit-y relative mr-4 h-9 shrink-0 rounded-full px-3.5 text-[13.5px] font-semibold transition-[transform,background-color] active:scale-[.96] sm:mr-5",
              act.tap.to === "ACCEPTED" ? "bg-coral text-white" : "bg-ink/[.08] text-ink",
            )}
          >
            {act.tap.label}
          </button>
        )))
      )}
      {sheet && act && (
        <CourierSheet title={name} text={text} onClose={() => setSheet(false)}>
          <ul className="-mx-2 grid">
            {[act.tap, act.extra].map((t) => t && <Choice key={t.label} icon={Check} label={t.label} strong onClick={() => void tap(t)} />)}
            {act.chat && <Choice icon={WhatsAppIcon} label="WhatsApp" href={act.chat} out onClick={() => setSheet(false)} />}
            {act.move && <Choice icon={CalendarClock} label="Remarcar" {...act.move} onClick={() => setSheet(false)} />}
            {act.missed && <Choice icon={UserRoundX} label="Não veio" hint={act.missed === "order" ? "Cancela o pedido" : undefined} onClick={missed} />}
            <Choice icon={ReceiptText} label={openLabel} href={href} />
          </ul>
        </CourierSheet>
      )}
    </li>
  );
}

const CHOICE = "flex min-h-[52px] w-full items-center gap-3.5 rounded-[16px] px-2 py-2 text-left transition-colors hover:bg-hover active:bg-hover";
function Choice({ icon: Icon, label, hint, strong, href, out, onClick }: { icon: ComponentType<{ className?: string }>; label: string; hint?: string; strong?: boolean; href?: string; out?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-[19px]", strong ? "bg-ink text-on-ink" : "bg-sunken text-ink")}>
        <Icon aria-hidden />
      </span>
      <span className="grid gap-0.5">
        <b className="text-[15.5px] font-semibold leading-tight text-ink">{label}</b>
        {hint && <span className="text-[13px] leading-snug text-fg-2">{hint}</span>}
      </span>
    </>
  );
  return (
    <li>
      {!href ? (
        <button type="button" onClick={onClick} className={CHOICE}>{body}</button>
      ) : out ? (
        <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} className={CHOICE}>{body}</a>
      ) : (
        <Link href={href} onClick={onClick} className={CHOICE}>{body}</Link>
      )}
    </li>
  );
}
