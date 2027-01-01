"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Banknote, Bike, ChevronDown, DoorOpen, Motorbike, Navigation, Route, Store } from "lucide-react";
import { arrivedAtStoreAction } from "@/app/motoboy/offer-actions";
import { advanceDeliveryAction } from "@/app/equipe/actions";
import { DeliveryCard, PushCard } from "@/components/equipe/delivery-list";
import { isReturning, useFailNews } from "@/components/equipe/fail-state";
import { DayCard } from "@/components/motoboy/day-card";
import { Empty, inkButton, Note, softButton } from "@/components/motoboy/ui";
import { WhatsAppIcon } from "@/components/site/icons";
import { InstallRider } from "@/components/motoboy-app/shell/install";
import { ShareBar, useNavigateAsk, useShareBar } from "@/components/motoboy-app/ride-position";
import { EmergencyButton } from "@/components/motoboy-app/help/emergency";
import { list, Row } from "@/components/motoboy-app/profile/rows";
import { startLive } from "@/components/site/quote/quote-live";
import { useLocalStore } from "@/components/site/cart/local-store";
import { toast } from "@/components/ui/toast";
import { orderNumber } from "@/lib/constants";
import type { RiderBoard, RiderDay } from "@/lib/courier/app-deliveries";
import { money } from "@/lib/format";
import { runAction } from "@/lib/safe-action";
import { takeUrlParam } from "@/lib/url-param";
import { cn, mapsLink, whatsappLink } from "@/lib/utils";
import { doneOf, emptyOf, flatten, focusOf, moveStop, nearOrder, numbersOf, offersOf, pinsOf, placeOf, stepOf, stopsOf, summary } from "./board";
import { TroubleCard } from "./trouble-card";
import { BreakCard } from "./break-card";
import { readBoard } from "./live";
import { CardWay, LiveMap, OfferWay, useLeft } from "./live-map";
import { MapTop } from "./map-top";
import { OfferCard } from "./offer-card";
import { orderStore } from "./order-store";
import { tile } from "./tile";
import { StopRow } from "./stop-row";
import { RideFoot, RideHead } from "./ride-card";
import { CHECKING, riderLocator } from "./locator";
import { ringOffer, useOfferSound } from "./use-offer-sound";
import { useRide } from "./use-ride";
import { browserRouter } from "./route";

/** quanto o painel sobe por cima do mapa, e a faixa do alto coberta pelos botões */
const OVER = 28;
const TOP = 68;

