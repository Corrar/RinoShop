"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { CircleCheck, CircleX, Loader2, LocateFixed, Milestone, Navigation, Play } from "lucide-react";
import { ISSUE } from "@/components/motoboy-app/deliveries/live-map";
import { browserLocator, CHECKING, type LocatorState } from "@/components/motoboy-app/deliveries/locator";
import { createRouter, type Router } from "@/components/motoboy-app/deliveries/route";
import { NavMap, type Stop } from "@/components/motoboy-app/nav/nav-map";
import type { Fix } from "@/components/motoboy-app/nav/ride";
import { card, inkButton, Note, page, PageHead, softButton, textButton } from "@/components/motoboy/ui";
import { useBox } from "@/components/site/map-tiles";
import { Field, Input, Select } from "@/components/ui/field";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { distanceText, type Point } from "@/lib/distance";
import type { TrialAnswer, TrialEnd, TrialMiss } from "@/lib/map-trial";
import { decodePath, lineOf, type Line, type RouteAnswer, type RoutePath } from "@/lib/route-text";
import type { ServedCity } from "@/lib/served-cities";
import { cn } from "@/lib/utils";
import { fixAt, STEP_M } from "./simulate";

/* Teste do mapa com endereço digitado: a busca, a rota e a navegação são as do app. Nada do que se digita fica no aparelho */

/** a posição só liga no toque, e a escolha não fica guardada */
const locator = browserLocator({ wanted: () => false, remember: () => {} });

