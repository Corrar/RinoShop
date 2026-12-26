"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowLeftRight, Calendar, Car, Check, Fuel, Gauge, Images, Palette, Phone, Repeat, Search, Settings2, Share2, Wallet } from "lucide-react";
import {
  filterVehicles,
  fuelText,
  gearboxText,
  KIND_EMOJI,
  KIND_LABEL,
  KIND_PLURAL,
  kmText,
  negotiateText,
  STATUS_LABEL,
  tradeText,
  VEHICLE_KINDS,
  VEHICLE_PAYMENTS,
  vehicleLine,
  vehiclePath,
  vehiclePriceText,
  vehicleShareText,
  type PublicVehicle,
  type VehicleKind,
  type VehicleSort,
} from "@/lib/vehicles";
import { useStorePage } from "@/components/site/cart/cart-context";
import { WhatsAppIcon } from "@/components/site/icons";
import { ItemArt } from "@/components/site/item-art";
import { PhotoGallery } from "@/components/site/store/photo-gallery";
import { Sheet, SheetClose } from "@/components/site/store/sheet";
import { shareLink } from "@/components/site/share";
import { track } from "@/components/site/track";
import { toast } from "@/components/ui/toast";
import { phone as phoneText } from "@/lib/format";
import { cn, onlyDigits, whatsappLink } from "@/lib/utils";

/** quantos aparecem antes do "Ver mais" */
const PAGE = 12;
/** com poucos veículos o filtro só ocuparia a tela */
const FILTER_FROM = 5;

/**
 * Garagem na página da loja: grade de veículos com filtro, e a ficha com todas as fotos,
 * pagamento, troca e o contato para negociar. Não passa pela sacola.
 * `?veiculo=<id>` abre um veículo direto (link compartilhado e busca do app).
 */
