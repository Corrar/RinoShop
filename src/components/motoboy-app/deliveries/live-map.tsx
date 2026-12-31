"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Locate, LocateFixed, Map } from "lucide-react";
import { ActSheet, MainButton } from "@/components/motoboy/sheets";
import { softButton } from "@/components/motoboy/ui";
import { useLocalStore } from "@/components/site/cart/local-store";
import type { Point } from "@/lib/distance";
import { missingNumber } from "@/lib/maps-route";
import type { Delivery } from "@/lib/staff";
import { cn } from "@/lib/utils";
import type { RiderPin } from "../rider-map";
import { aimed, placeOf, toStore, type Focus } from "./board";
import { CHECKING, riderLocator, toldStore, usable, type LocatorState } from "./locator";
import { pill } from "./map-top";
import { NavMap, type Stop } from "../nav/nav-map";
import { tripFor, wayText, type Leg, type Router } from "./route";
import { legsText } from "./route-words";

/* O mapa com a rota do pedido escolhido e a posição da pessoa. Fica separado da lista: o GPS avisa a cada segundo, e os
   cartões (com o código meio digitado) não precisam se desenhar de novo por isso. */

const RIGHT = 56;

export const ISSUE: Record<NonNullable<LocatorState["issue"]>, string> = {
  denied: "O celular não deixou usar a localização. Para liberar, abra as permissões deste site no navegador e permita Localização.",
  unsupported: "Este aparelho não informa a localização. O resto do app funciona igual.",
  no_gps: "O celular ainda não achou onde você está. Confira se a localização está ligada.",
  rough: "A localização está imprecisa. Ligue o “Local exato” ou vá para um lugar aberto.",
};

export function LiveMap({ still, router, ways, focus, pins, ride, center, top, bottom, children }: { /** não procura a posição */ still?: boolean; router: Router; /** a rota está ligada no servidor */ ways: boolean; focus: Focus | null; pins: RiderPin[]; /** navegando: os pontos, com o destino de agora marcado; null = na lista */ ride: Stop[] | null; center: Point; top: number; bottom: number; children: (button: ReactNode) => ReactNode }) {
  const locator = riderLocator;
  const told = useLocalStore(toldStore);
  const raw = useSyncExternalStore(locator.subscribe, locator.get, () => CHECKING);
  const me = usable(raw, ways, told);
  useEffect(() => (still ? undefined : locator.open()), [locator, still]);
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

  const [id, status, offer] = [focus?.d.id, focus?.d.status, Boolean(focus?.offer)];
  const fail = focus?.d.fail ?? null;
  const [reason, state] = [fail?.reason, fail?.state];
  useEffect(() => router.want(ways && id && status ? tripFor({ id, status, fail: reason && state ? { reason, state, note: null } : null }, offer, me) : null, ways && id && offer && me.fix ? { orderId: id, leg: "store", from: me.fix } : null), [router, ways, id, status, reason, state, offer, me]);

  const route = useSyncExternalStore(router.subscribe, () => (id ? router.route(id) : null), () => null);
  const before = useSyncExternalStore(router.subscribe, () => (id && offer ? router.before(id) : null), () => null);
  const leg = focus && router.leg(focus.d.id);
  // saiu da loja: sem rota, ela também não importa mais
  const goingOut = status === "READY" && !offer && me.fix !== null && pins.some((p) => p.kind !== "store");
  // com rota, a casa (ou a loja) fica na ponta da linha
  const end: RiderPin | null = !route || !focus ? null : toStore(leg) ? { id: `loja-${focus.store.slug}`, kind: "store", label: focus.store.name, ...route.to } : { id: focus.d.id, kind: "door", label: "Entrega", n: pins.find((p) => p.id === focus.d.id)?.n, ...route.to };
  // saindo de onde a pessoa está, só o destino: os outros pontos afastariam o mapa do caminho
  const shown = !end ? (goingOut ? pins.filter((p) => p.kind !== "store") : pins) : leg?.endsWith("me") ? [end] : [...pins.filter((p) => p.id !== end.id), end];

  const stops: Stop[] = ride ? aimed(ride, route?.to ?? null, leg) : shown.map(({ id, kind, label, n, lat, lng }) => ({ id, kind: kind === "store" ? "store" : "door", label, n, lat, lng }));
  const target = focus ? placeOf(focus).kind : null;
  const button = (wide: boolean) => (
    <PositionButton
      wide={wide}
      me={me}
      ways={ways}
      onOn={() => {
        // só quem leu a frase da Geoapify fica com ela aceita
        if (ways) toldStore.set(true);
        locator.turnOn();
      }}
      onOff={locator.turnOff}
    />
  );

  return (
    <>
      <NavMap
        mode={ride ? "nav" : offer ? "offer" : "idle"}
        route={route}
        before={before}
        me={me.fix}
        stops={stops}
        target={target}
        center={center}
        top={ride ? 0 : top}
        bottom={bottom}
        // a coluna do sino e do botão de posição
        right={RIGHT}
        controls={me.fix ? button(false) : undefined}
        onOffRoute={router.lost}
        onLeft={router.left}
        className="size-full"
      />
      {!ride && children(button(false))}
      {ride && !me.fix && <div className="pointer-events-none absolute inset-x-0 top-[calc(12px+env(safe-area-inset-top))] z-10 flex justify-center px-3">{button(true)}</div>}
    </>
  );
}

