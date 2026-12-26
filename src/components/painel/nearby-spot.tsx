"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Loader2, LocateFixed } from "lucide-react";
import { StoreMap } from "@/components/site/store/store-map";
import { markStoreSpot } from "@/app/painel/fidelidade/actions";
import { cn } from "@/lib/utils";

/**
 * Aviso perto da loja (Carteira do Google): mostra onde o app acha que a loja fica e deixa o
 * lojista marcar o ponto certo com o GPS. O endereço no mapa às vezes cai no meio da rua.
 */
export function NearbySpot({
  storeId,
  name,
  open,
  address,
  neighborhood,
  point,
}: {
  storeId: string;
  name: string;
  open: boolean;
  address: string;
  neighborhood: string;
  point: { lat: number; lng: number } | null;
}) {
  const [locating, setLocating] = useState(false);
  const [saving, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const busy = locating || saving;

  function mark() {
    if (!("geolocation" in navigator)) return setMessage({ ok: false, text: "Este aparelho não informa a localização. Tente pelo celular." });
    setMessage(null);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        start(async () => {
          const r = await markStoreSpot(coords.latitude, coords.longitude, coords.accuracy).catch(() => null);
          setMessage(r ? { ok: r.ok, text: r.message ?? "" } : { ok: false, text: "Sem conexão. Tente de novo." });
        });
      },
      (e) => {
        setLocating(false);
        setMessage({
          ok: false,
          text:
            e.code === e.PERMISSION_DENIED
              ? "Sem permissão para usar a localização. Libere nas configurações do navegador e tente de novo."
              : "Não deu para achar sua localização agora. Tente de novo em instantes.",
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  if (!address.trim())
    return (
      <p className="mt-4 rounded-[18px] bg-sunken/70 p-4 text-[13.5px] leading-snug text-fg-2">
        Para usar o aviso, sua loja precisa ter endereço.{" "}
        <Link href="/painel/loja?secao=entrega" className="font-semibold text-ink underline underline-offset-2">
          Preencher o endereço
        </Link>
      </p>
    );

  return (
    <div className="mt-4 grid gap-4">
      {point ? (
        <StoreMap key={`${point.lat},${point.lng}`} lat={point.lat} lng={point.lng} name={name} open={open} street={address} neighborhood={neighborhood} mapsUrl={null} storeId={storeId} source="DIRECT" />
      ) : (
        <p className="rounded-[18px] bg-amber-soft p-4 text-[13.5px] leading-snug text-fg">
          <b className="font-semibold text-ink">Ainda não achamos sua loja no mapa.</b> Marque o ponto pelo celular, estando na loja. Sem ele, o aviso não funciona.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={mark}
          disabled={busy}
          className={cn(
            "inline-flex h-12 items-center gap-2 rounded-full px-5 text-[14.5px] font-semibold transition-colors disabled:opacity-60 [&_svg]:size-[18px]",
            point ? "border-[1.5px] border-ink text-ink hover:bg-hover" : "bg-ink text-on-ink",
          )}
        >
          {busy ? <Loader2 className="animate-spin" /> : <LocateFixed />}
          {busy ? "Marcando…" : "Estou na loja, marcar aqui"}
        </button>
        {point && !message && <p className="min-w-0 flex-1 basis-[220px] text-[13px] leading-snug text-fg-2">O pino está no lugar certo? Se não estiver, marque de novo quando estiver na loja.</p>}
        {message && (
          <p role={message.ok ? "status" : "alert"} className={cn("min-w-0 flex-1 basis-[220px] text-[13px] font-medium leading-snug", message.ok ? "text-mint" : "text-coral")}>
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}
