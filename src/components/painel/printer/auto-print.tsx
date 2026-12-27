"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import type { BoardOrder } from "@/lib/orders";
import { orderNumber } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { waitingToPrint } from "@/lib/printer/auto";
import { steadyTimeout } from "@/lib/steady";
import { useLocalStore } from "@/components/site/cart/local-store";
import { hasCopies } from "@/lib/printer/ticket";
import { toast } from "@/components/ui/toast";
import { choosePrinter, noList, printerNow, refreshWindows, usePrinter, whenFree } from "./device";
import { openHere } from "./open-here";
import { NEEDS_SHORTCUT, autoLock, markPrinted, onOrders, printOrder, printerStores } from "./state";

const POLL_MS = 10_000;
/** impressora sem responder: tenta de novo sozinho, sem martelar */
const RETRY_MS = 20_000;
/** o programa do Windows segura o computador acordado por 4 minutos a cada aviso */
const AWAKE_MS = 120_000;
/** com pedido parado na fila do Windows, confere mais vezes: o aviso some quando ela anda */
const QUEUE_MS = 10_000;

type WakeLock = { release(): Promise<void> };

/**
 * Impressão automática, em qualquer tela do painel. No quadro de pedidos usa a lista que ele já
 * busca; nas outras telas consulta sozinha (resposta pequena quando nada mudou). Só marca como
 * impresso depois de a impressora receber tudo: se ela estiver desligada, o pedido espera. Se parou
 * no meio, ou a página recarregou no meio, não repete sozinho (sairia em dobro): pergunta para a loja.
 */
