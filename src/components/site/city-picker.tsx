"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Check, ChevronDown, MapPin, Search, X } from "lucide-react";
import { MapsPin } from "@/components/brand/maps-pin";
import { cn, normalize } from "@/lib/utils";
import { useVisibleViewport } from "@/components/site/use-visible-viewport";
import { AddressSection } from "@/components/site/address-section";
import { saveCityCookie } from "@/components/site/city-cookie";
import { shortAddress } from "@/components/site/address-store";
import { customerStore } from "@/components/site/cart/cart-storage";
import { useLocalStore } from "@/components/site/cart/local-store";
import { useCity } from "@/components/site/city-context";
import { SERVED_CITIES, SERVED_CITIES_TEXT, type ServedCity } from "@/lib/served-cities";

/** Cidades da região que ainda não têm o Vitraa (aparecem apagadas, "Indisponível") */
const SOON = [
  { name: "Bilac", available: false },
  { name: "Gabriel Monteiro", available: false },
  { name: "Braúna", available: false },
  { name: "Clementina", available: false },
  { name: "Santópolis do Aguapeí", available: false },
  { name: "Luiziânia", available: false },
  { name: "Osvaldo Cruz", available: false },
  { name: "Tupã", available: false },
  { name: "Birigui", available: false },
  { name: "Araçatuba", available: false },
] as const;


type CityRow = { name: string; uf: string; served: ServedCity | null };
const CITIES: CityRow[] = [
  ...SERVED_CITIES.map((c) => ({ name: c.name, uf: c.uf, served: c })),
  ...SOON.map((c) => ({ name: c.name, uf: "SP", served: null })),
];

/**
 * Seletor de cidade do topo. Mostra as cidades da região; as que ainda não têm o
 * Vitraa aparecem apagadas com o selo "Indisponível".
 * - "chip": pílula dentro da busca (desktop), abre um balão ancorado;
 * - "title": "Rinópolis, SP ⌄" no topo do celular, abre uma folha de baixo.
 */
export function CityPicker({ variant }: { variant: "chip" | "title" }) {
  const city = useCity();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<{ top: number; right: number } | null>(null);
  // com endereço salvo, o topo mostra a rua (como nos apps de entrega)
  const street = shortAddress(useLocalStore(customerStore).address.trim());
  // folha do celular: com o teclado aberto, ela sobe e fica inteira acima dele
  const visible = useVisibleViewport(open && variant === "title");
  const place = () => {
    const r = trigger.current?.getBoundingClientRect();
    if (r) setAnchor({ top: r.bottom + 12, right: Math.max(12, window.innerWidth - r.right - 8) });
  };

  useEffect(() => {
    if (!open || variant !== "chip") return;
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, variant]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {variant === "chip" ? (
        <button
          ref={trigger}
          type="button"
          onClick={() => {
            place();
            setOpen((o) => !o);
          }}
          aria-haspopup="dialog"
          aria-expanded={open}
          title={street ? "Trocar endereço" : "Trocar cidade"}
          className={cn(
            "mr-1 hidden h-8 shrink-0 items-center gap-1.5 rounded-full pl-2.5 pr-2 text-[13px] font-medium text-ink transition-colors lg:inline-flex",
            open ? "bg-raised" : "bg-sunken hover:bg-raised",
          )}
        >
          <MapsPin className="h-[17px] w-auto shrink-0" />
          <span className="max-w-[160px] truncate">{street || city.name}</span>
          <ChevronDown className={cn("size-3.5 text-fg-2 transition-transform duration-200", open && "rotate-180")} strokeWidth={2.4} />
        </button>
      ) : (
        <button
          ref={trigger}
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          className="hit-y relative inline-flex h-10 min-w-0 max-w-full items-center gap-[7px] rounded-full bg-card px-[13px] text-[14.5px] font-semibold tracking-[-0.02em] text-ink shadow-float transition-transform active:scale-[.97]"
        >
          <MapsPin className="h-[18px] w-auto shrink-0" />
          <span className="truncate">{street || `${city.name}, ${city.uf}`}</span>
          <ChevronDown className="size-3.5 shrink-0 text-fg-2" strokeWidth={2.4} />
        </button>
      )}

      {open &&
        createPortal(
          variant === "chip" ? (
            <div className="fixed inset-0 z-[70]" onMouseDown={() => setOpen(false)}>
              <div
                className="popover-in absolute w-[360px] origin-top-right"
                style={anchor ? { top: anchor.top, right: anchor.right } : { visibility: "hidden" }}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <CityPanel onClose={() => setOpen(false)} className="rounded-[26px] shadow-[0_24px_60px_-12px_rgb(0_0_0/.25),0_0_0_1px_rgb(0_0_0/.04)]" />
              </div>
            </div>
          ) : (
            <div
              className="fixed inset-0 z-[70] flex items-end bg-black/30 backdrop-blur-[2px]"
              style={visible}
              onClick={() => setOpen(false)}
            >
              <div className="sheet-up flex max-h-[calc(100%-12px)] w-full flex-col" onClick={(e) => e.stopPropagation()}>
                <CityPanel
                  onClose={() => setOpen(false)}
                  sheet
                  className={cn("min-h-0 rounded-t-[22px]", visible ? "pb-3" : "pb-[max(16px,env(safe-area-inset-bottom))]")}
                />
              </div>
            </div>
          ),
          document.body,
        )}
    </>
  );
}

