"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bike, ChevronDown, DoorOpen, Store } from "lucide-react";
import { DeliveryCard, PushCard } from "@/components/equipe/delivery-list";
import { DayCard } from "@/components/motoboy/day-card";
import { Empty, inkButton, Note, softButton } from "@/components/motoboy/ui";
import { WhatsAppIcon } from "@/components/site/icons";
import { InstallRider } from "@/components/motoboy-app/shell/install";
import { startLive } from "@/components/site/quote/quote-live";
import { toast } from "@/components/ui/toast";
import { orderNumber } from "@/lib/constants";
import type { RiderBoard, RiderDay } from "@/lib/courier/app-deliveries";
import { takeUrlParam } from "@/lib/url-param";
import { cn, mapsLink, whatsappLink } from "@/lib/utils";
import { doneOf, emptyOf, flatten, focusOf, offersOf, pinsOf, summary } from "./board";
import { readBoard } from "./live";
import { CardWay, LiveMap, OfferWay } from "./live-map";
import { MapTop } from "./map-top";
import { OfferCard } from "./offer-card";
import { browserRouter } from "./route";

/** quanto o painel sobe por cima do mapa, e a faixa do alto coberta pelos botões */
const OVER = 28;
const TOP = 68;

/** A tela inicial: o mapa no alto e, subindo por cima dele, os pedidos novos, o dia de hoje e as entregas de todas as lojas */
export function RiderDeliveries({ board: base, pushKey, openId }: { board: RiderBoard; pushKey: string | null; openId: string | null }) {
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
  useEffect(() => startLive(reload), [reload]);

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

  const offers = offersOf(board);
  const open = flatten(board);
  const [routes] = useState(browserRouter);
  const [pick, setPick] = useState<string | null>(null);
  const focus = focusOf(board, pick);
  const pins = pinsOf(board, pick);
  const ids = [...offers, ...open].map((x) => x.d.id).join();
  useEffect(() => routes.keep(ids.split(",")), [routes, ids]);
  // tocar no cartão, fora dos botões dele, traz o pedido para o mapa; a janela aberta pelo cartão não conta
  const tap = (id: string) => (e: MouseEvent<HTMLElement>) => {
    const at = e.target as Element;
    if (id !== focus?.d.id && e.currentTarget.contains(at) && !at.closest("a,button,input,summary,label")) setPick(id);
  };
  const show = (id: string) => {
    setPick(id);
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const done = doneOf(board);
  // chegou pedido com a pessoa lá embaixo na lista: avisa, sem tirar a tela do lugar (pode estar digitando o código)
  const offerIds = offers.map((x) => x.d.id).join();
  const seen = useRef(offerIds);
  useEffect(() => {
    const fresh = offerIds.split(",").some((id) => id && !seen.current.split(",").includes(id));
    seen.current = offerIds;
    if (fresh && window.scrollY > 120) toast("Pedido novo no alto da tela.", "info");
  }, [offerIds]);

  const empty = emptyOf(board);
  const many = board.stores.length > 1;
  const sum = summary(board);
  // pela lista que veio com o aviso: a que ele acabou de entregar não vira "não está mais com você"
  const gone = openId && ![...offersOf(base), ...flatten(base)].some((x) => x.d.id === openId) ? (doneOf(base).some((x) => x.d.id === openId) ? "Esta entrega já foi concluída." : "Esta entrega não está mais com você.") : null;
  // o cartão do dia já traz o WhatsApp da loja
  const inDay = new Set(board.days.map((d) => d.slug));
  const talk = board.stores.flatMap(({ store, open }) => {
    const href = open.length && !inDay.has(store.slug) ? whatsappLink(store.phone, "Olá! Estou fazendo as entregas e preciso de uma ajuda.") : null;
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

  return (
    <div className="relative -mx-4">
      <h1 className="sr-only">Início</h1>
      {/* o mapa fica parado e o painel sobe por cima; com pedido novo ele encolhe, para o "Aceitar pedido" caber em celular baixo */}
      <div className={cn("sticky top-0 isolate overflow-hidden bg-sunken", offers.length ? "h-[clamp(200px,calc(100dvh-450px),340px)]" : "h-[clamp(220px,40dvh,380px)]")}>
        <LiveMap router={routes} focus={focus} pins={pins} center={board.center} top={TOP} bottom={OVER}>
          {(position) => <MapTop earnedCents={board.earnedCents} available={board.available} pushKey={pushKey} position={position} />}
        </LiveMap>
      </div>
      <div style={{ marginTop: -OVER }} className="relative z-10 grid min-h-[60dvh] grid-cols-[minmax(0,1fr)] content-start gap-4 rounded-t-[28px] bg-bg px-4 pt-4">
        <p role="status" className={cn("px-1 text-[13.5px] font-medium text-danger", !offline && "hidden")}>
          {offline && "Sem conexão. Esta é a última lista que chegou."}
        </p>

        {offers.map(({ d, store }) => (
          <div key={d.id} onClick={tap(d.id)}>
            <OfferCard d={d} store={store} hired={inDay.has(store.slug)} highlight={d.id === openId} way={<OfferWay router={routes} d={d} />} onChanged={reload} />
            {/* embaixo, para não empurrar o "Aceitar pedido" */}
            <CardWay router={routes} d={d} offer active={d.id === focus?.d.id} onShow={() => show(d.id)} />
          </div>
        ))}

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
        {empty === "away" && (
          <Empty icon={<Store />} title="Você não entrega para nenhuma loja hoje">
            <Link href="/motoboy/trabalhos" className={inkButton}>
              Ver trabalhos
            </Link>
          </Empty>
        )}

        {sum && <h2 className="px-1 text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink">{sum}</h2>}
        {open.map(({ d, store }) => (
          <div key={d.id} onClick={tap(d.id)}>
            <CardWay router={routes} d={d} offer={false} active={d.id === focus?.d.id} onShow={() => show(d.id)} />
            <DeliveryCard d={d} storeCity={`${store.city} - ${store.state}`} onChanged={reload} store={store} highlight={d.id === openId} />
          </div>
        ))}

        {below.map(dayCard)}

        {talk.map(({ href, store }) => (
          <a key={store.slug} href={href} target="_blank" rel="noopener noreferrer" className={cn(softButton, "min-h-11! w-full py-2 leading-tight")}>
            <WhatsAppIcon className="size-4 shrink-0 text-[#25D366]" /> <span className="min-w-0 [overflow-wrap:anywhere]">Falar com {many ? store.name : "a loja"}</span>
          </a>
        ))}

        {done.length > 0 && (
          <details className="group rounded-[24px] bg-card px-4 py-1.5 shadow-float">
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
  );
}
