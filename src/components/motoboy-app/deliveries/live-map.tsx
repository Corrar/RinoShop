"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Locate, LocateFixed, Map } from "lucide-react";
import { ActSheet, MainButton } from "@/components/motoboy/sheets";
import { softButton } from "@/components/motoboy/ui";
import { useLocalStore } from "@/components/site/cart/local-store";
import type { Point } from "@/lib/distance";
import { missingNumber } from "@/lib/maps-route";
import type { Delivery } from "@/lib/staff";
import { cn } from "@/lib/utils";
import { RiderMap, type RiderPin } from "../rider-map";
import type { Focus } from "./board";
import { browserLocator, CHECKING, toldStore, usable, type Engine, type LocatorState } from "./locator";
import { pill } from "./map-top";
import { tripFor, wayText, type Leg, type Router } from "./route";

/* O mapa com a rota do pedido escolhido e a posição da pessoa. Fica separado da lista: o GPS avisa a cada segundo, e os
   cartões (com o código meio digitado) não precisam se desenhar de novo por isso. */

const RIDER = { rider: true } as const;
const RIGHT = 56;

const ISSUE: Record<NonNullable<LocatorState["issue"]>, string> = {
  denied: "O celular não deixou usar a localização. Para liberar, abra as permissões deste site no navegador e permita Localização.",
  unsupported: "Este aparelho não informa a localização. O resto do app funciona igual.",
  no_gps: "O celular ainda não achou onde você está. Confira se a localização está ligada.",
  rough: "A localização está imprecisa. Ligue o “Local exato” ou vá para um lugar aberto.",
};

export function LiveMap({ router, focus, pins, center, top, bottom, children }: { router: Router; focus: Focus | null; pins: RiderPin[]; center: Point; top: number; bottom: number; children: (button: ReactNode) => ReactNode }) {
  const [locator] = useState(browserLocator);
  const [engine, setEngine] = useState<Engine>(null);
  const told = useLocalStore(toldStore);
  const raw = useSyncExternalStore(locator.subscribe, locator.get, () => CHECKING);
  const me = usable(raw, engine, told);
  useEffect(() => locator.open(), [locator]);
  useEffect(() => {
    const wake = () => router.wake();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      router.pause();
    };
  }, [router]);

  const onEngine = useCallback(
    (e: "google" | "osm") => {
      setEngine(e);
      router.engine(e === "google");
    },
    [router],
  );

  const [id, status, offer] = [focus?.d.id, focus?.d.status, Boolean(focus?.offer)];
  useEffect(() => router.want(id && status ? tripFor({ id, status }, offer, me) : null), [router, id, status, offer, me]);

  const route = useSyncExternalStore(router.subscribe, () => (id ? router.route(id) : null), () => null);
  const leg = focus && router.leg(focus.d.id);
  // com rota, a casa (ou a loja) fica na ponta da linha
  const end: RiderPin | null = !route || !focus ? null : leg?.startsWith("store") ? { id: `loja-${focus.store.slug}`, kind: "store", label: "Coleta", ...route.to } : { id: focus.d.id, kind: "door", label: "Entrega", ...route.to };
  // saindo de onde a pessoa está, só o destino: os outros pontos afastariam o mapa do caminho
  const shown = !end ? pins : leg?.endsWith("me") ? [end] : [...pins.filter((p) => p.id !== end.id), end];

  return (
    <>
      <RiderMap
        pins={shown}
        center={center}
        top={top}
        bottom={bottom}
        // a coluna do sino e do botão de posição
        right={RIGHT}
        className="size-full"
        route={route}
        me={me.fix}
        // no pedido novo a linha não é o caminho da pessoa
        follow={!offer}
        mapFor={RIDER}
        onEngine={onEngine}
        onOffRoute={router.lost}
        onLeft={router.left}
      />
      {children(
        <PositionButton
          me={me}
          google={engine !== "osm"}
          onOn={() => {
            // só quem leu a frase do Google fica com ela aceita
            if (engine !== "osm") toldStore.set(true);
            locator.turnOn();
          }}
          onOff={locator.turnOff}
        />,
      )}
    </>
  );
}

