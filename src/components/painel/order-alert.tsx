"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { orderNumber } from "@/lib/constants";
import { toast } from "@/components/ui/toast";
import { raiseSeen, seedSeen, seenNumber } from "./order-seen";
import { pauseKey } from "@/lib/order-pause";
import type { EnrollmentDesk } from "@/lib/enrollments";
import type { QuoteDesk } from "@/lib/queries/quote-desk";
import { announceEnrollment, seedEnrollments } from "./enrollments-alert";
import { announceQuote, seedQuotes } from "./quotes-alert";
import { notify, playChime, unlockSound } from "./order-sound";
import { pollOutcome, toastSignedOut } from "./poll-outcome";

/**
 * Aviso de pedido novo em qualquer página do painel (o quadro em /painel/pedidos
 * tem o seu próprio). Consulta a cada 15 s; quando há um pedido novo com número maior
 * que o último visto, toca o som e mostra um aviso. A contagem só atualiza o menu: ela
 * fica igual quando um pedido é aceito e outro chega. Orçamento novo avisa do mesmo jeito, e
 * qualquer mudança neles atualiza a página (menu, abas e a lista de orçamentos). Matrícula também. Sessão encerrada
 * também avisa: sem isso, o som e a impressão paravam sem ninguém saber.
 */
export function OrderAlert({
  initialCount,
  slug,
  lastNumber,
  quotes,
  enrollments,
  pause,
  doors,
  team,
}: {
  initialCount: number;
  /** endereço da loja: cada loja tem a sua sequência de números */
  slug: string;
  /** número do último pedido da loja quando a página foi montada */
  lastNumber: number;
  /** orçamentos da loja quando a página foi montada */
  quotes: QuoteDesk;
  /** matrículas da loja quando a página foi montada */
  enrollments: EnrollmentDesk;
  /** "recebendo|volta às" de quando a página foi montada: mudou (a pausa venceu ou foi mexida em outro aparelho), a página atualiza */
  pause?: string;
  /** motoboys esperando na porta quando a página foi montada: mudou, a página atualiza (só no painel do dono) */
  doors?: number;
  /** página da equipe: endereço da loja */
  team?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const last = useRef(initialCount);
  const lastPause = useRef(pause);
  const lastDoors = useRef(doors);
  const lastQuotes = useRef(quotes.quotesVersion);
  const lastEnrollments = useRef(enrollments.enrollmentsVersion);
  const home = team ? `/equipe/${team}` : "/painel/pedidos";
  const onBoard = pathname === home;

  useEffect(() => {
    const unlock = () => unlockSound();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  // pausou ou retomou aqui mesmo: a página já veio atualizada
  useEffect(() => {
    lastPause.current = pause;
  }, [pause]);

  // respondeu aqui mesmo: idem
  useEffect(() => {
    lastQuotes.current = quotes.quotesVersion;
  }, [quotes.quotesVersion]);
  useEffect(() => {
    lastEnrollments.current = enrollments.enrollmentsVersion;
  }, [enrollments.enrollmentsVersion]);

  useEffect(() => seedSeen(slug, lastNumber), [slug, lastNumber]);
  useEffect(() => seedQuotes(slug, quotes.newestQuote), [slug, quotes.newestQuote]);
  useEffect(() => seedEnrollments(slug, enrollments.newestEnrollment), [slug, enrollments.newestEnrollment]);

  useEffect(() => {
    if (onBoard) return;
    let timer: number | undefined;
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/painel/pedidos?count=1${team ? `&equipe=${encodeURIComponent(team)}` : ""}`, { cache: "no-store" });
        const outcome = pollOutcome(r.status);
        if (outcome === "signed-out") toastSignedOut("receber os pedidos", window.location.pathname + window.location.search);
        else if (outcome === "no-access") router.refresh();
        else if (outcome === "ok") {
          const data = (await r.json()) as QuoteDesk & EnrollmentDesk & { newCount: number; doors: number; newest: { id: string; number: number | null } | null; acceptingOrders: boolean; pausedUntil: string | null };
          if ((data.newest?.number ?? 0) > seenNumber(slug)) {
            raiseSeen(slug, [data.newest?.number]);
            playChime();
            const label = `Novo pedido ${orderNumber(data.newest?.number ?? null)}`;
            toast.success(`${label}! Abra Pedidos para aceitar.`);
            if (document.visibilityState !== "visible") void notify(label, "Toque para abrir o quadro de pedidos.", home);
          }
          announceQuote(slug, data.newestQuote, team);
          announceEnrollment(slug, data.newestEnrollment, team);
          const pauseNow = pauseKey(data.acceptingOrders, data.pausedUntil);
          const quotesMoved = data.quotesVersion !== lastQuotes.current;
          lastQuotes.current = data.quotesVersion;
          const enrollmentsMoved = data.enrollmentsVersion !== lastEnrollments.current;
          lastEnrollments.current = data.enrollmentsVersion;
          const doorsMoved = lastDoors.current !== undefined && data.doors !== lastDoors.current;
          if (lastDoors.current !== undefined) lastDoors.current = data.doors;
          if (data.newCount !== last.current || quotesMoved || enrollmentsMoved || doorsMoved || (lastPause.current !== undefined && pauseNow !== lastPause.current)) router.refresh();
          if (lastPause.current !== undefined) lastPause.current = pauseNow;
          last.current = data.newCount;
        }
      } catch {
        /* sem rede: tenta no próximo ciclo */
      }
      if (!stop) timer = window.setTimeout(tick, 15000);
    };
    timer = window.setTimeout(tick, 15000);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [onBoard, router, slug, team, home]);

  return null;
}
