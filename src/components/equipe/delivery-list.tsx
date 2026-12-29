"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, Bike, Check, Navigation, PackageX, Phone, Store as StoreIcon } from "lucide-react";
import { advanceDeliveryAction } from "@/app/equipe/actions";
import { arrivedAtStoreAction } from "@/app/motoboy/offer-actions";
import { savePushSubscription } from "@/app/painel/pedidos/actions";
import { changeShort } from "@/lib/change-for";
import { orderNumber } from "@/lib/constants";
import type { DeliveryFailView } from "@/lib/delivery-fail-text";
import type { DeliveryAsk } from "@/lib/courier/offer-text";
import { money } from "@/lib/format";
import { missingNumber, routeLink, wazeLink, type Place } from "@/lib/maps-route";
import { orderSlotText } from "@/lib/preferred-slot";
import { runAction } from "@/lib/safe-action";
import type { Delivery, DoneDelivery } from "@/lib/staff";
import { cn, whatsappLink } from "@/lib/utils";
import { StoreLogo } from "@/components/brand/store-visuals";
import { OfferCard } from "@/components/motoboy-app/deliveries/offer-card";
import { MessageButton } from "@/components/motoboy-app/deliveries/message-sheet";
import { PickupItems } from "@/components/motoboy-app/deliveries/pickup-items";
import { PickupStatus } from "@/components/motoboy-app/deliveries/pickup-status";
import { TrackControls } from "@/components/motoboy-app/track-controls";
import { createLocalStore, useLocalStore } from "@/components/site/cart/local-store";
import { toast } from "@/components/ui/toast";
import { WhatsAppIcon } from "@/components/site/icons";
import { startLive } from "@/components/site/quote/quote-live";
import { iosNeedsInstall, notificationsSupported, pushSupported, subscribePush } from "@/components/painel/order-sound";
import { CodeEntry } from "./code-entry";
import { PayWindow, canChangePay } from "./door-pay";
import { draftFor, isReturning, useFailNews, type FailDraft } from "./fail-state";
import { FailNotice, FailWindow } from "./fail-window";
import { readDeliveries, type Deliveries } from "./delivery-live";

/* Entregas do entregador: em que etapa está, aonde ir agora, contato, o que cobrar e o botão do próximo passo */

/** A loja do cartão. Sem endereço, mostra só o nome */
export type CardStore = { name: string; logoUrl: string | null; brandColor: string | null; address?: string; neighborhood?: string };

const outline = "inline-flex h-11 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-sunken/60";

/** Pedido novo, à espera de "Aceitar pedido" */
const isOffer = (d: Delivery): d is Delivery & { ask: DeliveryAsk } => d.status === "ACCEPTED" && Boolean(d.ask && !d.ask.accepted);

/** O que cobrar na porta */
export function charge(d: Delivery): { text: string; hint: string | null; done: boolean } {
  if (d.paid) return { text: "Já está pago", hint: "Não precisa cobrar.", done: true };
  if (d.openPrice) return { text: "Valor a confirmar", hint: "Pergunte à loja quanto cobrar antes de sair.", done: false };
  const total = money(d.total);
  if (d.payment === "CASH")
    return {
      text: `Cobrar ${total} em dinheiro`,
      hint: d.changeFor && changeShort(d) ? `O troco é a combinar: o cliente ia pagar com ${money(d.changeFor)}, menos que o total.` : d.changeFor && d.changeFor > d.total ? `Vai pagar com ${money(d.changeFor)}: leve ${money(d.changeFor - d.total)} de troco.` : "Sem troco.",
      done: false,
    };
  if (d.payment === "CARD") return { text: `Cobrar ${total} no cartão`, hint: "Leve a maquininha.", done: false };
  if (d.payment === "PIX") return { text: `${total} no Pix`, hint: "Confirme com a loja se o Pix já caiu.", done: false };
  return { text: `Total ${total}`, hint: "Confirme com a loja como vai ser o pagamento.", done: false };
}

