"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { applyMoves, undoMoves } from "@/app/painel/produtos/agent-actions";
import { toast } from "@/components/ui/toast";
import { readSay, settle, whyNot, worthAsking, type Left } from "@/lib/piece-agent/say";
import type { MovesDone, Said } from "@/lib/piece-agent/types";
import { runAction } from "@/lib/safe-action";
import type { VariantKey } from "@/lib/variants";
import type { PieceRow } from "../list";
import { answerOf, cardKey, doneText, leftOver, readable, type Sent, type Unread } from "./view";

/** a frase difícil espera até aqui; depois, a pessoa segue pela busca */
const WAIT_MS = 20_000;
const SEARCH: Said = { kind: "search" };

type Read = { text: string; said: Said; errors: string[]; /** quem leu foi a rota: os motivos das regras não valem mais */ far?: boolean };
const NO_NOTES: Left[] = [];
type Ask = { text: string; now: "busy" | Unread };
/** crypto.randomUUID não existe em página sem https (loja testando pelo IP da rede) */
function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  return Array.from(b, (n, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + n.toString(16).padStart(2, "0")).join("");
}

/** O "Desfazer" de qualquer aviso do ajudante. O que mudou depois fica como está, e a pessoa fica sabendo */
export async function undoReceipt(receipt: string): Promise<MovesDone["done"]> {
  const r = await runAction(() => undoMoves(receipt));
  if (r?.ok && r.failed.length) toast(r.failed[0].message);
  return r?.done ?? [];
}

/**
 * A frase digitada na busca: o que ela quer dizer, as respostas às dúvidas e a confirmação.
 * Nada muda na loja antes de `confirm`.
 */
export function useSay({ q, list, canRead, onDone, onApplied }: { q: string; list: PieceRow[]; /** a leitura da frase difícil está ligada */ canRead: boolean; /** o que o servidor mudou em cada peça */ onDone: (done: MovesDone["done"]) => void; /** confirmou: o campo esvazia, se ainda tiver esta frase */ onApplied: (text: string) => void }) {
  // vale só para o texto em que nasceu: mudou uma letra, a leitura recomeça
  const [kept, setKept] = useState<Read | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const going = useRef(false);
  const asking = useRef<AbortController | null>(null);
  const sent = useRef<Sent | null>(null);
  // acabou por hoje: não oferece de novo o que não vai funcionar
  const [over, setOver] = useState(false);
  const now = ask?.text === q ? ask.now : null;
  /** dá para pedir a leitura desta frase, ou ela já tem resposta */
  const reads = (canRead && !over) || now !== null;

  const mine = kept?.text === q ? kept : null;
  const said = useMemo(() => {
    if (mine) return mine.said;
    const s = q.trim() ? readSay(q, list) : SEARCH;
    // sem o que mostrar (peça que saiu da lista, ou "não vendi"): é só busca
    return (s.kind === "moves" && !readable(s, list)) || (s.kind === "unclear" && !whyNot(q, list).length && !(reads && worthAsking(q, list))) ? SEARCH : s;
  }, [mine, q, list, reads]);
  // o que ficou de fora e por quê: sem dizer, a pessoa acharia que tudo foi feito
  const notes = useMemo(() => (said.kind === "search" || mine?.far || !q.trim() ? NO_NOTES : whyNot(q, list)), [said, mine, q, list]);
  // trocou a frase ou saiu da tela: a resposta não interessa mais, e a mesma frase depois é outra venda
  useEffect(
    () => () => {
      asking.current?.abort();
      sent.current = null;
    },
    [q],
  );

  const ready = said.kind === "moves" && said.moves.length > 0 && !said.doubts.length;

  const undo = (receipt: string) => void undoReceipt(receipt).then((done) => onDone(done));
  const confirm = async () => {
    if (going.current || !ready) return;
    going.current = true;
    setBusy(true);
    const { moves } = said;
    const { key } = (sent.current = cardKey(sent.current, moves, uuid));
    // a recusa aparece no cartão, junto da peça, e não num aviso solto
    const r = (await runAction(async () => ({ got: await applyMoves(moves, key) })))?.got;
    going.current = false;
    setBusy(false);
    if (!r) return;
    onDone(r.done);
    const left = leftOver(moves, r);
    const did = left ? moves.filter((m) => !left.moves.includes(m)) : moves;
    if (did.length) {
      const receipt = r.undo;
      // o servidor avisa quando a promoção saiu junto
      const text = [doneText(did, list), r.message].filter(Boolean).join(". ");
      toast.success(text, receipt ? { label: "Desfazer", run: () => undo(receipt) } : undefined);
      // o que já foi feito não pode ficar na frase: confirmar de novo faria duas vezes
      onApplied(q);
    }
    setKept(left ? { text: did.length ? "" : q, said: { kind: "moves", moves: left.moves, doubts: [] }, errors: left.errors } : null);
  };

  const pick = (index: number, value: string | VariantKey) => {
    if (busy) return;
    const next = settle(said, index, value);
    setKept({ text: q, said: readable(next, list) ? next : SEARCH, errors: [], far: mine?.far });
  };

  const understand = async () => {
    // o motivo já está na tela: ler de novo não muda nada
    if (notes.length || (now && now !== "fail")) return;
    const ctrl = new AbortController();
    asking.current = ctrl;
    let late = false;
    const timer = setTimeout(() => ((late = true), ctrl.abort()), WAIT_MS);
    setAsk({ text: q, now: "busy" });
    try {
      const res = await fetch("/api/entender-pecas", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: q }), signal: ctrl.signal });
      const got = answerOf(await res.json().catch(() => null), list);
      if (ctrl.signal.aborted) return;
      if (got === "off") setOver(true);
      if (typeof got === "string") return setAsk({ text: q, now: got });
      setKept({ text: q, said: got, errors: [], far: true });
      setAsk(null);
    } catch {
      // cancelou ou mudou a frase: nada a dizer
      if (!ctrl.signal.aborted || late) setAsk({ text: q, now: "fail" });
    } finally {
      clearTimeout(timer);
    }
  };
  const cancel = () => {
    asking.current?.abort();
    setAsk(null);
  };

  return {
    said,
    notes,
    errors: mine?.errors ?? [],
    /** sobrou do que já foi confirmado: a frase não está mais no campo */
    rest: Boolean(mine && !q && mine.said.kind === "moves"),
    busy,
    asking: now,
    confirm,
    pick,
    understand,
    cancel,
    drop: () => setKept(null),
  };
}
