"use client";

import { useEffect, useRef, useState } from "react";
import type { TimeDay, TimePro } from "@/components/site/cart/time-slot-picker";
import { sameProfessional } from "./view";

const TIMEOUT_MS = 12_000;

/** Horários livres para trocar este pedido, da profissional escolhida (GET /api/pedido/[id]/horarios) */
export function useMoveTimes(orderId: string, token: string | null, professional: string | null | undefined) {
  /** undefined = ninguém escolheu ainda: vale quem atende hoje */
  const [pro, setPro] = useState<string | null | undefined>(undefined);
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<{ req: string; pros: TimePro[]; days: TimeDay[]; auto: boolean; dealOnly: boolean } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /** não dá mais para remarcar: o motivo, já escrito pelo servidor */
  const [blocked, setBlocked] = useState<string | null>(null);
  const req = `${pro ?? ""}|${tick}`;
  const live = useRef({ pro, professional });
  useEffect(() => {
    live.current = { pro, professional };
  });

  useEffect(() => {
    const ctrl = new AbortController();
    let alive = true;
    const timeout = window.setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const asked = req.split("|")[0];
    const query = new URLSearchParams({ ...(token ? { t: token } : {}), ...(asked ? { pro: asked } : {}) });
    fetch(`/api/pedido/${orderId}/horarios?${query}`, { cache: "no-store", signal: ctrl.signal })
      .then(async (r) => {
        const d = (await r.json()) as { pros: TimePro[]; days: TimeDay[]; auto?: boolean; dealOnly?: boolean; error?: string };
        if (!alive) return;
        if (r.status === 404 || r.status === 409) return setBlocked(d.error ?? "Não dá mais para remarcar por aqui. Fale com a loja.");
        if (!r.ok) return setFailed(req);
        const mine = live.current.pro === undefined ? sameProfessional(d.pros, live.current.professional) : null;
        if (mine) return setPro(mine);
        // saiu da agenda da loja com a folha aberta
        if (asked && !d.pros.some((p) => p.id === asked)) return setPro(null);
        setData({ req, pros: d.pros, days: d.days, auto: d.auto === true, dealOnly: d.dealOnly === true });
      })
      .catch(() => {
        if (alive) setFailed(req);
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      alive = false;
      window.clearTimeout(timeout);
      ctrl.abort();
    };
  }, [orderId, token, req]);

  const broken = failed === req;
  return {
    pro: pro ?? null,
    setPro,
    pros: data?.pros ?? [],
    /** a troca já entra confirmada (senão, a loja confirma o novo horário) */
    auto: data?.auto ?? false,
    /** só aparecem os horários em que a promoção do pedido vale */
    dealOnly: data?.dealOnly ?? false,
    /** null = buscando ou falhou; trocando de profissional, os de antes ficam na tela até chegar os novos */
    days: broken ? null : (data?.days ?? null),
    loading: !broken && data?.req !== req,
    failed: broken,
    blocked,
    reload: () => setTick((n) => n + 1),
  };
}
