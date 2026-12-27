"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, Bike, Check, MapPin, Phone } from "lucide-react";
import { advanceDeliveryAction } from "@/app/equipe/actions";
import { savePushSubscription } from "@/app/painel/pedidos/actions";
import { changeShort } from "@/lib/change-for";
import { orderNumber } from "@/lib/constants";
import { money } from "@/lib/format";
import { orderSlotText } from "@/lib/preferred-slot";
import { runAction } from "@/lib/safe-action";
import type { Delivery, DoneDelivery } from "@/lib/staff";
import { cn, whatsappLink } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { WhatsAppIcon } from "@/components/site/icons";
import { startLive } from "@/components/site/quote/quote-live";
import { iosNeedsInstall, notificationsSupported, pushSupported, subscribePush } from "@/components/painel/order-sound";
import { readDeliveries, type Deliveries } from "./delivery-live";

/* Entregas do entregador: endereço, contato, o que cobrar e o botão do próximo passo */

const outline = "inline-flex h-11 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-sunken/60";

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

export function DeliveryList({ slug, open: base, done: baseDone, storeCity, storePhone, pushKey }: { slug: string; open: Delivery[]; done: DoneDelivery[]; storeCity: string; storePhone: string | null; pushKey: string | null }) {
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
      {open.map((d) => (
        <DeliveryCard key={d.id} d={d} storeCity={storeCity} onChanged={reload} />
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

function DeliveryCard({ d, storeCity, onChanged }: { d: Delivery; storeCity: string; onChanged: () => Promise<void> }) {
  const [busy, start] = useTransition();
  const pay = charge(d);
  const slot = orderSlotText(d);
  const wa = whatsappLink(d.customerPhone, `Olá, ${d.customerName.split(" ")[0]}! Estou com a entrega do seu pedido ${orderNumber(d.number)} feito pelo Vitraa.`);
  return (
    <article aria-label={`Entrega ${orderNumber(d.number)}`} className="rounded-[24px] bg-card p-4 shadow-float sm:p-5">
      <div className="flex items-center gap-2 text-[13px]">
        <b className="text-[17px] font-bold tabular-nums text-ink">{orderNumber(d.number)}</b>
        <span className={cn("ml-auto font-semibold", d.status === "READY" ? "text-mint" : "text-fg-2")}>{d.status === "READY" ? "A caminho" : "Em preparo na loja"}</span>
      </div>
      {slot && <p className="mt-1 text-[13px] font-medium text-ink">Combinado: {slot}</p>}
      <p className="mt-3 text-[18px] font-semibold leading-snug tracking-[-0.01em] text-ink">{d.address}</p>
      {d.reference && <p className="mt-0.5 text-[14px] text-fg-2">Ref.: {d.reference}</p>}
      <p className="mt-1 text-[14px] text-fg-2">{d.customerName}</p>
      <div className="mt-3 flex gap-2">
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.address}, ${storeCity}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(outline, "min-w-0 flex-1 px-2!")}
        >
          <MapPin className="size-4" /> Mapa
        </a>
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(outline, "shrink-0 px-3!")}>
            <WhatsAppIcon className="size-4 shrink-0 text-[#25D366]" /> WhatsApp
          </a>
        )}
        <a href={`tel:${d.customerPhone}`} className={cn(outline, "min-w-0 flex-1 px-2!")}>
          <Phone className="size-4" /> Ligar
        </a>
      </div>
      <div className={cn("mt-3 rounded-[16px] p-3", pay.done ? "bg-mint-soft" : "bg-sunken")}>
        <p className={cn("text-[15.5px] font-semibold", pay.done ? "text-mint" : "text-ink")}>{pay.text}</p>
        {pay.hint && <p className="text-[13.5px] leading-snug text-fg-2">{pay.hint}</p>}
      </div>
      <details className="mt-2">
        <summary className="flex h-11 cursor-pointer items-center text-[13.5px] font-semibold text-fg-2">
          Conferir {d.itemCount} {d.itemCount === 1 ? "item" : "itens"}
        </summary>
        <ul className="grid gap-1 pb-2 text-[14px] text-fg">
          {d.items.map((it, i) => (
            <li key={i}>
              <b className="font-semibold tabular-nums">{it.qty}×</b> {it.name}
            </li>
          ))}
        </ul>
      </details>
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          start(async () => {
            await runAction(() => advanceDeliveryAction({ orderId: d.id, from: d.status }));
            await onChanged();
          })
        }
        className="mt-1 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-on-ink transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {d.status === "READY" ? <Check className="size-[18px]" /> : <Bike className="size-[18px]" />}
        {busy ? "Salvando…" : d.status === "READY" ? "Marcar como entregue" : "Saí para entregar"}
      </button>
    </article>
  );
}

/** Avisos no celular do entregador: pede uma vez e renova a inscrição em silêncio */
function PushCard({ pushKey }: { pushKey: string | null }) {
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
