"use client";

import { useEffect } from "react";
import { createLocalStore, useLocalStore } from "@/components/site/cart/local-store";
import { distanceKm, distanceText, freshPosition, positionExpired, POSITION_TTL_MS, type Point } from "@/lib/distance";
import { Dot } from "./bits";

type Saved = { lat: number; lng: number; at: number } | null;

/** onde o aparelho estava (fica só no aparelho; ForgetPosition apaga depois de meia hora) */
const positionStore = createLocalStore<Saved>("vitraa:posicao", null, (v) => {
  const p = v as Saved;
  return p && typeof p.lat === "number" && typeof p.lng === "number" && typeof p.at === "number" ? p : null;
});

/** Guarda a posição que a pessoa acabou de dar (ex.: "Usar minha localização" no endereço) */
export function rememberPosition(lat: number, lng: number) {
  positionStore.set({ lat, lng, at: Date.now() });
}

/** Apaga do aparelho a posição vencida, mesmo nas páginas que não mostram distância (o que a política de privacidade promete) */
export function ForgetPosition() {
  useEffect(() => {
    const check = () => {
      if (positionExpired(positionStore.get())) positionStore.remove();
    };
    check();
    const id = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return null;
}

let asked = false;
/**
 * Atualiza a posição só se a pessoa já deu permissão antes: nunca abre a pergunta do navegador
 * só para mostrar distância. Uma vez por visita.
 */
function refreshIfAllowed() {
  if (asked || typeof navigator === "undefined" || !navigator.geolocation || !navigator.permissions?.query) return;
  if (freshPosition(positionStore.get())) return;
  asked = true;
  navigator.permissions
    .query({ name: "geolocation" as PermissionName })
    .then((s) => {
      if (s.state !== "granted") return;
      navigator.geolocation.getCurrentPosition(
        (pos) => rememberPosition(pos.coords.latitude, pos.coords.longitude),
        () => {},
        { enableHighAccuracy: false, maximumAge: POSITION_TTL_MS, timeout: 10_000 },
      );
    })
    .catch(() => {});
}

/** "• 1,2 km" depois do bairro, quando o aparelho sabe onde está e a loja tem endereço */
export function StoreDistance({ geo }: { geo: Point | null }) {
  const saved = useLocalStore(positionStore);
  useEffect(() => {
    if (geo) refreshIfAllowed();
  }, [geo]);
  const me = freshPosition(saved);
  const text = geo && me ? distanceText(distanceKm(me, geo)) : null;
  if (!text) return null;
  return (
    <>
      <Dot />
      <span className="shrink-0" aria-label={`a ${text} de você`}>
        {text}
      </span>
    </>
  );
}
