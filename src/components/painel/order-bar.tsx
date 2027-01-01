"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Bell, BellOff, BellRing, Pause, Play, Printer, Volume2, VolumeX } from "lucide-react";
import { useLocalStore } from "@/components/site/cart/local-store";
import { cn } from "@/lib/utils";
import { titleOf, type BoardWords } from "./order-words";
import { usePrinter } from "./printer/device";
import { printerStores } from "./printer/state";

/* Barra do quadro: a loja recebe ou não, e os três ajustes deste aparelho. O que está certo fica quieto */

const ROUND = "relative grid size-11 shrink-0 place-items-center rounded-full transition-[background-color,transform] active:scale-95 disabled:opacity-50 [&_svg]:size-5";
/** com problema a resolver, o botão ganha fundo e ponto: a cor sozinha não conta */
const tone = (alert: boolean) => (alert ? "bg-amber-soft text-amber-deep" : "text-fg-2 hover:bg-hover hover:text-ink");
const Dot = () => <span aria-hidden className="absolute right-1.5 top-1.5 size-2.5 rounded-full border-2 border-bg bg-coral" />;

type IconProps = { label: string; alert?: boolean; children: ReactNode; onClick: () => void; disabled?: boolean; pressed?: boolean; expanded?: boolean };
const BarIcon = ({ label, alert = false, children, onClick, disabled, pressed, expanded }: IconProps) => (
  <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} aria-pressed={pressed} aria-expanded={expanded} className={cn(ROUND, tone(alert))}>
    {children}
    {alert && <Dot />}
  </button>
);

/** A impressora deste aparelho: `used` = já foi configurada aqui; `bad` = a automática está ligada e não vai sair papel */
export function usePaper(slug: string) {
  const auto = useLocalStore(printerStores(slug).auto);
  const { state, alone, queued } = usePrinter();
  const bad = auto.on && (state === "lost" || state === "error" || state === "none" || !alone || Boolean(queued));
  const label = state === "none" ? "Conectar impressora" : bad ? "Impressora com problema: ver" : state === "printing" ? "Imprimindo" : auto.on ? "Impressora: imprime sozinha" : "Impressora ligada";
  return { used: state !== "none" || auto.on, bad, label };
}

export type NotifyState = "hidden" | "ask" | "denied" | "ios" | "on";
const NOTIFY: Record<Exclude<NotifyState, "hidden">, { label: string; icon: ReactNode }> = {
  ask: { label: "Ativar avisos de pedido", icon: <Bell /> },
  ios: { label: "Ativar avisos de pedido: ver como no iPhone", icon: <Bell /> },
  denied: { label: "Avisos bloqueados: ver como liberar", icon: <BellOff /> },
  on: { label: "Avisos ligados. Mandar um teste", icon: <BellRing /> },
};

export function OrderBar({
  live,
  words,
  accepting,
  resume,
  toggling,
  onToggle,
  sound,
  blocked,
  onSound,
  notify,
  helping,
  testing,
  onNotify,
  printer,
  offline,
}: {
  accepting: boolean;
  /** "volta às 14:40", na pausa com hora marcada */
  resume: string | null;
  /** fora do ar não recebe nada: a chave só diria o contrário do aviso */
  live: boolean;
  words: Pick<BoardWords, "one" | "female">;
  toggling: boolean;
  onToggle: () => void;
  sound: boolean;
  /** ligado, mas o navegador só toca depois de um toque na página */
  blocked: boolean;
  onSound: () => void;
  notify: NotifyState;
  /** o passo a passo dos avisos está aberto */
  helping: boolean;
  testing: boolean;
  onNotify: () => void;
  /** null = a loja não usa papel e nunca ligou uma impressora */
  printer: { href: string; label: string; bad: boolean } | null;
  offline: boolean;
}) {
  return (
    <div className="grid gap-2">
      <div role="group" aria-label="Situação e avisos" className="flex min-w-0 items-center justify-end gap-1">
        {live && (
          <button
            type="button"
            onClick={onToggle}
            disabled={toggling}
            aria-label={accepting ? `Recebendo ${words.one}s. Pausar` : `${titleOf(words)} ${words.female ? "pausadas" : "pausados"}${resume ? `, ${resume}` : ""}. Retomar`}
            className={cn(
              "mr-auto inline-flex h-11 min-w-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[14px] font-semibold transition-[background-color,opacity,transform] active:scale-[.98] disabled:opacity-50",
              accepting ? "bg-card text-ink shadow-float hover:bg-hover" : "bg-ink text-on-ink hover:opacity-90",
            )}
          >
            {accepting ? (
              <>
                <span className="live-pulse shrink-0" aria-hidden />
                {/* a palavra que não cabe inteira desce para a linha escondida, em vez de ficar cortada */}
                <span className="flex h-5 min-w-0 flex-wrap gap-x-1 overflow-hidden leading-5"><span>Recebendo</span> <span>{words.one}s</span></span>
                <Pause className="size-4 shrink-0 text-fg-3" aria-hidden />
              </>
            ) : (
              <>
                <Play className="size-4 shrink-0" aria-hidden /> <span className="truncate">Pausado{resume ? `, ${resume}` : ""}</span>
              </>
            )}
          </button>
        )}
        <BarIcon
          label={sound && blocked ? "Som travado: tocar para liberar" : sound ? "Som ligado. Desligar" : "Som desligado. Ligar"}
          alert={sound && blocked}
          pressed={sound && !blocked}
          onClick={onSound}
        >
          {sound && !blocked ? <Volume2 /> : <VolumeX />}
        </BarIcon>
        {notify !== "hidden" && (
          <BarIcon label={NOTIFY[notify].label} alert={notify !== "on"} expanded={notify === "denied" || notify === "ios" ? helping : undefined} disabled={testing} onClick={onNotify}>
            {NOTIFY[notify].icon}
          </BarIcon>
        )}
        {printer && (
          <Link href={printer.href} aria-label={printer.label} title={printer.label} className={cn(ROUND, tone(printer.bad))}>
            <Printer aria-hidden />
            {printer.bad && <Dot />}
          </Link>
        )}
      </div>
      {offline && (
        <p role="status" className="flex items-center gap-2 px-1 text-[13.5px] font-medium text-danger">
          <span className="size-2 rounded-full bg-danger" aria-hidden /> Sem conexão. Tentando de novo…
        </p>
      )}
    </div>
  );
}
