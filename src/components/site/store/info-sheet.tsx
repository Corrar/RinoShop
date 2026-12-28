"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Bike, Check, ChevronRight, Clock, Copy, CreditCard, Globe, MapPin, Navigation, Phone, Store as StoreIcon } from "lucide-react";
import type { EventSource } from "@/lib/constants";
import { WEEKDAYS } from "@/lib/constants";
import { unknownHours } from "@/lib/hours";
import { cn } from "@/lib/utils";
import { useStorePage } from "@/components/site/cart/cart-context";
import { deliveryLabel, pickupHint, pickupLabel } from "@/lib/verticals";
import { deliveryFeeText, deliveryTime, feeRangeText } from "@/components/site/cart/cart-ui";
import { deliveryFeeRange, paymentsText } from "@/lib/cart";
import { SocialIcon, WhatsAppIcon } from "@/components/site/icons";
import { copyText } from "@/components/site/copy-code-button";
import { track, type TrackPayload } from "@/components/site/track";
import { StoreMap } from "./store-map";
import { schoolPlace } from "./store-tag";
import { Sheet, SheetHeader } from "./sheet";
import type { StoreContacts, StoreInfoData } from "./types";

/** Sem valor no meio, o texto da faixa já é "Taxa conforme o bairro" */
function feeByZone(store: Parameters<typeof deliveryFeeRange>[0]): string {
  const range = deliveryFeeRange(store);
  return range?.max == null ? feeRangeText(range) : `${feeRangeText(range)}, conforme o bairro`;
}

