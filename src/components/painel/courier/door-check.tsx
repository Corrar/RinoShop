"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, DoorClosed, Loader2, MessageCircle, QrCode, ShieldAlert } from "lucide-react";
import { doorAction } from "@/app/painel/motoboys/actions";
import type { DoorView } from "@/lib/courier/queries-store";
import { VIO_WHY } from "@/lib/courier/rules";
import { cn, whatsappLink } from "@/lib/utils";
import { useAct } from "./act";
import { CourierSheet } from "./sheet";
import { Empty, Notice, pillInk, pillLine, RiderPhoto } from "./ui";

/**
 * Conferir na porta, para o dono e para o atendente: a foto grande e, na primeira vez, as três perguntas da CNH.
 * Sem valor, contrato, CPF ou Pix. `back`: para onde ir depois.
 */
export function DoorCheck({ door, back }: { /** null = desmarcado, encerrado na porta ou já passou */ door: DoorView | null; back: string }) {
  const router = useRouter();
  const [vio, setVio] = useState(false);
  const [doubt, setDoubt] = useState(false);
  /** depois do toque: "yes" = é ele, "no" = dia encerrado */
  const [done, setDone] = useState<"yes" | "no" | null>(null);
  const { run, busy, pending } = useAct();

  // antes do resto: depois deste toque o servidor já não devolve o dia
  if (done === "no")
    return (
      <div className="grid justify-items-center gap-3 rounded-[28px] bg-card px-5 py-10 text-center shadow-float" role="status">
        <ShieldAlert className="size-10 text-coral" aria-hidden />
        <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Dia encerrado</h2>
        <p className="max-w-[320px] text-[14.5px] leading-snug text-fg-2">Não entregue pedidos a esta pessoa. O Vitraa já foi avisado.</p>
        <p className="text-[14px] font-semibold text-coral-deep">
          Perigo agora? <a href="tel:190" className="underline underline-offset-2">Ligue 190</a>.
        </p>
        <button type="button" onClick={() => router.replace(back)} className={cn(pillInk, "mt-2 w-full max-w-[320px]")}>Voltar</button>
      </div>
    );

  if (!door)
    return (
      <Empty icon={<DoorClosed />} title="Esta conferência já acabou" text="O dia foi desmarcado, encerrado ou já passou.">
        <button type="button" onClick={() => router.replace(back)} className={pillInk}>Voltar</button>
      </Empty>
    );

  const { name } = door;
  const wa = whatsappLink(door.phone, `Oi, ${name}! Aqui é da loja. Já está chegando?`);
  const ok = door.ok || done === "yes";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <section className="grid justify-items-center gap-3 rounded-[28px] bg-card px-5 pb-5 pt-6 text-center shadow-float">
        <RiderPhoto name={name} photo={door.photo} size={196} className="ring-4 ring-sunken" />
        <div>
          <h2 className="text-[24px] font-bold leading-tight tracking-[-0.03em] text-ink">{name}</h2>
          {door.cnhName && <p className="mt-0.5 text-[14.5px] font-semibold text-ink">Na CNH: {door.cnhName}</p>}
          <p className="mt-0.5 text-[14px] text-fg-2">{door.when.charAt(0).toUpperCase() + door.when.slice(1)}</p>
        </div>
        {ok && (
          <p role="status" className="inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3.5 py-2 text-[14px] font-semibold text-mint-deep">
            <CheckCircle2 className="size-4" aria-hidden /> Conferido. Ele já aparece em Quem leva.
          </p>
        )}
        {!ok && !door.arrived && <p className="text-[13.5px] text-fg-2">Ele ainda não tocou em Cheguei. Se já está aí, pode conferir.</p>}
      </section>

      {!ok && (door.firstTime || door.newPhoto) && (
        <section aria-labelledby="primeira-vez" className="rounded-[28px] bg-card p-5 shadow-float">
          <h3 id="primeira-vez" className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{door.newPhoto ? "Ele trocou a foto. Confira a CNH de novo." : "Primeira vez aqui: confira 3 coisas"}</h3>
          <ol className="mt-3 grid gap-3">
            {[
              // a foto do perfil é opcional: sem ela, quem mostra o rosto é a CNH original
              door.photo ? <>É a mesma pessoa da foto?</> : <>É a pessoa que você combinou?</>,
              door.cnhName ? <>Peça a CNH original. O nome começa com <b className="font-semibold text-ink">{door.cnhName}</b> e a foto é da pessoa?</> : <>Peça a CNH original. O nome e a foto batem com a pessoa?</>,
              door.plate ? <>A placa é <b className="font-semibold tabular-nums text-ink">{door.plate}</b>?</> : <>Vai com a moto da loja: anote quilometragem, gasolina e danos na saída.</>,
            ].map((text, i) => (
              <li key={i} className="flex items-start gap-3 text-[14.5px] leading-snug text-fg">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[12.5px] font-bold text-on-ink" aria-hidden>{i + 1}</span>
                <span className="pt-0.5">{text}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[13px] leading-snug text-fg-2">Não fique com a CNH e não tire foto dela.</p>
          <div className="mt-3.5 rounded-[20px] bg-sunken px-4 pb-1.5 pt-3.5">
            <p className="flex items-start gap-3">
              <QrCode className="mt-0.5 size-6 shrink-0 text-ink" aria-hidden />
              <span className="min-w-0">
                <b className="block text-[15px] font-semibold leading-tight text-ink">Leia o QR da CNH com o app Vio</b>
                <span className="mt-1 block text-[13px] leading-snug text-fg-2">{VIO_WHY}</span>
              </span>
            </p>
            <label className="mt-1.5 flex min-h-11 cursor-pointer items-center gap-3 border-t border-line text-[14.5px] font-medium text-ink">
              <input type="checkbox" checked={vio} onChange={(e) => setVio(e.target.checked)} className="size-5 accent-[var(--color-ink)]" />
              <span>Li no Vio <span className="font-normal text-fg-2">(não é obrigatório)</span></span>
            </label>
          </div>
        </section>
      )}

      {door.advice && (
        <Notice icon={false}>
          <p>Mande pedido já pago e de valor baixo, um por vez. Deixe dinheiro, maquininha e moto da loja para depois.</p>
          <p className="mt-1.5">O Pix do cliente cai na conta da loja. Confira no banco, não no comprovante.</p>
        </Notice>
      )}

      {!ok && (
        <div className="grid gap-2">
          <button type="button" disabled={pending || !door.canCheck} onClick={() => run("yes", () => doorAction(door.dayId, { same: true, vio }), () => setDone("yes"))} className={cn(pillInk, "h-13! w-full text-[16px]!")}>
            {busy === "yes" ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" />} É ele mesmo
          </button>
          <button type="button" disabled={pending || !door.canCheck} onClick={() => setDoubt(true)} className={cn(pillLine, "w-full")}>
            Não é a mesma pessoa
          </button>
          {!door.canCheck && <p className="text-center text-[13px] text-fg-2">A conferência abre 2 horas antes do horário e vai até o fim dele.</p>}
          {wa && !door.arrived && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-1.5 text-[13.5px] font-semibold text-ink">
              <MessageCircle className="size-4 text-fg-3" /> Falar com {name}
            </a>
          )}
        </div>
      )}
      {ok && <button type="button" onClick={() => router.replace(back)} className={cn(pillInk, "w-full")}>Pronto</button>}

      {doubt && (
        <CourierSheet
          title="Não é a mesma pessoa?"
          text="O dia acaba agora, ninguém recebe endereço de cliente e o Vitraa é avisado."
          onClose={() => setDoubt(false)}
          busy={pending}
          footer={
            <button
              type="button"
              disabled={pending}
              onClick={() => run("no", () => doorAction(door.dayId, { same: false, vio: false }), () => { setDoubt(false); setDone("no"); })}
              className={cn(pillInk, "h-12! w-full bg-coral! text-white!")}
            >
              {busy === "no" && <Loader2 className="size-4 animate-spin" />} Não é ele: encerrar o dia
            </button>
          }
        >
          <p className="text-[14px] leading-snug text-fg">Na dúvida, compare {door.photo ? "com a foto do cadastro e com a CNH" : "o rosto com a foto da CNH original"} antes de encerrar. Isto não se desfaz.</p>
          {door.photo && <div className="mt-4 flex justify-center"><RiderPhoto name={name} photo={door.photo} size={140} /></div>}
        </CourierSheet>
      )}
    </div>
  );
}
