"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, LocateFixed } from "lucide-react";
import { cn } from "@/lib/utils";

/** o que o GPS achou: ponto e endereço (rua e número podem vir vazios) */
export type StoreLocated = {
  lat: number;
  lng: number;
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
};

type Reverse = Omit<StoreLocated, "lat" | "lng"> & { inArea: boolean };

/**
 * "Usar a localização atual": para o lojista que está na loja. Pede o GPS, acha rua, número e
 * bairro (/api/geo/reverse) e entrega a quem preencher os campos. `onFound` devolve um aviso
 * para mostrar embaixo do botão, um erro (não preencheu nada) ou null ("Endereço preenchido").
 */
export type FoundResult = { note: string } | { error: string } | null;

export function StoreLocationButton({ onFound, className }: { onFound: (place: StoreLocated) => FoundResult; className?: string }) {
  const [state, setState] = useState<"idle" | "locating" | "done">("idle");
  const [message, setMessage] = useState<{ tone: "ok" | "warn" | "error"; text: string } | null>(null);

  // o GPS leva até 15 s: a resposta usa o onFound de agora, com os campos como estão, e não o do toque
  const found = useRef(onFound);
  useEffect(() => {
    found.current = onFound;
  });

  function fail(text: string) {
    setState("idle");
    setMessage({ tone: "error", text });
  }

  function locate() {
    if (!("geolocation" in navigator)) return fail("Este aparelho não informa a localização. Digite o endereço.");
    setMessage(null);
    setState("locating");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        try {
          const res = await fetch(`/api/geo/reverse?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`);
          const data = (await res.json().catch(() => null)) as { address?: Reverse | null; error?: string } | null;
          if (!res.ok) return fail(data?.error ?? "Não deu para achar o endereço agora. Tente de novo ou digite.");
          const a = data?.address;
          if (a && !a.inArea)
            return fail(`Você parece estar em ${[a.city, a.state].filter(Boolean).join("/") || "outra cidade"}, fora das cidades do Vitraa. Se a loja fica em outro lugar, digite o endereço.`);
          const result = found.current({
            lat,
            lng,
            street: a?.street ?? "",
            number: a?.number ?? "",
            neighborhood: a?.neighborhood ?? "",
            city: a?.city ?? "",
            state: a?.state ?? "",
          });
          if (result && "error" in result) return fail(result.error);
          setState("done");
          setMessage(result ? { tone: "warn", text: result.note } : { tone: "ok", text: "Endereço preenchido. Confira antes de seguir." });
        } catch {
          fail("Sem conexão para achar o endereço. Tente de novo ou digite.");
        }
      },
      (err) =>
        fail(
          err.code === err.PERMISSION_DENIED
            ? "Sem permissão para usar a localização. Libere nas configurações do navegador ou digite o endereço."
            : "Não deu para achar sua localização agora. Tente de novo ou digite o endereço.",
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  }

  const busy = state === "locating";
  return (
    <div className={cn("grid gap-2", className)}>
      <button
        type="button"
        onClick={locate}
        disabled={busy}
        aria-describedby={message ? "local-atual-aviso" : undefined}
        className="flex w-full items-center gap-3 rounded-[18px] border-[1.5px] border-line-2 bg-card px-3.5 py-3 text-left transition-colors hover:border-ink disabled:opacity-70"
      >
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-full", state === "done" ? "bg-ink text-on-ink" : "bg-brand/10 text-brand")}>
          {busy ? <Loader2 className="size-5 animate-spin" /> : state === "done" ? <Check className="size-5" /> : <LocateFixed className="size-5" />}
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <b className="text-[15px] font-semibold text-ink">{busy ? "Procurando a loja no mapa…" : state === "done" ? "Usar a localização de novo" : "Usar a localização atual"}</b>
          <span className="text-[13px] leading-snug text-fg-2">Está na loja agora? A gente preenche rua, número e bairro.</span>
        </span>
      </button>
      {message && (
        <p
          id="local-atual-aviso"
          role={message.tone === "error" ? "alert" : "status"}
          className={cn(
            "text-[13px] leading-snug",
            message.tone === "error" ? "font-medium text-danger-deep" : message.tone === "warn" ? "font-medium text-amber-deep" : "text-fg-2",
          )}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