/** Sheet "Informações da loja": status, entrega, endereço, horários, contatos e pagamento */
export function InfoSheet({ info, tags }: { info: StoreInfoData; tags: string[] }) {
  const { infoOpen, closeInfo, store } = useStorePage();
  const titleId = useId();
  const c = info.contacts;
  const order = [1, 2, 3, 4, 5, 6, 0];

  // loja ainda sem pino exato: ao abrir a ficha, o servidor procura o endereço e o pino aparece aqui mesmo
  const [geo, setGeo] = useState(info.geo);
  const askedGeo = useRef(false);
  useEffect(() => {
    if (!infoOpen || (geo && !geo.approx) || !info.address || askedGeo.current) return;
    askedGeo.current = true;
    fetch(`/api/loja/${encodeURIComponent(store.slug)}/geo`)
      .then((r) => (r.ok ? (r.json() as Promise<{ geo: StoreInfoData["geo"] }>) : null))
      .then((d) => d?.geo && setGeo(d.geo))
      .catch(() => {});
  }, [infoOpen, geo, info.address, store.slug]);

  return (
    <Sheet open={infoOpen} onClose={closeInfo} labelledBy={titleId} size="md">
      <SheetHeader title={store.name} titleId={titleId} eyebrow="Informações da loja" onClose={closeInfo} />
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5 sm:px-5 sm:pb-7">
        {/* status + atendimento */}
        <div className="mt-3 grid gap-1.5 sm:mt-4 sm:grid-cols-2 sm:gap-2">
          <InfoTile
            icon={<Clock className="size-[17px] sm:size-[18px]" />}
            tone={store.open ? "mint" : "muted"}
            title={store.open ? "Aberto agora" : unknownHours(store) ? "Horário não informado" : "Fechado agora"}
            text={unknownHours(store) ? `A loja ainda não informou.${c.whatsapp ? " Chame no WhatsApp para confirmar." : c.phone ? " Ligue para confirmar." : ""}` : store.openLabel}
          />
          {store.garage || store.school ? null : store.deliveryAvailable ? (
            <InfoTile
              icon={<Bike className="size-[17px] sm:size-[18px]" />}
              tone={!store.deliveryZones.length && store.deliveryFee === 0 ? "mint" : "default"}
              title={deliveryLabel(store.kind)}
              text={[
                store.kind === "service" ? "O profissional vai até você" : deliveryTime(store),
                store.deliveryZones.length
                  ? feeByZone(store)
                  : deliveryFeeText(store.deliveryFee, store.kind),
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          ) : (
            <InfoTile icon={<Bike className="size-[17px] sm:size-[18px]" />} tone="muted" title="Sem entrega" text="Atendimento no local" />
          )}
          {store.garage ? (
            <InfoTile icon={<StoreIcon className="size-[17px] sm:size-[18px]" />} title="Visite a loja" text="Veja os veículos de perto" />
          ) : store.school ? (
            <InfoTile icon={<StoreIcon className="size-[17px] sm:size-[18px]" />} title={schoolPlace(store)} text={store.neighborhood} />
          ) : (
            store.pickupAvailable && <InfoTile icon={<StoreIcon className="size-[17px] sm:size-[18px]" />} title={pickupLabel(store.kind)} text={pickupHint(store.kind)} />
          )}
          <InfoTile
            icon={<CreditCard className="size-[17px] sm:size-[18px]" />}
            title="Pagamento"
            text={store.garage ? "As condições estão em cada veículo" : store.school ? "A mensalidade é paga direto para a escola" : `${paymentsText(store.payments)} — direto com a loja`}
          />
        </div>

        {/* horários */}
        <Section title="Horário de funcionamento">
          <dl className="grid gap-0.5 text-[13px] sm:text-[14px]">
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
                      "flex items-center justify-between gap-3 rounded-[8px] px-3 py-1.5 sm:py-2",
                      today && "bg-sunken font-semibold",
                    )}
                  >
                    <dt className={cn("flex items-center gap-2", today ? "text-ink" : "text-fg-2")}>
                      {WEEKDAYS[d]}
                      {today && (
                        <span
                          className={cn(
                            "rounded-[4px] px-1.5 py-px text-[11.5px] font-medium",
                            store.open ? "bg-mint-soft text-mint" : "bg-coral-soft text-coral",
                          )}
                        >
                          hoje
                        </span>
                      )}
                    </dt>
                    <dd className={cn("text-[13px] tabular-nums sm:text-[13.5px]", slots.length ? "text-ink" : "text-fg-3")}>
                      {slots.length ? slots.map(([a, b]) => (a === b ? "24 horas" : `${a}–${b}`)).join(" · ") : "Fechado"}
                    </dd>
                  </div>
                );
              })}
          </dl>
        </Section>

        {/* contatos: ações rápidas + cartão com cada canal (número à vista, copiar) */}
        <Section title="Fale com a loja">
          <ContactCard storeId={store.id} source={store.source} c={c} />
        </Section>

        {/* localização: mapa com o pino da loja (ou o endereço, se ainda não localizado) */}
        {info.address && (
          <Section title="Onde fica">
            {geo ? (
              <StoreMap
                lat={geo.lat}
                lng={geo.lng}
                approx={geo.approx}
                name={store.name}
                open={unknownHours(store) ? null : store.open}
                street={info.street}
                neighborhood={info.neighborhood}
                mapsUrl={c.maps}
                storeId={store.id}
                source={store.source}
              />
            ) : (
              <div className="flex items-start gap-3 rounded-[20px] bg-card p-3.5 shadow-float sm:rounded-[22px] sm:p-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken sm:size-10">
                  <MapPin className="size-[17px] sm:size-[18px] text-coral" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] leading-snug text-ink sm:text-[14px]">{info.address}</p>
                  {c.maps && (
                    <a
                      href={c.maps}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => track({ storeId: store.id, type: "MAP_CLICK", source: store.source })}
                      className="hit relative mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[13px] font-medium text-on-ink"
                    >
                      <Navigation className="size-3.5" /> Como chegar
                    </a>
                  )}
                </div>
              </div>
            )}
          </Section>
        )}

        {/* sobre */}
        {(info.description || tags.length > 0) && (
          <Section title="Sobre">
            {info.description && <p className="whitespace-pre-line break-words text-[13px] leading-relaxed text-fg-2 sm:text-[14px]">{info.description}</p>}
            {tags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {tags.slice(0, 12).map((t) => (
                  <a
                    key={t}
                    href={`/buscar?q=${encodeURIComponent(t)}`}
                    className="rounded-full border border-line-2 px-2.5 py-1 text-[12px] text-fg-2 sm:px-3 sm:text-[13px] transition-colors hover:border-coral hover:text-coral"
                  >
                    #{t}
                  </a>
                ))}
              </div>
            )}
          </Section>
        )}
        <p className="mt-5 text-[12px] text-fg-2 sm:mt-6 sm:text-[12.5px]">
          No Vitraa desde {info.since} · Faixa de preço{" "}
          <span className="tracking-wider text-ink">
            {"$".repeat(info.priceLevel)}
            <span className="text-fg-3/60">{"$".repeat(Math.max(0, 4 - info.priceLevel))}</span>
          </span>
        </p>
      </div>
    </Sheet>
  );
}