export function AutoPrint({ slug, storeName, service, logoUrl, cnpj, team }: { slug: string; storeName: string; service: boolean; logoUrl?: string | null; cnpj?: string | null; team?: string }) {
  const stores = printerStores(slug);
  const auto = useLocalStore(stores.auto);
  const half = useLocalStore(stores.half);
  const printer = usePrinter();
  const router = useRouter();
  const pathname = usePathname();
  const onBoard = pathname === (team ? `/equipe/${team}` : "/painel/pedidos");
  const orders = useRef<BoardOrder[]>([]);
  const busy = useRef(false);
  const [waiting, setWaiting] = useState<string[]>([]);
  const [stuck, setStuck] = useState<BoardOrder[]>([]);
  const [failed, setFailed] = useState(false);

  // o que está saindo agora também está na lista de pela metade: só conta quem sobrou nela com a impressora livre
  const checkStuck = useCallback(() => {
    whenFree(() => setStuck(orders.current.filter((o) => printerStores(slug).half.get().includes(o.id)))).catch(() => {});
  }, [slug]);

  const run = useCallback(async (force = false) => {
    const s = printerStores(slug);
    const pending = () => (hasCopies(s.config.get()) ? waitingToPrint(orders.current, s.auto.get(), s.config.get().when, [...s.printed.get(), ...s.half.get()], Date.now()) : []);
    if (busy.current) return;
    // sem o atalho, cada pedido abriria uma janela e prenderia o painel: só imprime se a loja tocar
    if (!force && !printerNow().alone) {
      const list = pending();
      setWaiting(list.map((o) => orderNumber(o.number)));
      return setFailed(list.length > 0);
    }
    busy.current = true;
    const printAll = async () => {
      // relê a cada pedido: o botão Imprimir pode ter acabado de imprimir. "Mesmo assim" vale para um: se saiu, os outros seguem
      // (menos com a janela do Windows, em que é um pedido por toque)
      for (let o = pending()[0], anyway = force; o; o = pending()[0], anyway = false) await printOrder(slug, o, { name: storeName, service, logoUrl, cnpj }, true, anyway);
      setFailed(false);
    };
    try {
      // painel aberto em duas abas: só uma imprime, e nenhuma durante o teste de uma impressora nova. A outra não dá por feito: confere de novo daqui a pouco
      if (navigator.locks) await navigator.locks.request(autoLock(slug), { ifAvailable: true }, (lock) => (lock ? printAll() : undefined));
      else await printAll();
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      const list = pending();
      if (!list.length) setFailed(false);
      setWaiting(list.map((o) => orderNumber(o.number)));
      checkStuck();
    }
  }, [slug, storeName, service, logoUrl, cnpj, checkStuck]);

  useEffect(() => {
    if (auto.on) checkStuck();
  }, [auto.on, half, checkStuck]);

  useEffect(
    () =>
      auto.on
        ? onOrders((from, list) => {
            if (from !== slug) return;
            orders.current = list;
            void run();
          })
        : undefined,
    [auto.on, slug, run],
  );

  useEffect(() => {
    if (!auto.on || onBoard) return;
    let cancel = () => {};
    let stop = false;
    let version = "";
    const tick = async () => {
      try {
        const q = new URLSearchParams(version ? { v: version } : {});
        if (team) q.set("equipe", team);
        const r = await fetch(`/api/painel/pedidos?${q}`, { cache: "no-store" });
        if (r.ok) {
          const data = (await r.json()) as { unchanged?: true; version?: string; orders?: BoardOrder[] };
          version = data.version ?? "";
          if (data.orders && !stop) {
            orders.current = data.orders;
            void run();
          }
        }
      } catch {
        /* sem rede: tenta no próximo ciclo */
      }
      if (!stop) cancel = steadyTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      stop = true;
      cancel();
    };
  }, [auto.on, onBoard, team, run]);

  const left = waiting.length > 0;
  useEffect(() => {
    if (!auto.on || !left) return;
    let cancel = () => {};
    const again = () => {
      cancel = steadyTimeout(() => {
        void run();
        again();
      }, RETRY_MS);
    };
    again();
    return () => cancel();
  }, [auto.on, left, run]);

  // vale também com a automática desligada: o botão Imprimir usa a mesma impressora
  useEffect(() => ("serviceWorker" in navigator ? openHere((path) => router.push(path)) : undefined), [router]);

  // no Windows quem segura o computador acordado é o programa: vale também com a janela do painel escondida
  const windows = printer.via === "windows";
  const queued = windows && printer.queued;
  useEffect(() => {
    // o teste também pode ficar na fila, antes de a automática ser ligada
    if (!windows || !(auto.on || queued)) return;
    let cancel = () => {};
    const again = () => {
      void refreshWindows(auto.on && auto.awake);
      cancel = steadyTimeout(again, queued ? QUEUE_MS : AWAKE_MS);
    };
    again();
    return () => cancel();
  }, [auto.on, auto.awake, windows, queued]);

  // tela apagada = o Android para o painel e nada imprime
  useEffect(() => {
    const wake = (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<WakeLock> } }).wakeLock;
    if (!auto.on || !auto.awake || !wake || windows) return;
    let lock: WakeLock | null = null;
    let stop = false;
    const hold = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await wake.request("screen");
        if (stop) void next.release();
        else lock = next;
      } catch {
        /* bateria fraca ou recusado: segue sem */
      }
    };
    void hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      stop = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => {});
    };
  }, [auto.on, auto.awake, windows]);

  if (!auto.on) return null;
  const settings = team ? `/equipe/${team}/impressora` : "/painel/impressora";
  const lost = printer.state === "lost";
  const unknown = stuck.filter((o) => half.includes(o.id));
  return (
    <>
      {unknown.map((o) => (
        <Notice
          key={o.id}
          title={printer.alone ? `O pedido ${orderNumber(o.number)} pode ter saído pela metade` : `O pedido ${orderNumber(o.number)} saiu no papel?`}
          text={printer.alone ? "A impressão parou no meio. Confira o papel." : "O Windows não avisa se a janela de impressão foi cancelada."}
        >
          <button
            type="button"
            onClick={() => {
              markPrinted(slug, [o.id]);
              void run();
            }}
            className={SOFT}
          >
            Já saiu
          </button>
          <button
            type="button"
            onClick={() =>
              void printOrder(slug, o, { name: storeName, service, logoUrl, cnpj })
                .catch((e: unknown) => toast.error(e instanceof Error ? e.message : "Não deu para imprimir."))
                .finally(() => void run())
            }
            className={MAIN}
          >
            Imprimir de novo
          </button>
        </Notice>
      ))}
      {queued && !(left && (failed || lost)) && (
        <Notice title="Tem pedido parado na impressora" text="Ele já está na fila do Windows e sai sozinho quando ela voltar. Veja se está ligada, com papel e com a tampa fechada.">
          <Link href={settings} className={cn(SOFT, "inline-flex items-center")}>
            Ver impressora
          </Link>
        </Notice>
      )}
      {left && (failed || lost) && (
        <Notice
          title={waiting.length === 1 ? `O pedido ${waiting[0]} ainda não foi impresso` : `${waiting.length} pedidos esperando a impressora`}
          text={printer.state === "none" ? "Nenhuma impressora conectada neste aparelho." : !printer.alone ? NEEDS_SHORTCUT : lost ? "Toque em Reconectar e escolha a impressora." : printer.blocked ? `${printer.error} ${waiting.length === 1 ? "O pedido sai" : "Os pedidos saem"} em seguida, sem você tocar em nada.` : (printer.error ?? "Tentando de novo sozinho.")}
        >
          {printer.state === "none" ? (
            <Link href={settings} className={cn(MAIN, "inline-flex items-center")}>
              Conectar impressora
            </Link>
          ) : (
            <>
              <Link href={settings} className={cn(SOFT, "inline-flex items-center")}>
                Ajustes
              </Link>
              {lost ? (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      if (await choosePrinter(printer.via ?? "serial")) void run();
                    } catch {
                      toast.error(noList(printer.via));
                    }
                  }}
                  className={MAIN}
                >
                  Reconectar
                </button>
              ) : (
                <button type="button" onClick={() => void run(printer.blocked || !printer.alone)} className={MAIN}>
                  {printer.blocked ? "Imprimir mesmo assim" : !printer.alone ? "Imprimir agora" : "Tentar agora"}
                </button>
              )}
            </>
          )}
        </Notice>
      )}
    </>
  );
}

const MAIN = "h-11 rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink";
const SOFT = "h-11 rounded-full px-3 text-[14px] font-semibold text-fg-2 hover:text-ink";

function Notice({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-[24px] bg-card p-4 shadow-float ring-[1.5px] ring-coral/40">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-coral-soft text-coral">
        <Printer className="size-5" />
      </span>
      <p className="min-w-[180px] flex-1 text-[13.5px] leading-snug text-fg-2">
        <b className="block text-[15px] font-semibold text-ink">{title}</b>
        {text}
      </p>
      <div className="flex flex-1 items-center justify-end gap-1">{children}</div>
    </div>
  );
}