export function DeliveryList({ slug, open: base, done: baseDone, storeCity, storePhone, pushKey, store }: { slug: string; open: Delivery[]; done: DoneDelivery[]; storeCity: string; storePhone: string | null; pushKey: string | null; store?: CardStore }) {
  const router = useRouter();
  const [offline, setOffline] = useState(false);
  // a última consulta vale enquanto a página não trouxer uma lista mais nova (depois de um botão)
  const [live, setLive] = useState<{ base: Delivery[]; lists: Deliveries } | null>(null);
  const { open, done } = live?.base === base ? live.lists : { open: base, done: baseDone };
  const request = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++request.current;
    const lists = await readDeliveries(slug);
    if (mine !== request.current) return;
    // o servidor respondeu: a página leva para entrar ou para fora da equipe
    if (lists === "out") return router.refresh();
    setOffline(!lists);
    if (lists) setLive({ base, lists });
  }, [slug, base, router]);
  useEffect(() => startLive(reload), [reload]);
  useFailNews(open, done);
  const offers = open.filter(isOffer);
  const storeWa = whatsappLink(storePhone, "Olá! Estou fazendo as entregas e preciso de uma ajuda.");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <PushCard pushKey={pushKey} />
      <div className="px-1">
        <h2 className="text-[28px] font-bold tracking-[-0.03em] text-ink">Suas entregas</h2>
        <p role="status" className={cn("text-[13.5px] font-medium text-danger", !offline && "hidden")}>
          {offline && "Sem conexão. Esta é a última lista que chegou."}
        </p>
      </div>
      {open.length === 0 && (
        <div className="grid justify-items-center gap-2 rounded-[24px] border-[1.5px] border-dashed border-line-2 px-5 py-12 text-center">
          <span className="grid size-11 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-3">
            <Bike className="size-[18px]" />
          </span>
          <p className="text-[15px] font-semibold text-ink">Nenhuma entrega agora</p>
          <p className="text-[13.5px] text-fg-2">Quando a loja passar um pedido para você, ele aparece aqui sozinho.</p>
        </div>
      )}
      {offers.map((d) => (
        <OfferCard key={d.id} d={d} store={store ?? { name: "Loja" }} onChanged={reload} />
      ))}
      {open
        .filter((d) => !isOffer(d))
        .map((d) => (
          <DeliveryCard key={d.id} d={d} storeCity={storeCity} onChanged={reload} store={store} storePhone={storePhone} />
        ))}
      {storeWa && open.length > 0 && (
        <a href={storeWa} target="_blank" rel="noopener noreferrer" className={cn(outline, "w-full border-line-2")}>
          <WhatsAppIcon className="size-4 text-[#25D366]" /> Falar com a loja
        </a>
      )}
      {done.length > 0 && (
        <section className="rounded-[24px] bg-card px-4 py-3 shadow-float">
          <h2 className="py-1 text-[16px] font-semibold text-ink">
            {done.length} {done.length === 1 ? "entrega feita" : "entregas feitas"} nas últimas 24 horas
          </h2>
          <ul className="divide-y divide-line">
            {done.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-2.5 text-[14px]">
                <b className="font-semibold tabular-nums text-ink">{orderNumber(d.number)}</b>
                <span className="min-w-0 flex-1 truncate text-fg-2">{d.neighborhood}</span>
                <span className="tabular-nums text-fg-3">
                  {new Date(d.completedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: d.tz })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const STEPS = ["Coleta", "A caminho", "Entregue"];
const BACK_STEPS = ["Coleta", "A caminho", "Voltar à loja"];

/** `now`: a etapa de agora. As de antes já foram feitas */
function Steps({ now, steps = STEPS }: { now: number; steps?: string[] }) {
  return (
    <ol aria-label="Etapas da entrega" className="mt-3 grid grid-cols-3">
      {steps.map((step, i) => (
        <li key={step} aria-current={i === now ? "step" : undefined} className="relative grid justify-items-center gap-1 text-center">
          {i > 0 && <span aria-hidden className={cn("absolute left-[calc(12px-50%)] top-[11px] h-0.5 w-[calc(100%-24px)]", i <= now ? "bg-mint" : "bg-line-2")} />}
          <span aria-hidden className={cn("relative grid size-6 place-items-center rounded-full border-2", i < now ? "border-mint bg-mint text-card" : i === now ? "border-mint bg-card" : "border-line-2 bg-card")}>
            {i < now ? <Check className="size-3.5" strokeWidth={3} /> : i === now && <span className="size-2.5 rounded-full bg-mint" />}
          </span>
          <span className={cn("text-[12.5px]", i === now ? "font-semibold text-ink" : "font-medium text-fg-2")}>
            {step}
            {i < now && <span className="sr-only"> (feita)</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

const place = "mt-3 block rounded-[16px] border-[1.5px] border-line-2 p-3";

const APPS = { maps: { name: "Maps", link: routeLink }, waze: { name: "Waze", link: wazeLink } } as const;
type App = keyof typeof APPS;
/** o app de rota que a pessoa usou por último */
const appStore = createLocalStore<App>("vt-entrega-app-rota", "maps", (v) => (v === "maps" || v === "waze" ? v : null));

/** Aonde ir agora: o bloco inteiro abre a rota no app que a pessoa usa, e o outro fica ao lado */
function Route({ to, label, title, line, shop = false }: { to: Place; label: string; title: string; line: string | null; shop?: boolean }) {
  const app = useLocalStore(appStore);
  const other = app === "maps" ? "waze" : "maps";
  return (
    <div className={cn(place, "relative p-0! transition-colors hover:border-ink active:bg-sunken")}>
      <a href={APPS[app].link(to)} target="_blank" rel="noopener noreferrer" className="block rounded-[14px] p-3 pb-3.5">
        <span className="block text-[13px] font-medium text-fg-2">{label}</span>
        <span className="block text-[18px] font-semibold leading-snug tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">{title}</span>
        {line && <span className="mt-0.5 block text-[14px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{line}</span>}
        <span className="mt-1.5 flex items-center gap-1.5 text-[14px] font-semibold text-ink">
          <Navigation className="size-4 shrink-0" /> {shop ? (app === "maps" ? "Rota até a loja" : "Rota no Waze") : `Abrir rota no ${APPS[app].name}`}
        </span>
      </a>
      <a href={APPS[other].link(to)} target="_blank" rel="noopener noreferrer" onClick={() => appStore.set(other)} aria-label={`Abrir rota no ${APPS[other].name}: ${title}`} className="absolute bottom-0 right-0 inline-flex min-h-11 items-center rounded-[14px] px-3 text-[14px] font-semibold text-fg-2 underline decoration-line-2 underline-offset-4">
        {APPS[other].name}
      </a>
    </div>
  );
}

const contact = "grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink transition-colors hover:border-ink active:bg-sunken";

/** `highlight`: a entrega que a pessoa abriu pelo aviso. `bare`: sem o botão da etapa, que já está fixo embaixo na navegação; o código e o pagamento continuam aqui */
export function DeliveryCard({ d, storeCity, onChanged, store, storePhone, highlight = false, bare = false }: { d: Delivery; storeCity: string; onChanged: () => Promise<void>; store?: CardStore; /** para falar com a loja quando a entrega não deu certo */ storePhone?: string | null; highlight?: boolean; bare?: boolean }) {
  const [busy, start] = useTransition();
  const [paying, setPaying] = useState(false);
  const [failing, setFailing] = useState(false);
  const [draft, setDraft] = useState<FailDraft | null>(null);
  // o que o servidor acabou de aceitar vale mesmo que a lista nova não chegue
  const [told, setTold] = useState<{ on: Delivery; fail: DeliveryFailView } | null>(null);
  const fail = told?.on === d ? told.fail : d.fail;
  const pay = charge(d);
  const slot = orderSlotText(d);
  const wa = whatsappLink(d.customerPhone, `Olá, ${d.customerName.split(" ")[0]}! Estou com a entrega do seu pedido ${orderNumber(d.number)} feito pelo Vitraa.`);
  const back = isReturning(d);
  const going = d.status === "READY" && !back;
  const picking = !going && !back;
  /** ainda não avisou a loja que chegou. Pedido de antes do aceite não tem onde guardar */
  const toStore = picking && Boolean(d.ask) && !d.ask?.arrived;
  const act = (work: () => ReturnType<typeof advanceDeliveryAction>) =>
    start(async () => {
      await runAction(work);
      await onChanged();
    });
  const leave = () => advanceDeliveryAction({ orderId: d.id, from: d.status });
  // a janela aberta fecha de vez: se a loja mudar de ideia, ela não volta sozinha
  if (back && failing) setFailing(false);
  if (back && paying) setPaying(false);
  const app = useLocalStore(appStore);
  const door = { address: d.address, neighborhood: d.neighborhood, city: storeCity };
  const ref = d.reference ? `Ref.: ${d.reference}` : null;
  return (
    <article id={`entrega-${d.id}`} aria-label={`Entrega ${orderNumber(d.number)}${store ? ` de ${store.name}` : ""}`} className={cn("scroll-mt-24 rounded-[24px] bg-card p-4 shadow-float sm:p-5", highlight && "ring-2 ring-ink")}>
      <div className="flex items-center gap-3">
        <b className="shrink-0 text-[17px] font-bold tabular-nums text-ink">{orderNumber(d.number)}</b>
        {going && fail?.state === "WAITING" && <span className="shrink-0 rounded-full bg-amber-soft px-2.5 py-1 text-[12.5px] font-semibold text-amber-deep">Esperando a loja</span>}
        {store && (
          <p className="ml-auto flex min-w-0 items-center gap-2 text-[13px] font-semibold text-fg-2">
            <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor ?? undefined} size={24} />
            <span className="min-w-0 truncate">{store.name}</span>
          </p>
        )}
      </div>
      {back ? <Steps now={2} steps={BACK_STEPS} /> : <Steps now={going ? 1 : 0} />}
      {back && fail && <FailNotice d={d} fail={fail} storePhone={storePhone} />}
      {picking && <PickupStatus d={d} />}
      {slot && !back && <p className="mt-2 text-[13px] font-medium text-ink">Combinado: {slot}</p>}
      {going ? (
        <Route to={door} label="Entregar em" title={d.address} line={ref} />
      ) : (
        <>
          {store?.address?.trim() ? (
            <Route shop to={{ address: store.address, neighborhood: store.neighborhood ?? "", city: storeCity }} label={back ? "Voltar para" : "Buscar em"} title={store.name} line={store.address} />
          ) : (
            <p className={place}>
              <span className="block text-[13px] font-medium text-fg-2">{back ? "Voltar para" : "Buscar em"}</span>
              <span className="block text-[18px] font-semibold leading-snug tracking-[-0.01em] text-ink">{store?.name ?? "Na loja"}</span>
            </p>
          )}
          {!back && (
            <a href={APPS[app].link(door)} target="_blank" rel="noopener noreferrer" className="mt-1 flex min-h-11 items-center gap-2 px-1 py-1.5 text-[14px] leading-snug text-fg-2">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                Depois, entregar em <b className="font-semibold text-ink">{d.address}</b>
                {ref && <span className="block">{ref}</span>}
              </span>
              <Navigation className="size-4 shrink-0 text-ink" aria-hidden />
              <span className="sr-only">Abrir rota no {APPS[app].name}</span>
            </a>
          )}
        </>
      )}
      {!back && missingNumber(d.address) && <p className="mt-2 rounded-[14px] bg-amber-soft px-3 py-2 text-[13.5px] font-medium leading-snug text-amber-deep">Endereço sem número. Confirme com o cliente antes de sair.</p>}
      <div className="mt-2 flex items-center gap-2 pl-1">
        <p className="min-w-0 flex-1 text-[14.5px] font-medium leading-snug text-ink [overflow-wrap:anywhere]">{d.customerName}</p>
        {!back && <MessageButton d={d} store={store?.name ?? null} className={contact} />}
        {!back && wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${d.customerName}`} className={contact}>
            <WhatsAppIcon className="size-[19px] text-[#25D366]" />
          </a>
        )}
        {!back && (
          <a href={`tel:${d.customerPhone}`} aria-label={`Ligar para ${d.customerName}`} className={contact}>
            <Phone className="size-[18px]" aria-hidden />
          </a>
        )}
      </div>
      {!back && (
        <div className={cn("mt-2 rounded-[16px] px-3 py-2.5", pay.done ? "bg-mint-soft" : "bg-sunken")}>
          <p className={cn("text-[15.5px] font-semibold", pay.done ? "text-mint" : "text-ink")}>{pay.text}</p>
          {pay.hint && <p className="text-[13.5px] leading-snug text-fg-2">{pay.hint}</p>}
          {going && d.paysNote && <p className="mt-1 text-[13.5px] leading-snug text-fg-2">{d.paysNote}</p>}
          {canChangePay(d) && (
            <button type="button" onClick={() => setPaying(true)} className="-mb-1.5 flex min-h-11 items-center text-left text-[14px] font-semibold text-ink underline underline-offset-4">
              Cliente vai pagar de outro jeito
            </button>
          )}
        </div>
      )}
      {paying && <PayWindow d={d} onClose={() => setPaying(false)} onChanged={onChanged} />}
      {/* na loja, navegando: já abre para conferir */}
      <details open={bare && picking}>
        <summary className="flex h-11 cursor-pointer items-center text-[13.5px] font-semibold text-fg-2">
          Conferir {d.itemCount} {d.itemCount === 1 ? "item" : "itens"}
        </summary>
        {picking ? (
          <PickupItems orderId={d.id} items={d.items} />
        ) : (
          <ul className="grid gap-1 pb-2 text-[14px] text-fg">
            {d.items.map((it, i) => (
              <li key={i}>
                <b className="font-semibold tabular-nums">{it.qty}×</b> {it.name}
              </li>
            ))}
          </ul>
        )}
      </details>
      {going && d.track && <TrackControls orderId={d.id} track={d.track} onChanged={onChanged} />}
      {going && d.handoff ? (
        <CodeEntry orderId={d.id} handoff={d.handoff} onChanged={onChanged} />
      ) : bare || back ? null : (
        <button
          type="button"
          disabled={busy}
          onClick={() => act(toStore ? () => arrivedAtStoreAction(d.id) : leave)}
          className="mt-1 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-on-ink transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {going ? <Check className="size-[18px]" /> : toStore ? <StoreIcon className="size-[18px]" /> : <Bike className="size-[18px]" />}
          {busy ? "Salvando…" : going ? "Marcar como entregue" : toStore ? "Cheguei na loja" : "Saí para entregar"}
        </button>
      )}
      {/* avisar a chegada é opcional: dá para sair direto */}
      {toStore && !bare && (
        <button type="button" disabled={busy} onClick={() => act(leave)} className="mt-1 flex min-h-11 w-full items-center justify-center text-[14px] font-semibold text-fg-2 transition-colors hover:text-ink disabled:opacity-60">
          Saí para entregar
        </button>
      )}
      {/* embaixo do código: a faixa troca aqui sem empurrar o que a pessoa está digitando */}
      {going && fail && <FailNotice d={d} fail={fail} storePhone={storePhone} onChange={() => setFailing(true)} />}
      {going && fail?.state !== "WAITING" && (
        <div className="mt-3 border-t border-line pt-1">
          <button type="button" onClick={() => setFailing(true)} className="flex min-h-11 w-full items-center justify-center gap-2 text-[14px] font-semibold text-fg-2 transition-colors hover:text-ink">
            <PackageX className="size-[17px]" aria-hidden /> Não consegui entregar
          </button>
        </div>
      )}
      {going && failing && (
        <FailWindow
          d={d}
          change={fail?.state === "WAITING"}
          draft={draftFor(draft, fail)}
          onDraft={setDraft}
          onSent={async (now) => {
            setDraft({ ...draftFor(draft, fail), sent: true });
            setTold({ on: d, fail: now });
            setFailing(false);
            await onChanged();
          }}
          onClose={() => setFailing(false)}
        />
      )}
    </article>
  );
}

/** Avisos no celular do entregador: pede uma vez e renova a inscrição em silêncio */
export function PushCard({ pushKey }: { pushKey: string | null }) {
  const [state, setState] = useState<"hidden" | "ask" | "denied" | "ios">("hidden");
  const [busy, start] = useTransition();
  const save = async () => {
    const sub = pushKey ? await subscribePush(pushKey) : null;
    return sub ? (await savePushSubscription(sub, navigator.userAgent)).ok : false;
  };
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (iosNeedsInstall()) return setState("ios");
      if (!pushKey || !pushSupported()) return;
      if (Notification.permission === "granted") void save().catch(() => undefined);
      else setState(Notification.permission === "denied" ? "denied" : "ask");
    }, 0);
    return () => window.clearTimeout(id);
    // só ao abrir a página
  }, []);
  if (state === "hidden") return null;
  return (
    <div className="flex items-center gap-3 rounded-[24px] bg-card p-4 shadow-float">
      <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
        <Bell className="size-[17px]" />
      </span>
      <p className="min-w-0 flex-1 text-[13.5px] leading-snug text-fg-2">
        <b className="block text-[14.5px] font-semibold text-ink">Aviso de entrega nova</b>
        {state === "ios"
          ? "No iPhone, adicione o Vitraa à Tela de Início e abra por lá para receber."
          : state === "denied"
            ? "Os avisos estão bloqueados. Libere as notificações do Vitraa nas configurações do celular."
            : "Receba no celular quando a loja passar uma entrega."}
      </p>
      {state === "ask" && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            start(async () => {
              if (!notificationsSupported()) return;
              const p = await Notification.requestPermission();
              if (p !== "granted") return setState(p === "denied" ? "denied" : "ask");
              const ok = await save().catch(() => false);
              if (ok) {
                setState("hidden");
                toast.success("Pronto! Você recebe um aviso a cada entrega nova.");
              } else toast.error("Não deu para ativar os avisos neste aparelho.");
            })
          }
          className="h-10 shrink-0 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-on-ink disabled:opacity-60"
        >
          Ativar
        </button>
      )}
    </div>
  );
}
