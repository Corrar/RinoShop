"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { MapPin, MapPinOff } from "lucide-react";
import { ActSheet, MainButton } from "@/components/motoboy/sheets";
import { softButton } from "@/components/motoboy/ui";
import { useLocalStore } from "@/components/site/cart/local-store";
import { cn } from "@/lib/utils";
import { acceptStore, choiceStore, rememberClient, toldStore } from "./accept-store";
import { riderLocator, type Locator } from "./deliveries/locator";
import { sharer } from "./share";
import { OFF, type ShareState } from "./use-position";

/* A posição de quem navega: uma pergunta só, no primeiro "Navegar", e a faixa que fica à vista enquanto o cliente vê. */

type Switches = Pick<Locator, "turnOn" | "turnOff">;

/** "ask": nunca respondeu; "on": aceitou, liga sozinho; "nothing": recusou ou desligou, não insiste */
export function navigateStep(ways: boolean): "ask" | "on" | "nothing" {
  if (!acceptStore.get().asked) return "ask";
  return choiceStore.get() && (toldStore.get() || !ways) ? "on" : "nothing";
}

export function answerAccept(locator: Switches, ways: boolean, { map, client }: { map: boolean; client: boolean }) {
  acceptStore.set({ asked: true, client: map && client });
  if (!map) return locator.turnOff();
  // só quem leu a frase da Geoapify fica com ela aceita
  if (ways) toldStore.set(true);
  locator.turnOn();
}

/** O que a pessoa lê antes de responder */
export function AcceptText({ ways, client, onClient }: { ways: boolean; client: boolean; onClient: (on: boolean) => void }) {
  const id = useId();
  return (
    <>
      <p className="text-[14.5px] leading-snug text-fg">
        Mostra onde você está no mapa{ways && " e o caminho até a loja e o cliente. Para traçar a rota, sua posição vai à Geoapify, sem o seu nome"}.
      </p>
      <button type="button" role="switch" aria-checked={client} aria-describedby={id} onClick={() => onClient(!client)} className="flex min-h-14 w-full items-center gap-3 rounded-[16px] bg-sunken px-4 py-3 text-left text-[15px] font-semibold leading-snug text-ink">
        <span className="min-w-0 flex-1">Mostrar também ao cliente</span>
        <span aria-hidden className={cn("vd-trilho relative h-7 w-12 shrink-0 rounded-full transition-colors", client ? "bg-mint" : "bg-line-2")}>
          <span className={cn("vd-bola absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-key transition-transform", client && "translate-x-5")} />
        </span>
      </button>
      <p id={id} className="text-[13.5px] leading-snug text-fg-2">
        É opcional. Liga quando você sai para entregar e se apaga no fim. Só o cliente do pedido e a loja veem, e só com esta tela aberta.
      </p>
      <p className="text-[13.5px] leading-snug text-fg-2">A escolha fica neste celular para as próximas entregas, e dá para mudar quando quiser. O celular vai pedir a sua permissão.</p>
    </>
  );
}

/** O toque em "Navegar": pergunta na primeira vez; nas outras, liga a posição de quem aceitou */
export function useNavigateAsk(ways: boolean) {
  const [open, setOpen] = useState(false);
  const [client, setClient] = useState(false);
  const answer = (map: boolean) => {
    answerAccept(riderLocator, ways, { map, client });
    setOpen(false);
  };
  return {
    navigate() {
      const step = navigateStep(ways);
      if (step === "on") riderLocator.turnOn();
      if (step !== "ask") return;
      setClient(acceptStore.get().client === true);
      setOpen(true);
    },
    sheet: (
      <ActSheet
        open={open}
        onClose={() => answer(false)}
        busy={false}
        title="Usar sua posição?"
        foot={
          <>
            <MainButton busy={false} onClick={() => answer(true)}>
              Usar minha posição
            </MainButton>
            <button type="button" onClick={() => answer(false)} className={cn(softButton, "min-h-12! w-full")}>
              Agora não
            </button>
          </>
        }
      >
        <AcceptText ways={ways} client={client} onClient={setClient} />
      </ActSheet>
    ),
  };
}

/** O que a faixa diz; null = não há nada ligado */
export function barOf(s: ShareState): { orderId: string; text: string; /** null = já desligado aqui, sem o que tocar */ on: boolean | null } | null {
  if (s.unsaved && !s.orderId) return { orderId: s.unsaved, text: "Desligado. Falta internet para apagar a última posição", on: null };
  if (s.waiting && !s.orderId) return { orderId: s.waiting, text: "O envio ao cliente está parado", on: false };
  if (!s.orderId) return null;
  const kind = s.issue?.orderId === s.orderId ? s.issue.kind : null;
  if (kind === "offline") return { orderId: s.orderId, text: s.sentAt ? "Sem internet. O cliente vê a última posição" : "Sem internet para mostrar ao cliente", on: true };
  if (kind) return { orderId: s.orderId, text: s.sentAt ? "GPS sem sinal. O cliente vê a última posição" : "O GPS ainda não achou você", on: true };
  return { orderId: s.orderId, text: s.sentAt ? "O cliente vê onde você está" : "Procurando onde você está…", on: true };
}

/** A faixa está na tela? */
export const useShareBar = () => useSyncExternalStore(sharer.subscribe, () => barOf(sharer.get()) !== null, () => false);

/** `going`: a entrega para onde a pessoa navega agora; null = na lista. Só liga sozinho depois da coleta */
export function ShareBar({ going, onChanged, className }: { going: { id: string; status: string; sharing: boolean } | null; onChanged: () => Promise<void>; className?: string }) {
  const share = useSyncExternalStore(sharer.subscribe, sharer.get, () => OFF);
  const { client } = useLocalStore(acceptStore);
  // o mapa acabou de conseguir a permissão: vale também aqui
  const located = useSyncExternalStore(riderLocator.subscribe, () => riderLocator.get().status === "on", () => false);
  const id = going?.status === "READY" && client ? going.id : null;
  const onServer = Boolean(going?.sharing);
  useEffect(() => {
    if (!id) return;
    void sharer.auto(id, onServer);
    return () => sharer.calm(id);
  }, [id, onServer, located]);

  const bar = barOf(share);
  if (!bar) return null;
  const off = async () => {
    rememberClient(false);
    await sharer.turnOff(bar.orderId);
    await onChanged().catch(() => {});
  };
  const Icon = bar.on ? MapPin : MapPinOff;
  return (
    <div className={cn("flex min-h-12 items-center gap-2 rounded-[24px] bg-mint-soft py-0.5 pl-4 pr-1 text-mint-deep", className)}>
      <Icon className="size-[18px] shrink-0" aria-hidden />
      <p role="status" className="min-w-0 flex-1 py-1 text-[14px] font-semibold leading-tight">
        {bar.text}
      </p>
      {bar.on !== null && (
        <button type="button" onClick={bar.on ? off : () => sharer.turnOn(bar.orderId, true)} className="min-h-11 shrink-0 rounded-full px-3 text-[14px] font-semibold underline underline-offset-4">
          {bar.on ? "Desligar" : "Ligar"}
          <span className="sr-only"> a posição para o cliente</span>
        </button>
      )}
    </div>
  );
}
