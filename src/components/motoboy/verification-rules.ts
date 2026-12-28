import type { AskView, CheckProgress, CheckView } from "@/lib/courier/check-view";
import type { CourierProfilePage } from "@/lib/courier/queries-courier";

/** O que a tela da conferência precisa saber, e nada além: vai para o navegador */
export type CheckCard = {
  id: string; key: string; answered: boolean; check: CheckView | null; asks: AskView[]; items: string[];
  checkedAt: string | null; pixSet: boolean; canAskPerson: boolean; selfieCode: string | null;
};

export const checkCard = (v: CourierProfilePage): CheckCard => ({
  id: v.id, key: v.situation.key, answered: v.situation.answered, check: v.check, asks: v.asks, items: v.items.filter((i) => i.state === "CHECKED").map((i) => i.label),
  checkedAt: v.checkedAt, pixSet: v.pixSet, canAskPerson: v.canAskPerson, selfieCode: v.selfieCode,
});

/** SEND: já mandou tudo o que pedimos e falta só o toque em enviar */
export type CheckState = CheckView["stage"] | "FIX" | "SEND";

/** null = nada em conferência: a situação de sempre (profile-parts.tsx) */
export function checkState(c: CheckCard): CheckState | null {
  if (["PAUSED", "REJECTED", "REMOVED", "DRAFT"].includes(c.key)) return null;
  if (c.check) return c.check.stage;
  if (c.key === "PENDING") return "PERSON";
  if (c.asks.length) return "FIX";
  return c.key === "FIX" ? "SEND" : null;
}

/* ---------- aprovado ---------- */

const FRESH_MS = 7 * 86_400_000;
/** o que o aparelho guarda depois de mostrar: qual aprovação foi */
export const approvalMark = (c: Pick<CheckCard, "id" | "checkedAt">) => `${c.id} ${c.checkedAt}`;

/** A confirmação em destaque aparece uma vez por aprovação. "again": já estava na rede, e o que passou foi a mudança */
export function freshApproval(c: CheckCard, now: string, seen: string | null): "first" | "again" | null {
  if (c.key !== "APPROVED" || !c.checkedAt || checkState(c)) return null;
  if (seen === approvalMark(c) || Date.parse(now) - Date.parse(c.checkedAt) > FRESH_MS) return null;
  return seen?.startsWith(`${c.id} `) ? "again" : "first";
}

/* ---------- a consulta enquanto confere (/api/motoboy/verificacao) ---------- */

export const pollWait = (open: number) => (open < 3 * 60_000 ? 4000 : 20_000);
const DUE_AGAIN_MS = 5 * 60_000;

type Page = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

/** Pergunta de tempos em tempos com a tela à vista, e na hora ao voltar para ela. Devolve como parar */
export function watchCheck({ shown, read, changed, page = document }: { /** o que a tela mostra agora */ shown: Omit<CheckProgress, "due">; read: () => Promise<CheckProgress | null>; changed: () => void; page?: Page }): () => void {
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let woke = -Infinity;
  // cada volta nova aposenta a anterior: voltar à tela com uma consulta no ar não deixa duas rodando
  let turn = 0;
  const tick = async () => {
    const mine = ++turn;
    if (page.visibilityState === "visible") {
      const now = await read();
      if (stopped || mine !== turn) return;
      if (now && (now.stage !== shown.stage || now.situation !== shown.situation)) changed();
      else if (now?.due && Date.now() - woke >= DUE_AGAIN_MS) {
        woke = Date.now();
        changed();
      }
    }
    timer = setTimeout(tick, pollWait(Date.now() - start));
  };
  const onVisible = () => {
    if (page.visibilityState !== "visible") return;
    clearTimeout(timer);
    void tick();
  };
  timer = setTimeout(tick, pollWait(0));
  page.addEventListener("visibilitychange", onVisible);
  return () => {
    stopped = true;
    clearTimeout(timer);
    page.removeEventListener("visibilitychange", onVisible);
  };
}

export async function readCheck(): Promise<CheckProgress | null> {
  try {
    const r = await fetch("/api/motoboy/verificacao", { cache: "no-store" });
    return r.ok ? ((await r.json()) as CheckProgress | null) : null;
  } catch {
    return null;
  }
}
