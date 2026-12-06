"use client";

import { useId } from "react";
import { Bike, Clock, CreditCard, MapPin, Navigation, Phone, Store as StoreIcon } from "lucide-react";
import { WEEKDAYS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useStorePage } from "@/components/site/cart/cart-context";
import { deliveryFeeText, deliveryTime } from "@/components/site/cart/cart-ui";
import { StoreActions } from "@/components/site/store-actions";
import { track } from "@/components/site/track";
import { Sheet, SheetHeader } from "./sheet";
import type { StoreInfoData } from "./types";

/** Sheet "Informações da loja": status, entrega, endereço, horários, contatos e pagamento */
export function InfoSheet({ info, tags }: { info: StoreInfoData; tags: string[] }) {
  const { infoOpen, closeInfo, store } = useStorePage();
  const titleId = useId();
  const c = info.contacts;
  const order = [1, 2, 3, 4, 5, 6, 0];

  return (
    <Sheet open={infoOpen} onClose={closeInfo} labelledBy={titleId} size="md">
      <SheetHeader title={store.name} titleId={titleId} eyebrow="Informações da loja" onClose={closeInfo} />
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-7">
        {/* status + atendimento */}
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <InfoTile
            icon={<Clock className="size-[18px]" />}
            tone={store.open ? "mint" : "muted"}
            title={store.open ? "Aberto agora" : "Fechado agora"}
            text={store.openLabel}
          />
          {store.deliveryAvailable ? (
            <InfoTile
              icon={<Bike className="size-[18px]" />}
              tone={store.deliveryFee === 0 ? "mint" : "default"}
              title="Entrega"
              text={[deliveryTime(store), deliveryFeeText(store.deliveryFee)].filter(Boolean).join(" · ")}
            />
          ) : (
            <InfoTile icon={<Bike className="size-[18px]" />} tone="muted" title="Sem entrega" text="Atendimento no local" />
          )}
          {store.pickupAvailable && (
            <InfoTile icon={<StoreIcon className="size-[18px]" />} title="Retirada" text="Sem taxa, no balcão da loja" />
          )}
          <InfoTile
            icon={<CreditCard className="size-[18px]" />}
            title="Pagamento"
            text="Pix, cartão ou dinheiro — direto com a loja"
          />
        </div>

        {/* endereço */}
        {info.address && (
          <Section title="Endereço">
            <div className="flex items-start gap-3 rounded-[20px] bg-sunken p-4">
              <MapPin className="mt-0.5 size-[18px] shrink-0 text-coral" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] leading-snug">{info.address}</p>
                {c.maps && (
                  <a
                    href={c.maps}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => track({ storeId: store.id, type: "MAP_CLICK", source: store.source })}
                    className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-sky hover:underline"
                  >
                    <Navigation className="size-3.5" /> Abrir no mapa
                  </a>
                )}
              </div>
            </div>
          </Section>
        )}

        {/* horários */}
        <Section title="Horário de funcionamento">
          <dl className="grid gap-0.5 rounded-[20px] bg-sunken p-2 text-[13.5px]">
            {Object.keys(info.hours).length === 0 && <p className="px-3 py-2 text-fg-3">Horário não informado pela loja.</p>}
            {Object.keys(info.hours).length > 0 &&
              order.map((d) => {
                const slots = info.hours[String(d)] ?? [];
                const today = d === info.todayIdx;
                return (
                  <div
                    key={d}
                    aria-current={today ? "date" : undefined}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-[14px] px-3 py-2",
                      today && "bg-card font-semibold shadow-hi",
                    )}
                  >
                    <dt className={cn("flex items-center gap-2", today ? "text-fg" : "text-fg-2")}>
                      {WEEKDAYS[d]}
                      {today && (
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-px text-[10.5px] font-bold uppercase tracking-wide",
                            store.open ? "bg-mint/15 text-mint" : "bg-coral/15 text-coral",
                          )}
                        >
                          hoje
                        </span>
                      )}
                    </dt>
                    <dd className={cn("font-mono text-[12.5px] tabular-nums", slots.length ? "text-fg" : "text-fg-3")}>
                      {slots.length ? slots.map(([a, b]) => `${a}–${b}`).join(" · ") : "Fechado"}
                    </dd>
                  </div>
                );
              })}
          </dl>
        </Section>

        {/* contatos */}
        <Section title="Fale com a loja">
          <StoreActions
            storeId={store.id}
            source={store.source}
            whatsapp={c.whatsapp}
            phone={c.phone}
            maps={c.maps}
            instagram={c.instagram}
            website={c.website}
            layout="grid"
          />
          {c.phoneLabel && (
            <p className="mt-2.5 flex items-center gap-1.5 font-mono text-[12.5px] text-fg-3">
              <Phone className="size-3.5" /> {c.phoneLabel}
            </p>
          )}
        </Section>

        {/* sobre */}
        {(info.description || tags.length > 0) && (
          <Section title="Sobre">
            {info.description && <p className="text-[14px] leading-relaxed text-fg-2">{info.description}</p>}
            {tags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {tags.slice(0, 12).map((t) => (
                  <a
                    key={t}
                    href={`/buscar?q=${encodeURIComponent(t)}`}
                    className="rounded-full border-[.5px] border-line-2 px-3 py-1 text-[12.5px] text-fg-2 transition-colors hover:bg-hover hover:text-fg"
                  >
                    #{t}
                  </a>
                ))}
              </div>
            )}
          </Section>
        )}
        <p className="mt-6 text-[12px] text-fg-3">
          No RinoShop desde {info.since} · Faixa de preço{" "}
          <span className="font-mono tracking-wider text-fg-2">
            {"$".repeat(info.priceLevel)}
            <span className="text-fg-3/60">{"$".repeat(Math.max(0, 4 - info.priceLevel))}</span>
          </span>
        </p>
      </div>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2.5 font-display text-[16px] font-bold tracking-[-0.03em]">{title}</h3>
      {children}
    </section>
  );
}

function InfoTile({
  icon,
  title,
  text,
  tone = "default",
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  tone?: "default" | "mint" | "muted";
}) {
  return (
    <div className="flex items-start gap-3 rounded-[20px] bg-sunken p-3.5">
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-full",
          tone === "mint" ? "bg-mint/15 text-mint" : tone === "muted" ? "bg-card text-fg-3" : "bg-card text-fg-2",
        )}
      >
        {icon}
      </span>
      <div className="min-w-0 leading-tight">
        <p className="text-[13.5px] font-semibold">{title}</p>
        <p className={cn("mt-0.5 text-[12.5px]", tone === "mint" ? "text-mint" : "text-fg-3")}>{text}</p>
      </div>
    </div>
  );
}