function CityPanel({
  onClose,
  sheet,
  className,
}: {
  onClose: () => void;
  sheet?: boolean;
  className?: string;
}) {
  const [q, setQ] = useState("");
  const [tried, setTried] = useState<string | null>(null);
  const city = useCity();
  const router = useRouter();
  const [switching, startSwitch] = useTransition();
  /** troca a vitrine: cookie lido pelo servidor; o endereço salvo era da outra cidade */
  const choose = (c: ServedCity) => {
    if (c.slug === city.slug) return onClose();
    saveCityCookie(c.slug);
    const prefs = customerStore.get();
    if (prefs.address || prefs.reference) customerStore.set({ ...prefs, address: "", reference: "" });
    startSwitch(() => {
      router.refresh();
      onClose();
    });
  };
  const titleId = useId();
  const nq = normalize(q.trim());
  const list = CITIES.filter((c) => !nq || normalize(c.name).includes(nq));

  return (
    <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={cn("flex flex-col gap-3 bg-card p-4", className)}>
      {sheet && <span aria-hidden className="mx-auto -mt-1 mb-0 h-1 w-9 shrink-0 rounded-full bg-line-2" />}
      <div className="flex shrink-0 items-start justify-between gap-3 px-1">
        <div className="grid gap-0.5">
          <h2 id={titleId} className={cn("font-semibold tracking-[-0.02em] text-ink", sheet ? "text-[16px]" : "text-[19px]")}>
            Onde você está?
          </h2>
          <p className={cn("leading-snug text-fg-2", sheet ? "text-[12.5px]" : "text-[13px]")}>Por enquanto o Vitraa funciona em {SERVED_CITIES_TEXT}.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className={cn("hit relative grid shrink-0 place-items-center rounded-full bg-sunken text-fg-2 transition-colors hover:bg-raised hover:text-ink", sheet ? "size-8" : "size-9")}
        >
          <X className={sheet ? "size-4" : "size-[18px]"} />
        </button>
      </div>

      <AddressSection onSaved={onClose} />

      <h3 className="-mb-1 shrink-0 px-1 text-[12.5px] font-semibold text-fg-2 md:text-[13px]">Cidade</h3>
      <label className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-sunken px-3.5 text-fg-2 focus-within:text-ink focus-within:ring-[1.5px] focus-within:ring-ink">
        <Search className="size-4 shrink-0" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar cidade"
          aria-label="Buscar cidade"
          className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-fg-3 md:text-[15px]"
        />
      </label>

      <ul className={cn("no-scrollbar -mx-1 grid min-h-0 gap-0.5 overflow-y-auto px-1", sheet ? "max-h-[40dvh]" : "max-h-[260px]")}>
        {list.map((c) => {
          const available = c.served !== null;
          const current = c.served?.slug === city.slug;
          return (
            <li key={c.name}>
              <button
                type="button"
                aria-disabled={!available || switching}
                aria-current={current ? "location" : undefined}
                onClick={() => (c.served ? choose(c.served) : setTried(c.name))}
                className={cn(
                  "flex w-full items-center rounded-[18px] text-left transition-colors",
                  sheet ? "h-12 gap-2.5 px-2.5" : "h-14 gap-3 px-3",
                  current ? "bg-sunken" : available ? "hover:bg-hover" : "cursor-not-allowed hover:bg-hover/60",
                )}
              >
                <span
                  className={cn(
                    "grid shrink-0 place-items-center rounded-full",
                    sheet ? "size-8" : "size-9",
                    current ? "bg-card shadow-float" : "bg-sunken",
                  )}
                >
                  {available ? <MapsPin className={cn("w-auto", sheet ? "h-4" : "h-[18px]")} /> : <MapPin className={cn("text-fg-3", sheet ? "size-4" : "size-[17px]")} strokeWidth={2} />}
                </span>
                <span className={cn("grid min-w-0 flex-1 leading-tight", !available && "opacity-45")}>
                  <b className={cn("truncate font-semibold text-ink", sheet ? "text-[14px]" : "text-[15px]")}>{c.name}</b>
                  <small className={cn("text-fg-2", sheet ? "text-[11.5px]" : "text-[12px]")}>{c.uf}</small>
                </span>
                {available && !current ? (
                  <span className="shrink-0 rounded-full bg-ink px-3 py-1.5 text-[12px] font-semibold text-on-ink">
                    {switching ? "Trocando…" : "Ver lojas"}
                  </span>
                ) : available ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-ink md:text-[12.5px]">
                    <span className="live-pulse" aria-hidden />
                    Você está aqui
                    <span className="grid size-5 place-items-center rounded-full bg-ink text-on-ink">
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-sunken px-2.5 py-1 text-[11.5px] font-semibold text-fg-3">Indisponível</span>
                )}
              </button>
            </li>
          );
        })}
        {list.length === 0 && (
          <li className="px-3 py-6 text-center text-[12.5px] text-fg-3 md:text-[13.5px]">Ainda não chegamos aí. Novas cidades em breve.</li>
        )}
      </ul>

      <p aria-live="polite" className={cn("min-h-[18px] shrink-0 px-1 text-center text-[12px] md:text-[12.5px]", tried ? "text-ink" : "text-fg-3")}>
        {tried ? `Ainda não chegamos em ${tried}. Em breve!` : "Novas cidades da região em breve."}
      </p>
    </div>
  );
}
