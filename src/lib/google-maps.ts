import type { Point } from "@/lib/distance";
import { mapsReady } from "@/lib/maps-policy";

/* O mapa do Google no navegador: a chave, o script (um por página) e só os tipos que usamos */

type Listener = { remove: () => void };
export type GMap = {
  panTo: (p: Point) => void;
  setOptions: (o: Record<string, unknown>) => void;
  moveCamera: (o: { center: Point; zoom: number }) => void;
  addListener: (name: string, fn: () => void) => Listener;
};
export type GLine = { setPath: (p: Point[]) => void; setOptions: (o: Record<string, unknown>) => void; setMap: (m: GMap | null) => void };
export type GOverlay = {
  onAdd: () => void;
  draw: () => void;
  onRemove: () => void;
  setMap: (m: GMap | null) => void;
  getPanes: () => { floatPane: HTMLElement } | null;
  getProjection: () => { fromLatLngToDivPixel: (p: unknown) => { x: number; y: number } | null; fromLatLngToContainerPixel: (p: unknown) => { x: number; y: number } | null } | undefined;
};
export type GMaps = {
  Map: new (el: HTMLElement, o: Record<string, unknown>) => GMap;
  Polyline: new (o: Record<string, unknown>) => GLine;
  OverlayView: new () => GOverlay;
  LatLng: new (lat: number, lng: number) => unknown;
};
type MapsWindow = { google?: { maps?: GMaps }; gm_authFailure?: () => void; vitraaMapa?: () => void };

/** De quem é a tela: o servidor confere antes de entregar a chave */
export type MapFor = { rider: true } | { orderId: string; token: string | null };

/** o script que não chega neste tempo fica para a próxima: a tela usa o mapa de sempre */
export const WAIT_MS = 10_000;
const RELOADED = "vitraa:mapa-recarga";

let maps: Promise<GMaps | null> | null = null;
let down = false;
const watchers = new Set<() => void>();
export const mapsDown = () => down;
/** Avisa quando o mapa para de valer depois de já estar na tela */
export function onMapsDown(fn: () => void) {
  watchers.add(fn);
  return () => void watchers.delete(fn);
}
/** O mapa não serve mais nesta página */
export function reportMapsDown() {
  if (down) return;
  down = true;
  watchers.forEach((w) => w());
}

/** Quem entrou por um link de outra página está com a política de segurança antiga: recarrega uma vez, sem atrapalhar quem digita */
function reload() {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "")) return;
  try {
    if (sessionStorage.getItem(RELOADED)) return;
    sessionStorage.setItem(RELOADED, "1");
  } catch {
    return;
  }
  location.reload();
}

/** Esta página está certa: numa próxima visita por link, pode recarregar de novo */
function forget() {
  try {
    sessionStorage.removeItem(RELOADED);
  } catch {
    // sem armazenamento: nada a apagar
  }
}

async function askKey(who: MapFor): Promise<string | null> {
  const ready = mapsReady();
  if (ready) forget();
  const owner = "rider" in who ? { for: "rider" } : { for: "order", orderId: who.orderId, ...(who.token ? { token: who.token } : {}) };
  const res = await fetch("/api/mapa", { method: "POST", headers: { "content-type": "application/json" }, cache: "no-store", body: JSON.stringify({ ...owner, ready }) });
  const data = res.ok ? ((await res.json()) as { key?: string | null; reload?: boolean }) : null;
  if (data?.reload) reload();
  return data?.key || null;
}

function loadScript(key: string): Promise<GMaps | null> {
  return new Promise((done) => {
    const w = window as unknown as MapsWindow;
    // chave recusada: o Google escreve um aviso por cima do mapa, então ele sai da tela
    w.gm_authFailure = reportMapsDown;
    w.vitraaMapa = () => done(w.google?.maps ?? null);
    if (w.google?.maps?.Map) return done(w.google.maps);
    // política antiga que passou despercebida: o mapa ficaria cinza
    document.addEventListener("securitypolicyviolation", (e) => {
      if (/^(script|img)-src/.test(e.effectiveDirective) && /google|gstatic|^eval/.test(e.blockedURI)) reportMapsDown();
    });
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=quarterly&language=pt-BR&region=BR&loading=async&callback=vitraaMapa`;
    s.async = true;
    s.nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce ?? "";
    s.onerror = () => done(null);
    document.head.append(s);
    setTimeout(() => done(w.google?.maps ?? null), WAIT_MS);
  });
}

/** O Google Maps pronto para usar, ou null: sem chave, no limite do mês, sem internet ou bloqueado. Conta uma abertura por página carregada */
export function googleMaps(who: MapFor): Promise<GMaps | null> {
  if (down) return Promise.resolve(null);
  maps ??= askKey(who)
    .then((key) => (key ? loadScript(key) : null))
    .catch(() => null)
    .then((m) => {
      // falhou: a próxima tela pode tentar de novo
      if (!m) maps = null;
      return m;
    });
  return maps;
}