/** o servidor aceita um pedido a cada 2 s */
const GAP_MS = 2_200;
let answeredAt = 0;
/** null = sem internet, ou a resposta não é do Vitraa (a entrada da Vercel venceu) */
async function ask(city: string, from: string | Point, to: string | Point): Promise<TrialAnswer | null> {
  const wait = answeredAt + GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  try {
    const r = await fetch("/api/teste-mapa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ city, from, to }), cache: "no-store", signal: AbortSignal.timeout?.(40_000) });
    return r.ok ? ((await r.json()) as TrialAnswer) : null;
  } catch {
    return null;
  } finally {
    answeredAt = Date.now();
  }
}

type Miss = NonNullable<TrialMiss> | "net";
const NO_KEY = "Falta ligar a chave do mapa na prévia";
const MISS: Record<Miss, string> = {
  off: NO_KEY,
  wait: "Pedidos muito seguidos. Espere um pouco e tente de novo.",
  limit: "Este teste chegou ao limite de hoje.",
  error: "O serviço do mapa não respondeu. Tente de novo daqui a pouco.",
  far: "O lugar de partida está longe desta cidade. Escolha a cidade certa ou use “Simular a viagem”.",
  noway: "Achou os dois lugares, mas não achou um caminho entre eles.",
  net: "Não deu para falar com o Vitraa. Confira a internet e, se continuar, abra a página de novo.",
};

const FOUND: Record<Exclude<TrialEnd["how"], null>, { text: string; tone: "good" | "wait" | "bad"; more?: string }> = {
  number: { text: "Achou o número", tone: "good" },
  street: { text: "Achou só a rua", tone: "wait", more: "O ponto no mapa é da rua, não da casa." },
  none: { text: "Não achou", tone: "bad", more: "Confira o nome da rua e a cidade." },
  unread: { text: "Não achou", tone: "bad", more: "Comece com Rua, Avenida ou Travessa. Exemplo: Rua das Flores, 120." },
  point: { text: "Onde você está", tone: "good" },
  error: { text: "O serviço do mapa não respondeu", tone: "bad" },
};
const TONE = { good: "text-mint-deep", wait: "text-amber-deep", bad: "text-coral-deep" };

function EndRow({ label, end }: { label: string; end: TrialEnd }) {
  if (!end.how) return null;
  const { text, tone, more } = FOUND[end.how];
  const Icon = tone === "good" ? CircleCheck : tone === "wait" ? Milestone : CircleX;
  return (
    <li className="flex items-start gap-2.5">
      <Icon className={cn("mt-0.5 size-5 shrink-0", TONE[tone])} aria-hidden />
      <p className="min-w-0 text-[14px] leading-snug text-fg-2 [overflow-wrap:anywhere]">
        {label}: <b className={cn("font-semibold", TONE[tone])}>{text}</b>
        {end.asked && <span className="block text-[13px]">Procurou por “{end.asked}”</span>}
        {more && <span className="block text-[13px]">{more}</span>}
      </p>
    </li>
  );
}

const kmText = (meters: number) => distanceText(meters / 1000) ?? `${Math.round(meters / 1000)} km`;

/** uma só entrega no roteador do app */
const TRIP = "teste";
type Trace = { city: ServedCity; answer: TrialAnswer };
type Riding = { kind: "real"; router: Router } | { kind: "sim"; line: Line; at: number; fix: Fix };
const never = () => () => {};
const nothing = () => {};

export function MapTrial({ ready, cities }: { ready: boolean; cities: readonly ServedCity[] }) {
  const [city, setCity] = useState(cities[0]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [fromMe, setFromMe] = useState(false);
  const [trace, setTrace] = useState<Trace | null>(null);
  const [miss, setMiss] = useState<Miss | null>(null);
  const [busy, setBusy] = useState(false);
  const me = useSyncExternalStore(locator.subscribe, locator.get, () => CHECKING);
  useEffect(() => locator.open(), []);

  /** mudou o que foi pedido: o resultado de antes não vale mais */
  const change = (set: () => void) => {
    set();
    setTrace(null);
    setMiss(null);
  };

  const result = useRef<HTMLElement>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const start = fromMe ? me.fix && { lat: me.fix.lat, lng: me.fix.lng } : from.trim();
    if (busy || !start || !to.trim()) return;
    (document.activeElement as HTMLElement | null)?.blur();
    setBusy(true);
    setTrace(null);
    setMiss(null);
    const answer = await ask(city.slug, start, to.trim());
    setBusy(false);
    if (answer) setTrace({ city, answer });
    setMiss(answer ? (answer.route ? null : answer.why) : "net");
    requestAnimationFrame(() => result.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  }

  /* navegação */
  const [riding, setRiding] = useState<Riding | null>(null);
  const [navMiss, setNavMiss] = useState<Miss | null>(null);
  const [fast, setFast] = useState(false);
  const [simLeft, setSimLeft] = useState<number | null>(null);
  const traced = trace?.answer.route ?? null;
  const sim = riding?.kind === "sim" ? riding : null;
  const router = riding?.kind === "real" ? riding.router : null;
  const leave = () => {
    setRiding(null);
    if (!fromMe) locator.turnOff();
  };
  useBackToClose(riding !== null, leave);

  const navigate = (t: Trace, route: RoutePath) => {
    locator.turnOn();
    setNavMiss(null);
    setRiding({
      kind: "real",
      router: createRouter({
        now: () => Date.now(),
        visible: () => document.visibilityState === "visible",
        ask: async ({ from }): Promise<RouteAnswer> => {
          const a = from && (await ask(t.city.slug, { lat: from.lat, lng: from.lng }, route.to));
          const why = !a ? "net" : a.route ? null : a.why;
          setNavMiss(why);
          // o destino vai como ponto: se era só a rua, continua sendo
          if (a && a.route) return { route: { ...a.route, exact: route.exact } };
          return { route: null, why: why === "net" ? "error" : why === "far" || why === "noway" || why === null ? "unfound" : why };
        },
      }),
    });
  };
  const simulate = (route: RoutePath) => {
    const line = lineOf(decodePath(route.path));
    setSimLeft(null);
    setFast(false);
    setRiding({ kind: "sim", line, at: 0, fix: fixAt(line, 0, Date.now()) });
  };

  useEffect(() => router?.want(me.fix ? { orderId: TRIP, leg: "door", from: me.fix } : null), [router, me]);
  useEffect(() => {
    if (!router) return;
    const wake = () => router.wake();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      router.pause();
    };
  }, [router]);
  const mine = useSyncExternalStore(router?.subscribe ?? never, () => router?.route(TRIP) ?? null, () => null);
  const mineLeft = useSyncExternalStore(router?.subscribe ?? never, () => (mine ? (router?.meters(TRIP) ?? null) : null), () => null);

  const simulating = sim !== null;
  useEffect(() => {
    if (!simulating) return;
    const step = fast ? STEP_M * 3 : STEP_M;
    const id = setInterval(() => {
      const now = Date.now();
      setRiding((r) => (r?.kind === "sim" && r.fix.speed ? { ...r, at: r.at + step, fix: fixAt(r.line, r.at + step, now, step) } : r));
    }, 1_000);
    return () => clearInterval(id);
  }, [simulating, fast]);
  const ended = sim?.fix.speed === 0;

  const [setBar, bar] = useBox();
  const ends = trace?.answer;
  const stops: Stop[] = [];
  if (ends?.from.at && ends.from.how !== "point") stops.push({ id: "partida", kind: "store", label: "Partida", ...ends.from.at });
  if (ends?.to.at) stops.push({ id: "entrega", kind: "door", label: "Entrega", current: true, ...ends.to.at });
  // saindo de outro lugar, a linha do teste não é o caminho de quem está com o celular
  const route = router ? (mine ?? (fromMe ? traced : null)) : traced;
  const left = sim ? simLeft : mineLeft;

  return (
    <main className={page}>
      <div className={riding ? "hidden" : "contents"}>
        <PageHead title="Teste do mapa" sub="Escreva dois endereços de verdade e veja se o mapa acha. Esta página só existe na prévia do Vitraa." />
        {!ready && (
          <Note>
            <b className="font-semibold">{NO_KEY}</b>
            <p>Na Vercel, a variável GEOAPIFY_KEY precisa valer também para “Preview”. Depois, publique a prévia de novo.</p>
          </Note>
        )}
        <form onSubmit={submit} autoComplete="off" className={cn(card, "grid grid-cols-[minmax(0,1fr)] gap-4")}>
          <Field label="Cidade" htmlFor="cidade">
            <Select id="cidade" value={city.slug} onChange={(e) => change(() => setCity(cities.find((c) => c.slug === e.target.value) ?? city))} className="h-12! text-[16px]!">
              {cities.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name} ({c.uf})
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-1.5">
            {fromMe ? (
              <>
                <p className="text-[13px] font-medium text-fg-2">Endereço de partida</p>
                <MePlace me={me} />
              </>
            ) : (
              <Field label="Endereço de partida" htmlFor="partida">
                <Input id="partida" value={from} onChange={(e) => change(() => setFrom(e.target.value))} placeholder="Rua das Flores, 120" maxLength={200} autoComplete="off" enterKeyHint="next" className="h-12! text-[16px]!" />
              </Field>
            )}
            <button
              type="button"
              className={cn(textButton, "justify-self-start")}
              onClick={() =>
                change(() => {
                  setFromMe(!fromMe);
                  if (fromMe) locator.turnOff();
                  else locator.turnOn();
                })
              }
            >
              {fromMe ? "Digitar o endereço" : <><LocateFixed className="size-4" aria-hidden /> Usar onde estou</>}
            </button>
          </div>
          <Field label="Endereço de entrega" htmlFor="entrega">
            <Input id="entrega" value={to} onChange={(e) => change(() => setTo(e.target.value))} placeholder="Avenida Central, 45" maxLength={200} autoComplete="off" enterKeyHint="go" className="h-12! text-[16px]!" />
          </Field>
          <button type="submit" disabled={!ready || busy || !to.trim() || (fromMe ? !me.fix : !from.trim())} className={cn(inkButton, "min-h-13! text-[16px]!")}>
            {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}
            {busy ? "Procurando…" : "Traçar rota"}
          </button>
          <p className="text-[12.5px] leading-snug text-fg-2">Para achar o lugar e o caminho, o endereço e a sua posição vão à Geoapify, sem o seu nome. O Vitraa não grava nenhum dos dois.</p>
        </form>
      </div>

      <section ref={result} aria-label="Resultado" className={riding ? "contents" : "grid scroll-mt-3 grid-cols-[minmax(0,1fr)] gap-3 empty:hidden"}>
        <div role="status" className={cn("grid gap-3 empty:hidden", riding && "hidden")}>
          {ends && (ends.from.how || ends.to.how) && (
            <ul className={cn(card, "grid gap-3")}>
              <EndRow label="Partida" end={ends.from} />
              <EndRow label="Entrega" end={ends.to} />
              {traced && (
                <li className="border-t border-line pt-3 text-[14px] text-fg-2">
                  Caminho pela rua: <b className="text-[17px] font-bold tabular-nums text-ink">{kmText(traced.meters)}</b>
                </li>
              )}
            </ul>
          )}
          {miss && <Note tone={miss === "off" || miss === "wait" ? "wait" : "bad"}>{MISS[miss]}</Note>}
        </div>
        {stops.length > 0 && (
          <div className={cn("isolate overflow-hidden bg-sunken", riding ? "fixed inset-0 z-[44]" : "h-[min(52dvh,420px)] rounded-[20px] shadow-float")}>
            <NavMap
              mode={riding ? "nav" : "idle"}
              route={route}
              before={null}
              me={sim ? sim.fix : riding || fromMe ? me.fix : null}
              stops={stops}
              target="door"
              center={trace?.city.center ?? null}
              top={0}
              bottom={riding ? bar.h : 0}
              right={riding ? 56 : 0}
              onOffRoute={router?.lost ?? nothing}
              onLeft={router ? router.left : setSimLeft}
              className="size-full"
            />
          </div>
        )}
        {trace && traced && !riding && (
          <div className="grid gap-2.5">
            <button type="button" onClick={() => navigate(trace, traced)} className={cn(inkButton, "min-h-13! text-[16px]!")}>
              <Navigation className="size-5" aria-hidden /> Navegar
            </button>
            <button type="button" onClick={() => simulate(traced)} className={cn(softButton, "min-h-13! bg-card! text-[16px]! shadow-float")}>
              <Play className="size-5" aria-hidden /> Simular a viagem
            </button>
            <p className="px-1 text-[13px] leading-snug text-fg-2">“Navegar” usa o GPS do celular e sai de onde você está. “Simular a viagem” anda sozinho pela rota, sem você sair do lugar.</p>
          </div>
        )}
      </section>

      {riding && (
        <div ref={setBar} className="fixed inset-x-0 bottom-0 z-[45] mx-auto w-full max-w-[560px] rounded-t-[28px] bg-bg shadow-pop">
          <div className="grid gap-3 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-4">
            <div role={sim ? undefined : "status"} className="min-w-0 leading-tight">
              {ended ? (
                <b className="block text-[20px] font-bold tracking-[-0.02em] text-ink">Fim do trajeto</b>
              ) : (
                left !== null && <b className="block text-[20px] font-bold tabular-nums tracking-[-0.02em] text-ink">{kmText(left)}</b>
              )}
              <p className="text-[14px] leading-snug text-fg-2">{sim ? "Simulação da viagem" : realText(me, mine, navMiss)}</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {sim && (
                <button type="button" onClick={() => (ended && traced ? simulate(traced) : setFast(!fast))} className={cn(softButton, "min-h-13! text-[16px]!")}>
                  {ended ? "Simular de novo" : fast ? "Mais devagar" : "Mais rápido"}
                </button>
              )}
              <button type="button" onClick={leave} className={cn(inkButton, "min-h-13! text-[16px]!", !sim && "col-span-2")}>
                Sair
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

/** O que a barra diz na navegação com o GPS */
function realText(me: LocatorState, route: RoutePath | null, miss: Miss | null): string {
  if (me.issue) return ISSUE[me.issue];
  if (!me.fix) return "Procurando onde você está…";
  if (miss) return miss === "far" ? "Você está longe desta cidade. Para ver a viagem daqui, saia e use “Simular a viagem”." : MISS[miss];
  return route ? "Até a entrega" : "Traçando o caminho de onde você está…";
}

function MePlace({ me }: { me: LocatorState }) {
  return (
    <p role="status" className={cn("flex min-h-12 items-center gap-2.5 rounded-[14px] bg-sunken px-3.5 py-2 text-[15px] leading-snug", me.issue ? "font-medium text-amber-deep" : "text-ink")}>
      <LocateFixed className={cn("size-5 shrink-0", me.fix && "text-mint")} aria-hidden />
      <span className="min-w-0">{me.issue ? ISSUE[me.issue] : me.fix ? `Onde você está (erro de até ${Math.max(1, Math.round(me.fix.accuracy))} m)` : "Procurando onde você está…"}</span>
    </p>
  );
}