function PositionButton({ me, google, onOn, onOff }: { me: LocatorState; google: boolean; onOn: () => void; onOff: () => void }) {
  const [open, setOpen] = useState(false);
  const on = me.status === "on" || me.status === "finding";
  const close = () => setOpen(false);
  const Icon = me.fix ? LocateFixed : Locate;
  return (
    <>
      <button type="button" aria-label={`Botão de posição: ${on ? "ligado" : "desligado"}`} onClick={() => setOpen(true)} className={cn(pill, "relative w-11 justify-center")}>
        <Icon className={cn("size-[19px]", on && "text-mint")} />
        {me.issue && <span aria-hidden className="absolute right-2.5 top-2.5 size-2.5 rounded-full border-2 border-card bg-coral" />}
      </button>
      <ActSheet
        open={open}
        onClose={close}
        busy={false}
        title="Sua posição no mapa"
        foot={
          on ? (
            <>
              <MainButton busy={false} onClick={close}>
                Fechar
              </MainButton>
              <button type="button" onClick={onOff} className={cn(softButton, "min-h-12! w-full")}>
                Desligar
              </button>
            </>
          ) : (
            <>
              <MainButton
                busy={false}
                onClick={() => {
                  onOn();
                  close();
                }}
              >
                Usar minha posição
              </MainButton>
              <button type="button" onClick={close} className={cn(softButton, "min-h-12! w-full")}>
                Agora não
              </button>
            </>
          )
        }
      >
        {me.issue && (
          <p role="status" className="text-[14px] font-medium leading-snug text-amber-deep">
            {ISSUE[me.issue]}
          </p>
        )}
        <p className="text-[14.5px] leading-snug text-fg">{positionText(google)}</p>
        <p className="text-[13.5px] leading-snug text-fg-2">O cliente e a loja não veem nada por aqui. Isso é outro botão, no cartão da entrega: “Mostrar onde estou ao cliente”. Com a tela apagada, a posição para.</p>
      </ActSheet>
    </>
  );
}

/** O que a pessoa lê antes de ligar. Sem o Google, nada sai do aparelho e não há caminho traçado */
const positionText = (google: boolean) => (google ? "Mostra onde você está e o caminho. Só você vê. Para traçar a rota, sua posição vai ao Google, sem o seu nome." : "Mostra onde você está no mapa. Só você vê.");

const LEG: Record<Leg, string> = { "store:me": "Até a loja", "store:shop": "Até a loja", "door:me": "Até o cliente", "door:shop": "Da loja até o cliente" };
const STREET_ONLY = "O mapa achou só a rua. Confirme o número.";

/** A distância e, quando o mapa achou só a rua do cliente, o aviso */
function useWay(router: Router, id: string) {
  const meters = useSyncExternalStore(router.subscribe, () => router.meters(id), () => null);
  const leg = useSyncExternalStore(router.subscribe, () => router.leg(id), () => null);
  const vague = useSyncExternalStore(router.subscribe, () => router.route(id)?.exact === false, () => false);
  return { meters, leg, vague: vague && Boolean(leg?.startsWith("door")) };
}

/** Dentro do pedido novo: sem rota, a linha reta de sempre */
export function OfferWay({ router, d }: { router: Router; d: Delivery }) {
  const { meters, vague } = useWay(router, d.id);
  const text = wayText(meters, d.ask?.km ?? null);
  return (
    <>
      {text && <p className="mt-1 text-[14px] text-fg-2">{text}</p>}
      {vague && <p className="mt-1 text-[13px] font-medium leading-snug text-amber-deep">{STREET_ONLY}</p>}
    </>
  );
}

/** Junto do cartão: a distância do que está no mapa, ou o botão para trazer este pedido para o mapa */
export function CardWay({ router, d, active, offer, onShow }: { router: Router; d: Delivery; active: boolean; offer: boolean; onShow: () => void }) {
  const { meters, leg, vague } = useWay(router, d.id);
  const text = active && !offer && leg ? wayText(meters, null) : null;
  if (active && !text) return null;
  return (
    <div className={cn("px-1 text-[14px] leading-snug text-fg-2", !offer && "mb-1")}>
      {text && (
        <p>
          {LEG[leg!]}: <b className="font-semibold text-ink">{text}</b>
        </p>
      )}
      {text && vague && !missingNumber(d.address) && <p className="text-[13px] font-medium text-amber-deep">{STREET_ONLY}</p>}
      {!active && (
        <button type="button" onClick={onShow} className="flex min-h-11 items-center gap-1.5 font-semibold text-ink">
          <Map className="size-4" aria-hidden /> Ver no mapa
        </button>
      )}
    </div>
  );
}