/** `wide`: navegando sem posição, o convite para ligar, com o texto */
function PositionButton({ me, ways, wide = false, onOn, onOff }: { me: LocatorState; wide?: boolean; ways: boolean; onOn: () => void; onOff: () => void }) {
  const [open, setOpen] = useState(false);
  const on = me.status === "on" || me.status === "finding";
  const close = () => setOpen(false);
  const Icon = me.fix ? LocateFixed : Locate;
  return (
    <>
      <button type="button" aria-label={wide ? undefined : `Botão de posição: ${on ? "ligado" : "desligado"}`} onClick={() => setOpen(true)} className={cn(pill, "relative justify-center", wide ? "h-auto! bg-card shadow-float min-h-12 gap-2 px-5 py-2 text-[15px] font-semibold" : "glass w-11")}>
        <Icon className={cn("size-[19px] shrink-0", on && "text-mint")} aria-hidden />
        {wide && (me.issue ? "Sem a sua posição. Ver por quê" : on ? "Procurando onde você está…" : "Ligar minha posição")}
        {me.issue && !wide && <span aria-hidden className="absolute right-2.5 top-2.5 size-2.5 rounded-full border-2 border-card bg-coral" />}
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
        <p className="text-[14.5px] leading-snug text-fg">{positionText(ways)}</p>
        <p className="text-[13.5px] leading-snug text-fg-2">O cliente e a loja não veem nada por aqui. Isso é outro botão, no cartão da entrega: “Mostrar onde estou ao cliente”. Com a tela apagada, a posição para.</p>
      </ActSheet>
    </>
  );
}

/** O que a pessoa lê antes de ligar. Sem a rota ligada, a posição não sai do aparelho */
export const positionText = (ways: boolean) => (ways ? "Mostra onde você está e o caminho. Só você vê. Para traçar a rota, sua posição vai à Geoapify, sem o seu nome." : "Mostra onde você está no mapa. Só você vê.");

const LEG: Record<Leg, string> = { "store:me": "Até a loja", "store:shop": "Até a loja", "door:me": "Até o cliente", "door:shop": "Da loja até o cliente", "back:me": "De volta à loja", "back:shop": "De volta à loja" };
/** metros que faltam para quem navega; só o caminho da própria pessoa conta */
export function useLeft(router: Router, id: string | null): number | null {
  return useSyncExternalStore(router.subscribe, () => (id && router.leg(id)?.endsWith("me") ? router.meters(id) : null), () => null);
}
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
  const before = useSyncExternalStore(router.subscribe, () => router.metersBefore(d.id), () => null);
  const legs = legsText(before, meters);
  const text = wayText(meters, d.ask?.km ?? null);
  return (
    <>
      {legs ? (
        <ul className="mt-1.5 grid gap-0.5 text-[14px] leading-snug text-fg-2">
          {legs.map(([far, where], i) => (
            // as cores são as das duas linhas do mapa
            <li key={where} className="flex items-center gap-2">
              <span aria-hidden className={cn("h-1 w-4 rounded-full", i ? "bg-coral" : "bg-ink")} />
              <span>
                <b className="font-semibold text-ink">{far}</b> {where}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        text && <p className="mt-1 text-[14px] text-fg-2">{text}</p>
      )}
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