/** A tela inicial: o mapa no alto e, subindo por cima dele, os pedidos novos, o dia de hoje e as entregas de todas as lojas */
export function RiderDeliveries({ board: base, ways, pushKey, openId, example = false }: { board: RiderBoard; ways: boolean; pushKey: string | null; openId: string | null; /** dados inventados: não consulta o servidor, não liga o GPS e não mexe no que este aparelho guardou */ example?: boolean }) {
  const router = useRouter();
  const [offline, setOffline] = useState(false);
  // a última consulta vale enquanto a página não trouxer uma lista mais nova (depois de um botão)
  const [live, setLive] = useState<{ base: RiderBoard; board: RiderBoard } | null>(null);
  const board = live?.base === base ? live.board : base;
  const request = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++request.current;
    const next = await readBoard();
    if (mine !== request.current) return;
    // a página leva para entrar na conta
    if (next === "out") return router.refresh();
    setOffline(!next);
    if (next) setLive({ base, board: next });
  }, [base, router]);
  useEffect(() => (example ? undefined : startLive(reload)), [reload, example]);

  useEffect(() => {
    if (!openId) return;
    // no primeiro efeito da página o Next ainda não escuta o histórico
    const id = window.setTimeout(() => {
      takeUrlParam("pedido");
      // o primeiro pedido novo já está à vista, com o mapa dele em cima
      if (offersOf(base)[0]?.d.id === openId) return;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(`entrega-${openId}`)?.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
    }, 300);
    return () => window.clearTimeout(id);
    // a lista que veio com o aviso basta; reler não rola de novo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  useFailNews(board.stores.flatMap((s) => s.open), board.stores.flatMap((s) => s.done));

  const offers = offersOf(board);
  const order = useLocalStore(orderStore);
  const open = flatten(board, order);
  const numbers = numbersOf(board, order);
  const [routes] = useState(browserRouter);
  const [pick, setPick] = useState<string | null>(null);
  const [riding, setRiding] = useState(false);
  const position = useNavigateAsk(ways);
  const barred = useShareBar();
  // acabaram as entregas: volta para a lista, e a próxima não abre a navegação sozinha. O que ele acabou de aceitar pode ainda estar como novo, se a lista atrasou
  if (riding && !open.length && !offers.some((x) => x.d.id === pick)) setRiding(false);
  const ride = riding && open.length > 0;
  const focus = focusOf(board, pick, order, ride);
  const { head, foot, body, ...nav } = useRide(ride, focus?.d.id ?? null, Boolean(focus && isReturning(focus.d)), () => setRiding(false));
  const left = useLeft(routes, ride && focus ? focus.d.id : null);
  const [busy, start] = useTransition();
  const pins = pinsOf(board, pick, order);
  const ids = [...offers, ...open].map((x) => x.d.id).join();
  useEffect(() => {
    if (example) return;
    routes.keep(ids.split(","));
    // entrega terminada não fica guardada no aparelho
    const kept = orderStore.get().filter((id) => ids.split(",").includes(id));
    if (kept.length < orderStore.get().length) orderStore.set(kept);
  }, [routes, ids, example]);
  // tocar no cartão, fora dos botões dele, traz o pedido para o mapa; a janela aberta pelo cartão não conta
  const tap = (id: string) => (e: MouseEvent<HTMLElement>) => {
    const at = e.target as Element;
    if (!ride && id !== focus?.d.id && e.currentTarget.contains(at) && !at.closest("a,button,input,summary,label")) setPick(id);
  };
  const show = (id: string) => {
    setPick(id);
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  // uma entrega aberta por vez; as outras ficam numa linha
  const main = open.find((x) => x.d.id === pick) ?? open.find((x) => x.d.id === openId) ?? open[0];
  const openStop = (id: string) => {
    setPick(id);
    requestAnimationFrame(() => document.getElementById(`entrega-${id}`)?.scrollIntoView({ block: "nearest" }));
  };
  const go = (id: string) => {
    setPick(id);
    setRiding(true);
    position.navigate();
  };
  const step = focus && !focus.offer ? stepOf(focus.d, nav.arrived || Boolean(focus.d.ask?.arrived)) : null;
  const onStep = () => {
    if (!focus || !step || busy) return;
    if (step.does === "arrive") {
      nav.arrive();
      // pedido de antes do aceite não tem onde guardar a chegada
      if (focus.d.ask) start(async () => (await runAction(() => arrivedAtStoreAction(focus.d.id)), reload()));
      return;
    }
    if (step.does === "code") return nav.code();
    start(async () => {
      await runAction(() => advanceDeliveryAction({ orderId: focus.d.id, from: focus.d.status }));
      nav.close();
      await reload();
    });
  };
  const done = doneOf(board);
  // chegou pedido com a pessoa lá embaixo na lista: avisa, sem tirar a tela do lugar (pode estar digitando o código)
  const offerIds = offers.map((x) => x.d.id).join();
  useOfferSound(offerIds, ride);
  const seen = useRef(offerIds);
  useEffect(() => {
    const fresh = offerIds.split(",").some((id) => id && !seen.current.split(",").includes(id));
    seen.current = offerIds;
    if (fresh && !ride && window.scrollY > 120) toast("Pedido novo no alto da tela.", "info");
  }, [offerIds, ride]);

  // a loja avisou que está pronto com o app aberto: toque e recado uma vez
  const packed = open.filter((x) => x.d.ask?.packed).map((x) => `${x.d.id} ${orderNumber(x.d.number)}`).join();
  const heard = useRef(packed);
  useEffect(() => {
    const fresh = packed.split(",").filter((x) => x && !heard.current.split(",").includes(x));
    heard.current = packed;
    if (!fresh.length) return;
    ringOffer();
    toast(`${fresh.map((x) => x.split(" ")[1]).join(", ")}: pronto para buscar na loja.`, "info");
  }, [packed]);

  const place = useSyncExternalStore(riderLocator.subscribe, riderLocator.get, () => CHECKING);
  const origin = place.fix ?? open[0]?.store.point ?? null;
  const near = ride || !origin ? null : nearOrder(board, order, origin);

  const empty = emptyOf(board);
  const many = board.stores.length > 1;
  const sum = summary(board);
  // pela lista que veio com o aviso: a que ele acabou de entregar não vira "não está mais com você"
  const gone = openId && ![...offersOf(base), ...flatten(base)].some((x) => x.d.id === openId) ? (doneOf(base).some((x) => x.d.id === openId) ? "Esta entrega já foi concluída." : "Esta entrega não está mais com você.") : null;
  // o cartão do dia já traz o WhatsApp da loja
  const inDay = new Set(board.days.map((d) => d.slug));
  const talk = board.stores.flatMap(({ store, open }) => {
    // navegando, o cartão do dia não está à vista
    const href = (ride ? store.slug === focus?.store.slug : open.length && !inDay.has(store.slug)) ? whatsappLink(store.phone, "Olá! Estou fazendo as entregas e preciso de uma ajuda.") : null;
    return href ? [{ href, store }] : [];
  });

  // com pedido na mão, o dia só fica em cima quando pede uma ação de agora: avisar a chegada ou ser conferido na porta
  const onTop = (d: RiderDay) => Boolean(empty) || d.stage === "BOOKED" || d.stage === "ARRIVED";
  const top = board.days.filter(onTop);
  const below = board.days.filter((d) => !onTop(d));
  const dayCard = (d: RiderDay) => (
    <DayCard
      key={d.id}
      day={d}
      heading="h2"
      terms={null}
      tz={d.tz}
      now={board.now}
      dealHref={`/motoboy/trabalhos/combinado/${d.dealId}`}
      // sem "Ver minhas entregas": já é esta tela
      place={{ storeName: d.storeName, slug: null, phone: d.phone, mapHref: d.address ? mapsLink(d.address, d.city, d.uf) : null }}
    />
  );

  /** o que é só da lista; some na navegação sem desmontar */
  const calm = ride ? "hidden" : "contents";
  const move = (id: string, by: -1 | 1) => orderStore.set(moveStop(open.map((x) => x.d.id), id, by));

  return (
    <div className="relative -mx-4">
      <h1 className="sr-only">Início</h1>
      {/* o mapa fica parado e o painel sobe por cima; com pedido novo ele encolhe, para o "Aceitar pedido" caber em celular baixo */}
      <div className={cn("isolate overflow-hidden bg-bg", ride ? "fixed inset-0 z-[44]" : "sticky top-0", !ride && (offers.length ? (barred ? "h-[clamp(140px,calc(100dvh-32.5rem),340px)]" : "h-[clamp(200px,calc(100dvh-28.5rem),340px)]") : "h-[clamp(220px,40dvh,380px)]"))}>
        <LiveMap still={example} router={routes} ways={ways} focus={focus} pins={pins} ride={ride && focus ? stopsOf(board, order, focus) : null} center={board.center} top={TOP} bottom={ride ? nav.cover : OVER}>
          {(position) => <MapTop earnedCents={board.earnedCents} available={board.available} pushKey={pushKey} position={position} />}
        </LiveMap>
      </div>
      {/* a mesma caixa vira o cartão de baixo da navegação: o cartão da entrega não remonta, e o código meio digitado e o envio da posição continuam */}
      <div
        data-navegando={ride || undefined}
        style={ride ? nav.style : { marginTop: -OVER }}
        className={cn("rounded-t-[28px]", ride ? "bg-bg fixed inset-x-0 bottom-0 z-[45] mx-auto flex max-h-[calc(100dvh-100px)] w-full max-w-[560px] flex-col shadow-pop" : "vd-painel relative z-10")}
      >
        {ride && focus && (
          <div ref={head}>
            <ShareBar going={isReturning(focus.d) ? null : { id: focus.d.id, status: focus.d.status, sharing: Boolean(focus.d.track?.sharing) }} onChanged={reload} className="mx-3 mt-3" />
            {offers.length > 0 && (
              <button type="button" onClick={nav.leave} className="mx-3 mt-3 block min-h-12 w-[calc(100%-24px)] rounded-full bg-mint-soft px-4 py-2 text-[15px] font-semibold leading-tight text-mint-deep">
                {offers.length === 1 ? "Chegou um pedido novo" : `Chegaram ${offers.length} pedidos novos`}. <span className="underline underline-offset-4">Ver na lista</span>
              </button>
            )}
            <RideHead d={focus.d} place={placeOf(focus)} meters={left} n={numbers.get(focus.d.id)} of={open.length} open={nav.open} controls={nav.id} onToggle={nav.toggle} onList={nav.leave} />
          </div>
        )}
        {!ride && <ShareBar going={null} onChanged={reload} className="sticky top-2 z-20 mx-4 mt-4 shadow-float" />}
        <div id={nav.id} inert={ride && !nav.open} className={cn(ride && "grid min-h-0 transition-[grid-template-rows] duration-300 motion-reduce:transition-none", ride && (nav.open ? "grid-rows-[minmax(0,1fr)]" : "grid-rows-[minmax(0,0fr)]"))}>
          <div ref={body} className={cn(ride && "min-h-0 overflow-y-auto overscroll-contain")}>
            <div className={cn("grid grid-cols-[minmax(0,1fr)] content-start gap-4", ride ? "px-3 pb-2" : "min-h-[60dvh] px-4 pt-4")}>
              <p role="status" className={cn("px-1 text-[13.5px] font-medium text-danger", !offline && "hidden")}>
                {offline && "Sem conexão. Esta é a última lista que chegou."}
              </p>

              <div className={calm}>
                {offers.map(({ d, store }) => (
                  <div key={d.id} onClick={tap(d.id)}>
                    <OfferCard pinned d={d} store={store} hired={inDay.has(store.slug)} highlight={d.id === openId} way={<OfferWay router={routes} d={d} />} onChanged={reload} onAccepted={() => offers.length === 1 && go(d.id)} />
                    {/* embaixo, para não empurrar o "Aceitar pedido" */}
                    <CardWay router={routes} d={d} offer active={d.id === focus?.d.id} onShow={() => show(d.id)} />
                  </div>
                ))}

                {board.trouble && open.length > 0 && <TroubleCard trouble={board.trouble} onChanged={reload} />}

                {board.pause && <BreakCard pause={board.pause} onChanged={reload} />}

                {gone && <Note tone="plain">{gone}</Note>}

                {top.map(dayCard)}

                {/* sempre montado, porque renova a inscrição em silêncio; com pedido na mão, o sino do alto basta */}
                <div className={cn("empty:hidden", !empty && "hidden")}>
                  <PushCard pushKey={pushKey} />
              </div>

              {empty === "none" && (
                <Empty icon={<Bike />} title="Nenhuma entrega agora">
                  <p className="max-w-[300px] text-[13.5px] leading-snug text-fg-2">Quando a loja te passar um pedido, ele aparece aqui.</p>
                </Empty>
              )}
              {empty === "door" && <Empty icon={<DoorOpen />} title="Seu acesso às entregas começa depois que a loja confere você na porta." />}
              {/* acabou o dia e falta o acerto: o cartão do dia já diz o que fazer */}
              {empty === "away" && board.days.length === 0 && (
                <Empty icon={<Store />} title="Você não entrega para nenhuma loja hoje">
                  <Link href="/motoboy/trabalhos" className={inkButton}>
                    Ver trabalhos
                  </Link>
                </Empty>
              )}
              </div>

              {sum && <h2 className={cn(ride && "hidden", "px-1 text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink")}>{sum}</h2>}
              {near && (
                <button type="button" onClick={() => orderStore.set(near)} className={cn(softButton, "w-full vd")}>
                  <Route className="size-4" aria-hidden /> Organizar as paradas por proximidade
                </button>
              )}
              {open.map(({ d, store }) => (
                <div key={d.id}>
                  {!ride && d.id !== main?.d.id && <StopRow d={d} store={store} n={numbers.get(d.id)} onOpen={() => openStop(d.id)} />}
                  {/* recolhida continua montada: o código meio digitado e o envio da posição não se perdem */}
                  <div onClick={tap(d.id)} className={cn(d.id !== (ride ? focus : main)?.d.id && "hidden")}>
                  <div className={cn("mb-2 flex flex-wrap items-center gap-2 px-1", ride && "hidden")}>
                    {numbers.has(d.id) && (
                      <>
                        <b className="min-w-0 flex-1 text-[15px] font-semibold text-ink">Parada {numbers.get(d.id)}</b>
                        <button type="button" disabled={numbers.get(d.id) === 1} onClick={() => move(d.id, -1)} aria-label={`Levar ${orderNumber(d.number)} antes`} className={arrow}>
                          <ArrowUp className="size-5" aria-hidden />
                        </button>
                        <button type="button" disabled={numbers.get(d.id) === open.length} onClick={() => move(d.id, 1)} aria-label={`Levar ${orderNumber(d.number)} depois`} className={arrow}>
                          <ArrowDown className="size-5" aria-hidden />
                        </button>
                      </>
                    )}
                    <button type="button" onClick={() => go(d.id)} aria-label={`Navegar até ${placeOf({ d, store }).title}`} className={cn(softButton, "vd", !numbers.has(d.id) && "w-full")}>
                      <Navigation className="size-4" aria-hidden /> Navegar
                    </button>
                  </div>
                  {!ride && <CardWay router={routes} d={d} offer={false} active={d.id === focus?.d.id} onShow={() => show(d.id)} />}
                  <DeliveryCard bare={ride} d={d} storeCity={`${store.city} - ${store.state}`} onChanged={reload} store={store} storePhone={store.phone} highlight={d.id === openId} />
                  </div>
                </div>
              ))}

              <div className={calm}>{below.map(dayCard)}</div>

              {talk.length > 1 &&
                talk.map(({ href, store }) => (
                  <a key={store.slug} href={href} target="_blank" rel="noopener noreferrer" className={cn(softButton, "min-h-11! w-full py-2 leading-tight")}>
                    <WhatsAppIcon className="size-4 shrink-0 text-[#25D366]" /> <span className="min-w-0 [overflow-wrap:anywhere]">Falar com {store.name}</span>
                  </a>
                ))}
              <div className={cn("flex gap-1 rounded-[24px] p-1", ride ? "bg-sunken" : "vd")}>
                {talk.length === 1 && (
                  <a href={talk[0].href} target="_blank" rel="noopener noreferrer" className={cn(tile, "text-ink")}>
                    <WhatsAppIcon className="text-[#25D366]" /> Falar com a loja
                  </a>
                )}
                {!ride && !board.pause && board.stores.length > 0 && <BreakCard pause={null} onChanged={reload} />}
                {!board.trouble && open.length > 0 && <TroubleCard trouble={null} onChanged={reload} />}
                <EmergencyButton small />
              </div>


              <div className={calm}>
                {/* com pedido na mão, a moto espera */}
                {empty && board.bike && (
                  <div className={list}>
                    <Row href="/motoboy/moto" icon={<Motorbike />} title={board.bike} hint="Lembrete da sua moto" />
                  </div>
                )}
                {board.cashCents > 0 && (
                  <div className={list}>
                    <Row href="/motoboy/dinheiro" icon={<Banknote />} title={`${money(board.cashCents)} em dinheiro com você`} hint="Das entregas, para levar à loja" />
                  </div>
                )}
                {done.length > 0 && (
                  <details className="group rounded-[24px] vd px-4 py-1.5">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-[14.5px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                      {done.length} {done.length === 1 ? "entrega feita" : "entregas feitas"} nas últimas 24 horas
                      <ChevronDown className="size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <ul className="divide-y divide-line">
                      {done.map(({ d, store }) => (
                        <li key={d.id} className="flex items-center gap-3 py-2.5 text-[14px]">
                          <b className="font-semibold tabular-nums text-ink">{orderNumber(d.number)}</b>
                          <span className="min-w-0 flex-1 truncate text-fg-2">{[d.neighborhood, many && store.name].filter(Boolean).join(", ")}</span>
                          <span className="tabular-nums text-fg-3">{new Date(d.completedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: d.tz })}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <InstallRider className="mt-0!" />
              </div>
            </div>
          </div>
        </div>
        {ride && focus && !focus.offer && !nav.typing && <RideFoot ref={foot} step={step} busy={busy} onStep={onStep} />}
      </div>
      {position.sheet}
    </div>
  );
}

const arrow = "grid size-11 shrink-0 place-items-center rounded-full vd text-ink disabled:opacity-35";