export function StoreVehicles({ vehicles, siteUrl }: { vehicles: PublicVehicle[]; siteUrl: string }) {
  const { store } = useStorePage();
  // o id fica guardado ao fechar: a janela some com animação ainda mostrando a ficha
  const [viewId, setViewId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<VehicleKind | null>(null);
  const [trade, setTrade] = useState(false);
  const [finance, setFinance] = useState(false);
  const [sort, setSort] = useState<VehicleSort>("new");
  const [shown, setShown] = useState(PAGE);
  const current = vehicles.find((v) => v.id === viewId) ?? null;

  // muda também com a pessoa já nesta página: escolher outro veículo na busca do topo
  const asked = useSearchParams().get("veiculo");
  useEffect(() => {
    if (asked === null) return;
    // depois da primeira pintura, como o ?produto= do cardápio
    const t = window.setTimeout(() => {
      const id = asked;
      const qs = new URLSearchParams(window.location.search);
      qs.delete("veiculo");
      const rest = qs.toString();
      // estado null: o Next percebe a troca e o mesmo veículo pode ser aberto de novo depois
      window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
      if (vehicles.some((v) => v.id === id)) {
        document.getElementById("veiculos")?.scrollIntoView();
        setViewId(id);
        setOpen(true);
      } else toast("Este veículo não está mais à venda. Veja os outros da loja.", "info");
    }, 0);
    return () => window.clearTimeout(t);
    // só quando o link pede um veículo: a lista nova (router.refresh) não reabre a ficha
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  const kinds = useMemo(() => VEHICLE_KINDS.filter((k) => vehicles.some((v) => v.kind === k)), [vehicles]);
  const list = useMemo(() => filterVehicles(vehicles, { q, kind, trade, finance, sort }), [vehicles, q, kind, trade, finance, sort]);
  const selling = vehicles.filter((v) => v.status !== "SOLD").length;
  const filtering = vehicles.length >= FILTER_FROM;

  async function share(v: PublicVehicle) {
    const r = await shareLink({ storeId: store.id, productId: v.id, title: v.title, text: vehicleShareText(v, store.name), path: vehiclePath(store.slug, v.id) });
    if (r === "copied") toast.success("Link copiado.");
    else if (r === "failed") toast.error("Não deu para compartilhar agora.");
  }

  return (
    <section id="veiculos" aria-labelledby="veiculos-titulo" className="mt-6 scroll-mt-24 sm:mt-8">
      <div className="mb-2.5 flex sm:mb-3 items-baseline justify-between gap-3">
        <h2 id="veiculos-titulo" className="text-[16px] sm:text-[20px] font-semibold text-ink">
          Veículos à venda
        </h2>
        {selling > 0 && <span className="text-[12.5px] text-fg-2 sm:text-[14px]">{selling === 1 ? "1 veículo" : `${selling} veículos`}</span>}
      </div>

      {vehicles.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-[14px] bg-sunken px-6 py-8 text-center sm:py-12">
          <Car className="size-6 text-fg-3 sm:size-7" strokeWidth={2} />
          <p className="text-[15px] font-semibold text-ink sm:text-[16px]">Nenhum veículo no momento</p>
          <p className="max-w-sm text-[13px] sm:text-[14px] text-fg-2">O pátio muda toda semana. Chame a loja e diga o que você procura.</p>
        </div>
      ) : (
        <>
          {filtering && (
            <div className="mb-3 grid gap-2 sm:mb-4 sm:gap-2.5">
              <label className="relative block">
                <span className="sr-only">Procurar veículo</span>
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-3 sm:size-[18px]" />
                <input
                  type="search"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setShown(PAGE);
                  }}
                  placeholder="Marca, modelo ou ano"
                  className="h-11 w-full rounded-full border border-line-2 bg-card pl-10 pr-4 text-[15px] text-ink outline-none placeholder:text-fg-3 focus:border-ink"
                />
              </label>
              <div className="no-scrollbar -mx-4 -my-1 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:my-0 sm:flex-wrap sm:px-0 sm:py-0">
                <label className="relative shrink-0">
                  <span className="sr-only">Ordenar</span>
                  {/* o desenho é da pílula; o campo por cima tem 44px de toque no celular */}
                  <span aria-hidden className="absolute inset-0 rounded-full border border-line-2 bg-card" />
                  <select value={sort} onChange={(e) => setSort(e.target.value as VehicleSort)} className="relative -my-1 h-11 rounded-full border border-transparent bg-transparent pl-3.5 pr-9 text-[14px] sm:my-0 sm:h-10 sm:pr-10 font-medium text-ink">
                    <option value="new">Mais novos</option>
                    <option value="price-asc">Menor preço</option>
                    <option value="price-desc">Maior preço</option>
                    <option value="km">Menos rodados</option>
                  </select>
                </label>
                {kinds.length > 1 &&
                  kinds.map((k) => (
                    <FilterChip key={k} on={kind === k} onClick={() => setKind(kind === k ? null : k)}>
                      {KIND_PLURAL[k]}
                    </FilterChip>
                  ))}
                {vehicles.some((v) => v.acceptsTrade) && (
                  <FilterChip on={trade} onClick={() => setTrade(!trade)}>
                    Aceita troca
                  </FilterChip>
                )}
                {vehicles.some((v) => v.payments.includes("FINANCE") || v.payments.includes("STORE")) && (
                  <FilterChip on={finance} onClick={() => setFinance(!finance)}>
                    Parcela ou financia
                  </FilterChip>
                )}
              </div>
            </div>
          )}

          {list.length === 0 ? (
            <p role="status" className="rounded-[14px] bg-sunken px-6 py-8 text-center text-[13px] sm:py-10 sm:text-[14.5px] text-fg-2">
              Nenhum veículo com esse filtro.
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-5">
              {list.slice(0, shown).map((v) => (
                <li key={v.id}>
                  <VehicleCard
                    v={v}
                    onOpen={() => {
                      setViewId(v.id);
                      setOpen(true);
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
          {list.length > shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE)}
              className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-full bg-sunken text-[14.5px] sm:mt-5 sm:h-12 sm:text-[15px] font-semibold text-ink hover:bg-raised"
            >
              Ver mais ({list.length - shown})
            </button>
          )}
        </>
      )}

      <Sheet open={open && current !== null} onClose={() => setOpen(false)} label={current?.title ?? "Veículo"} size="md" showHandle={false}>
        {current && <VehicleView key={current.id} v={current} url={`${siteUrl}${vehiclePath(store.slug, current.id)}`} onClose={() => setOpen(false)} onShare={() => void share(current)} />}
      </Sheet>
    </section>
  );
}

function FilterChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn("hit relative h-9 shrink-0 rounded-full border px-3.5 text-[13px] sm:h-10 sm:px-4 sm:text-[14px] font-medium transition-colors", on ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-fg hover:border-fg-3")}
    >
      {children}
    </button>
  );
}

function StatusBadge({ status, className }: { status: PublicVehicle["status"]; className?: string }) {
  if (status === "AVAILABLE") return null;
  return (
    <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-[11.5px] sm:h-7 sm:px-3 sm:text-[12.5px] font-bold shadow-sm", status === "SOLD" ? "bg-[#161615] text-white" : "bg-amber text-[#3D2A00]", className)}>
      {STATUS_LABEL[status]}
    </span>
  );
}

function VehicleCard({ v, onOpen }: { v: PublicVehicle; onOpen: () => void }) {
  const sold = v.status === "SOLD";
  const line = vehicleLine(v);
  return (
    <button type="button" onClick={onOpen} className="group grid w-full content-start gap-1.5 text-left sm:gap-2">
      <ItemArt name={v.title} imageUrl={v.images[0]} emoji={KIND_EMOJI[v.kind]} className="aspect-[4/3] w-full" rounded="rounded-[16px]" dim={sold}>
        <StatusBadge status={v.status} className="absolute left-2 top-2" />
        {v.images.length > 1 && (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white sm:text-[12px]">
            <Images className="size-3.5" aria-hidden />
            {v.images.length}
            <span className="sr-only"> fotos</span>
          </span>
        )}
      </ItemArt>
      <span className="grid min-w-0 gap-0.5 px-0.5">
        <span className="line-clamp-2 text-[14px] sm:text-[15px] font-semibold leading-snug text-ink">{v.title}</span>
        {line && <span className="text-[12px] leading-snug text-fg-2 sm:text-[13px]">{line}</span>}
        {!sold && <span className="mt-0.5 text-[15px] sm:text-[16.5px] font-bold tracking-[-0.01em] text-ink">{vehiclePriceText(v.price)}</span>}
        {v.acceptsTrade && (
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-mint sm:text-[12.5px]">
            <Repeat className="size-3.5" aria-hidden />
            Aceita troca
          </span>
        )}
      </span>
    </button>
  );
}

function VehicleView({ v, url, onClose, onShare }: { v: PublicVehicle; url: string; onClose: () => void; onShare: () => void }) {
  const { store } = useStorePage();
  const sold = v.status === "SOLD";
  const talk = whatsappLink(v.whatsapp, negotiateText(v, url));
  const swap = v.acceptsTrade ? whatsappLink(v.whatsapp, tradeText(v, url)) : null;
  const digits = onlyDigits(v.phone).replace(/^55(?=\d{10,11}$)/, "");
  const call = digits ? `tel:+55${digits}` : null;
  const ping = (type: "WHATSAPP_CLICK" | "PHONE_CLICK") => track({ storeId: store.id, type, source: store.source, refId: v.id });
  const specs: { icon: ReactNode; label: string; value: string }[] = [
    { icon: <Calendar />, label: "Ano", value: v.year },
    { icon: <Gauge />, label: "Km", value: kmText(v.km) },
    { icon: <Settings2 />, label: "Câmbio", value: gearboxText(v.gearbox) },
    { icon: <Fuel />, label: "Combustível", value: fuelText(v.fuel) },
    { icon: <Palette />, label: "Cor", value: v.color },
    { icon: <Car />, label: "Tipo", value: v.kind === "OTHER" ? "" : KIND_LABEL[v.kind] },
  ].filter((s) => s.value);

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="relative bg-black">
          <PhotoGallery
            images={v.images}
            title={v.title}
            className="aspect-[4/3]"
            thumbs
            empty={<ItemArt name={v.title} emoji={KIND_EMOJI[v.kind]} className="h-[190px] w-full sm:h-[240px]" rounded="" scale={0.6} />}
          />
          <div className="absolute right-3 top-3 flex gap-2">
            <button
              type="button"
              onClick={onShare}
              aria-label="Compartilhar este veículo"
              className="hit relative grid size-9 place-items-center rounded-full bg-card text-ink shadow-[0_2px_8px_rgb(0_0_0/.18)] hover:bg-sunken"
            >
              <Share2 className="size-[17px] sm:size-[18px]" />
            </button>
            <SheetClose onClick={onClose} tone="glass" className="hit relative" />
          </div>
        </div>

        <div className="grid gap-5 p-4 sm:gap-6 sm:p-5">
          <div className="grid gap-1 sm:gap-1.5">
            <StatusBadge status={v.status} className="mb-1 w-fit" />
            <h3 className="text-[18px] sm:text-[22px] font-bold leading-tight tracking-[-0.02em] text-ink">{v.title}</h3>
            {sold ? (
              <p className="text-[13px] text-fg-2 sm:text-[15px]">Este já foi vendido. Veja os outros da loja.</p>
            ) : (
              <p className="text-[21px] sm:text-[26px] font-bold tracking-[-0.02em] text-ink">{vehiclePriceText(v.price)}</p>
            )}
            {v.status === "RESERVED" && <p className="text-[13px] text-fg-2 sm:text-[14px]">Tem um comprador na frente. Chame para saber se ainda dá para negociar.</p>}
          </div>

          {specs.length > 0 && (
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {specs.map((s) => (
                <div key={s.label} className="relative flex min-w-0 flex-col justify-center rounded-[14px] bg-sunken py-2 pl-[38px] pr-3 sm:py-2.5 sm:pl-10 [&_svg]:size-4 sm:[&_svg]:size-[18px] [&_svg]:text-fg-2">
                  <dt className="text-[12px] text-fg-2">
                    <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2">
                      {s.icon}
                    </span>
                    {s.label}
                  </dt>
                  <dd className="break-words text-[13px] font-semibold leading-tight text-ink sm:text-[14.5px]">{s.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {(v.payments.length > 0 || v.paymentNote) && (
            <Block title="Formas de pagamento" icon={<Wallet />}>
              <ul className="grid gap-1.5">
                {v.payments.map((p) => (
                  <li key={p} className="flex items-start gap-2 text-[13px] text-fg sm:text-[15px]">
                    <Check className="mt-0.5 size-4 shrink-0 text-mint sm:size-[18px]" strokeWidth={2.4} aria-hidden />
                    {VEHICLE_PAYMENTS[p]}
                  </li>
                ))}
              </ul>
              {v.paymentNote && <p className="mt-2 text-[13px] leading-snug sm:text-[14.5px] text-fg-2">{v.paymentNote}</p>}
            </Block>
          )}

          {!sold && (
            <Block title="Troca" icon={<ArrowLeftRight />}>
              <p className="text-[13px] text-fg sm:text-[15px]">{v.acceptsTrade ? v.tradeNote || "Aceita troca. Conte qual é o seu veículo." : "Não aceita troca."}</p>
            </Block>
          )}

          {v.features.length > 0 && (
            <Block title="Opcionais e estado">
              <ul className="flex flex-wrap gap-1.5 sm:gap-2">
                {v.features.map((f) => (
                  <li key={f} className="rounded-full bg-sunken px-2.5 py-1 text-[12.5px] sm:px-3 sm:py-1.5 sm:text-[13.5px] font-medium text-fg">
                    {f}
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {v.description && (
            <Block title="Sobre o veículo">
              <p className="whitespace-pre-line break-words text-[14px] leading-relaxed sm:text-[15px] text-fg">{v.description}</p>
            </Block>
          )}

          {!sold && (v.contactName || digits) && (
            <p className="text-[13px] text-fg-2 sm:text-[14px]">
              Negocie com <b className="font-semibold text-ink">{v.contactName ?? store.name}</b>
              {digits && (
                <>
                  {" · "}
                  <span className="whitespace-nowrap">{phoneText(digits)}</span>
                </>
              )}
            </p>
          )}
        </div>
      </div>

      {(talk || call) && (
        <div className="grid gap-2 border-t border-line bg-card px-4 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2.5 sm:pb-[calc(16px+env(safe-area-inset-bottom))] sm:pt-4">
          <div className="flex gap-2">
            {talk && (
              <a
                href={talk}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => ping("WHATSAPP_CLICK")}
                className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-[#25D366] px-4 text-[14.5px] sm:h-12 sm:px-5 sm:text-[15.5px] font-semibold text-[#06301A] hover:bg-[#1fbe5b]"
              >
                <WhatsAppIcon className="size-[18px] sm:size-[20px]" /> Negociar no WhatsApp
              </a>
            )}
            {call && (
              <a
                href={call}
                onClick={() => ping("PHONE_CLICK")}
                aria-label="Ligar"
                className={cn("inline-flex h-11 items-center justify-center gap-2 rounded-full bg-sunken font-semibold sm:h-12 text-ink hover:bg-raised", talk ? "w-11 shrink-0 sm:w-12" : "flex-1 text-[14.5px] sm:text-[15.5px]")}
              >
                <Phone className="size-[17px] sm:size-[19px]" />
                {!talk && "Ligar"}
              </a>
            )}
          </div>
          {swap && (
            <a
              href={swap}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => ping("WHATSAPP_CLICK")}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border-[1.5px] border-line-2 text-[14.5px] sm:h-12 sm:text-[15px] font-semibold text-ink hover:border-ink"
            >
              <Repeat className="size-4 sm:size-[18px]" /> Propor troca
            </a>
          )}
        </div>
      )}
    </>
  );
}

function Block({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-1.5 flex items-center gap-2 text-[15px] font-semibold text-ink sm:mb-2 sm:text-[16px] [&_svg]:size-4 sm:[&_svg]:size-[18px] [&_svg]:text-fg-2">
        {icon}
        {title}
      </h4>
      {children}
    </section>
  );
}
