"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, MapPin, Navigation } from "lucide-react";
import { arrivingAction } from "@/app/motoboy/track-actions";
import { inkButton, softButton, textButton } from "@/components/motoboy/ui";
import { runAction } from "@/lib/safe-action";
import type { DeliveryTrack } from "@/lib/track-text";
import { cn } from "@/lib/utils";
import { acceptStore, rememberClient } from "./accept-store";
import { sharer } from "./share";
import { usePosition, type IssueKind } from "./use-position";

/* "Estou chegando" e a posição, no cartão da entrega a caminho. Os dois são opcionais: a entrega anda igual sem eles. */

const ISSUE: Record<IssueKind, string> = {
  denied: "O celular não deixou usar a localização. Para liberar, abra as permissões deste site no navegador e permita Localização. Se preferir, siga sem isso.",
  unsupported: "Este aparelho não informa a localização. A entrega funciona igual sem isso.",
  no_gps: "O celular ainda não achou onde você está. Confira se a localização está ligada; ele continua tentando.",
  rough: "A localização está imprecisa demais para enviar. Ligue o “Local exato” ou vá para um lugar aberto; ele continua tentando.",
  offline: "Sem internet agora. A posição volta a ir quando a conexão voltar.",
  refused: "A posição parou de ser enviada neste pedido.",
};

const clock = (ms: number) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** O que a pessoa lê antes de o celular pedir a permissão */
export function ShareAsk({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <div className="grid gap-2.5">
      <p>Só o cliente deste pedido e a loja veem, só até a entrega e só com esta tela aberta. Para traçar o caminho, sua posição também pode ir à Geoapify, sem o seu nome. É opcional e dá para desligar quando quiser. A escolha fica neste celular para as próximas entregas: a posição liga sozinha quando você navega até o cliente. O celular vai pedir a sua permissão.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onYes} className={inkButton}>Mostrar</button>
        <button type="button" onClick={onNo} className={softButton}>Agora não</button>
      </div>
    </div>
  );
}

export function TrackControls({ orderId, track, onChanged }: { orderId: string; track: DeliveryTrack; onChanged: () => Promise<void> }) {
  // vale até a próxima lista: "Não consegui entregar" desfaz este aviso no servidor
  const [told, setTold] = useState<DeliveryTrack | null>(null);
  const [telling, setTelling] = useState(false);
  const [asking, setAsking] = useState(false);
  const [stopping, setStopping] = useState(false);
  const share = usePosition(sharer, orderId, track.sharing);
  const mine = share.orderId === orderId;
  const on = mine || (track.sharing && !share.orderId && !sharer.ended(orderId));
  const paused = on && !mine && share.waiting === orderId;
  const issue = share.issue?.orderId === orderId ? share.issue : null;

  // a lista do servidor precisa saber que ligou, ou que ele recusou
  const reload = useRef(onChanged);
  useEffect(() => {
    reload.current = onChanged;
  });
  const news = mine && share.live ? "ligou" : issue?.kind === "refused" ? "recusou" : null;
  useEffect(() => {
    if (news) void reload.current().catch(() => {});
  }, [news]);

  async function arriving() {
    if (telling) return;
    setTelling(true);
    const r = await runAction(async () => {
      const a = await arrivingAction({ orderId });
      return a.ok ? { ...a, message: "" } : a; // o cartão já conta que deu certo
    });
    if (r?.ok) setTold(track);
    setTelling(false);
    if (r?.ok) await onChanged().catch(() => {});
  }

  async function toggle() {
    if (!on) {
      // já leu o que isto faz, aqui ou no primeiro "Navegar"
      if (acceptStore.get().client === null) return setAsking(!asking);
      rememberClient(true);
      return sharer.turnOn(orderId, track.sharing);
    }
    setAsking(false);
    rememberClient(false);
    setStopping(true);
    await sharer.turnOff(orderId);
    await onChanged().catch(() => {});
    setStopping(false);
  }

  function accept() {
    rememberClient(true);
    setAsking(false);
    sharer.turnOn(orderId, track.sharing);
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1 border-t border-line pt-3">
      {track.arriving || told === track ? (
        <p role="status" className="flex min-h-11 items-center gap-2 text-[14px] font-semibold leading-snug text-mint-deep">
          <Check className="size-[18px] shrink-0" aria-hidden /> O cliente sabe que você está chegando
        </p>
      ) : (
        <button
          type="button"
          onClick={arriving}
          disabled={telling}
          className="press inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-sunken px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-raised disabled:opacity-60 [&_svg]:size-[17px]"
        >
          {telling ? <Loader2 className="animate-spin" aria-hidden /> : <Navigation aria-hidden />} Estou chegando
        </button>
      )}

      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={`posicao-${orderId}`}
        onClick={toggle}
        disabled={stopping}
        className="flex min-h-11 w-full items-center gap-2.5 text-left text-[14px] font-semibold leading-snug text-ink"
      >
        <MapPin className="size-[18px] shrink-0 text-fg-2" aria-hidden />
        <span className="min-w-0 flex-1">Mostrar onde estou ao cliente</span>
        <span aria-hidden className={cn("vd-trilho relative h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-mint" : "bg-line-2")}>
          <span className={cn("vd-bola absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-key transition-transform", on && "translate-x-5")} />
        </span>
      </button>

      <div id={`posicao-${orderId}`} className="grid gap-1.5 text-[12.5px] leading-snug text-fg-2">
        {share.unsaved === orderId ? (
          <p role="alert" className="font-medium text-amber-deep">
            Este celular parou de enviar, mas não deu para avisar o Vitraa. O cliente ainda pode ver a última posição. Tentamos de novo quando a internet voltar.
          </p>
        ) : on ? (
          <>
            {paused ? (
              <p>
                A posição está parada.{" "}
                <button type="button" onClick={() => sharer.turnOn(orderId, true)} className={textButton}>
                  Continuar enviando
                </button>
              </p>
            ) : (
              !issue && <p className="font-medium text-ink">{share.sentAt ? `O cliente vê onde você está. Último envio às ${clock(share.sentAt)}.` : "Procurando onde você está…"}</p>
            )}
            <p>Com a tela apagada ou no Google Maps, a posição para de atualizar: o cliente vê a última, com a hora, por até 15 minutos. Ao voltar aqui, ela atualiza. Desligou, ela não liga sozinha nas próximas entregas.</p>
          </>
        ) : asking ? (
          <ShareAsk onYes={accept} onNo={() => setAsking(false)} />
        ) : (
          <p>Opcional. Só até a entrega.</p>
        )}
        {issue && (
          <p role="status" className="font-medium text-amber-deep">
            {issue.text || ISSUE[issue.kind]}
          </p>
        )}
      </div>
    </div>
  );
}