/** Botões principais (WhatsApp e Ligar) e a lista de canais com o contato à vista */
function ContactCard({ storeId, source, c }: { storeId: string; source: EventSource; c: StoreContacts }) {
  const rows = [
    c.phone && c.phoneLabel && { key: "tel", icon: <Phone className="size-[17px]" />, label: "Telefone", value: c.phoneLabel, href: c.phone, type: "PHONE_CLICK" as const, copy: c.phoneLabel },
    c.whatsapp && c.whatsappLabel && { key: "wa", icon: <WhatsAppIcon className="size-[17px]" />, label: "WhatsApp", value: c.whatsappLabel, href: c.whatsapp, type: "WHATSAPP_CLICK" as const, external: true, copy: c.whatsappLabel },
    ...c.socials.map((s) => ({ key: s.key, icon: <SocialIcon network={s.key} className="size-[17px]" />, label: s.name, value: s.label, href: s.href, type: "INSTAGRAM_CLICK" as const, refId: s.key, external: true })),
    c.website && { key: "web", icon: <Globe className="size-[17px]" />, label: "Site", value: c.websiteLabel ?? c.website, href: c.website, external: true },
  ].filter(Boolean) as { key: string; icon: React.ReactNode; label: string; value: string; href: string; type?: TrackPayload["type"]; refId?: string; external?: boolean; copy?: string }[];
  if (!rows.length && !c.whatsapp && !c.phone) return <p className="text-[13px] text-fg-3 sm:text-[14px]">A loja ainda não informou os contatos.</p>;
  const ping = (type?: TrackPayload["type"], refId?: string) => type && track({ storeId, type, source, refId });

  return (
    <div className="grid gap-2 sm:gap-2.5">
      {(c.whatsapp || c.phone) && (
        <div className={cn("grid gap-2", c.whatsapp && c.phone && "grid-cols-2")}>
          {c.whatsapp && (
            <a
              href={c.whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => ping("WHATSAPP_CLICK")}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#25D366] text-[14.5px] sm:h-12 sm:text-[15px] font-semibold text-[#06301A] shadow-[0_8px_18px_-8px_rgb(37_211_102/.7)] transition-transform active:scale-[.97]"
            >
              <WhatsAppIcon className="size-[18px] sm:size-[19px]" /> WhatsApp
            </a>
          )}
          {c.phone && (
            <a
              href={c.phone}
              onClick={() => ping("PHONE_CLICK")}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-card text-[14.5px] sm:h-12 sm:text-[15px] font-medium text-ink shadow-float transition-transform active:scale-[.97]"
            >
              <Phone className="size-[17px] sm:size-[18px]" /> Ligar
            </a>
          )}
        </div>
      )}
      {rows.length > 0 && (
        <ul className="overflow-hidden rounded-[20px] bg-card shadow-float sm:rounded-[22px]">
          {rows.map((r, i) => (
            <li key={r.key} className={cn("flex items-center gap-1 pr-2", i > 0 && "border-t border-line")}>
              <a
                href={r.href}
                target={r.external ? "_blank" : undefined}
                rel={r.external ? "noopener noreferrer" : undefined}
                onClick={() => ping(r.type, r.refId)}
                className="group flex min-w-0 flex-1 items-center gap-3 py-2 pl-3 sm:py-3 sm:pl-3.5"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-ink sm:size-10">{r.icon}</span>
                <span className="grid min-w-0 leading-tight">
                  <small className="text-[12px] text-fg-2">{r.label}</small>
                  <b className="truncate text-[14px] font-semibold tabular-nums sm:text-[15px] text-ink group-hover:underline">{r.value}</b>
                </span>
              </a>
              {r.copy ? <CopyChip text={r.copy} /> : <ChevronRight className="mr-2 size-4 shrink-0 text-fg-3" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CopyChip({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        }
      }}
      aria-label={`Copiar ${text}`}
      className={cn(
        "hit relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] sm:h-9 sm:text-[12.5px] font-medium transition-colors",
        done ? "bg-mint-soft text-mint" : "bg-sunken text-fg-2 hover:bg-raised hover:text-ink",
      )}
    >
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {done ? "Copiado" : "Copiar"}
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5 sm:mt-6">
      <h3 className="mb-2 text-[15px] sm:mb-2.5 sm:text-[16px] font-semibold text-ink">{title}</h3>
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
    <div className="flex items-start gap-2.5 rounded-[18px] bg-card p-3 sm:gap-3 sm:p-3.5">
      <span
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-full sm:size-9",
          tone === "mint" ? "bg-mint-soft text-mint" : tone === "muted" ? "bg-sunken text-fg-3" : "bg-sunken text-fg-2",
        )}
      >
        {icon}
      </span>
      <div className="min-w-0 leading-tight">
        <p className="text-[13px] font-medium text-ink sm:text-[14px]">{title}</p>
        <p className={cn("mt-0.5 text-[12.5px] sm:text-[13px]", tone === "mint" ? "text-mint" : "text-fg-2")}>{text}</p>
      </div>
    </div>
  );
}
