import type { PortfolioKind } from "@/lib/portfolio";
import { MAX_SHOT, MAX_SHOTS, MAX_WORK_TEXT } from "./limits";
import type { GuideWork } from "./types";

/* ==========================================================================
   "Mostrar este trabalho": o Assistente deixa a ideia na aba e o cadastro de
   trabalho abre preenchido. Vale uma vez: abrindo o cadastro de novo por outro
   caminho, a tela é a de sempre. Só recarregar a página no meio (a câmera
   aberta, uma ligação) devolve a mesma ideia.
   ========================================================================== */

const KEY = "vitraa:assistente-trabalho";
/** igual ao título do cadastro (portfolioInput) */
const MAX_TITLE = 60;
/** com folga: passou disso, não foi esta tela que gravou */
const MAX_RAW = 4_000;

export type WorkDraft = { title: string; kind: PortfolioKind; text: string; shots: string[] };

/** O antes e depois aceita duas fotos, a de antes e a de depois: uma terceira não teria onde entrar */
export const fitShots = (kind: PortfolioKind, shots: readonly string[]): string[] => shots.slice(0, kind === "BEFORE_AFTER" ? 2 : MAX_SHOTS);

/** sem letra de controle nem metade de emoji (texto cortado no limite) */
const short = (v: unknown, max: number, lines = false): string => {
  if (typeof v !== "string") return "";
  const s = v.replace(lines ? /[^\P{Cc}\n]|\p{Cs}/gu : /[\p{Cc}\p{Cs}]/gu, " ").trim();
  return s.slice(0, max).replace(/\p{Cs}$/u, "").trim();
};

/** O que estava guardado, conferido campo a campo; null = não serve */
export function readWorkDraft(raw: string | null): (WorkDraft & { taken: boolean }) | null {
  if (!raw || raw.length > MAX_RAW) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const d = v as Record<string, unknown>;
  const title = short(d.title, MAX_TITLE);
  if (!title) return null;
  const kind = d.kind === "BEFORE_AFTER" ? "BEFORE_AFTER" : "GALLERY";
  return {
    title,
    kind,
    text: short(d.text, MAX_WORK_TEXT, true),
    shots: fitShots(kind, (Array.isArray(d.shots) ? d.shots : []).map((s) => short(s, MAX_SHOT)).filter(Boolean)),
    taken: d.taken === true,
  };
}

/** `again`: a página do cadastro recarregou. `keep`: o que fica guardado (null = tira) */
export function openWorkDraft(raw: string | null, again: boolean): { draft: WorkDraft | null; keep: string | null } {
  const found = readWorkDraft(raw);
  if (!found || (found.taken && !again)) return { draft: null, keep: null };
  const { taken: _, ...draft } = found;
  return { draft, keep: JSON.stringify({ ...draft, taken: true }) };
}

/** Deixa a ideia na aba para o cadastro que vai abrir */
export function keepWorkDraft({ title, kind, text, shots }: GuideWork) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ title, kind, text, shots }));
  } catch {
    /* aba sem espaço ou sem permissão: o cadastro abre em branco */
  }
}

/** só a primeira leitura depois de recarregar é a mesma visita: depois disso a pessoa já andou pelo app */
let first = true;
function reloadedHere(): boolean {
  if (!first || typeof window === "undefined") return false;
  first = false;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === "reload" && new URL(nav.name).pathname === window.location.pathname;
}

/** A ideia que o Assistente deixou, uma vez só. Chamar ao abrir o cadastro novo */
export function takeWorkDraft(): WorkDraft | null {
  try {
    const { draft, keep } = openWorkDraft(sessionStorage.getItem(KEY), reloadedHere());
    if (keep) sessionStorage.setItem(KEY, keep);
    else sessionStorage.removeItem(KEY);
    return draft;
  } catch {
    return null;
  }
}
