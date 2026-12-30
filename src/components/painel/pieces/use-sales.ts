import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import { runAction } from "@/lib/safe-action";
import type { Variant, VariantKey } from "@/lib/variants";
import type { CounterDone, CounterRefused } from "@/lib/variants-server";
import { afterMove, keyText, leaves, type PieceRow } from "./list";

/** depois de vender a última, as linhas sobem: o segundo toque cairia na peça de baixo */
const SETTLE_MS = 700;

type Calls = {
  sell: (id: string, key: VariantKey | null) => Promise<(CounterDone & { sale: string }) | CounterRefused>;
  undo: (id: string, key: VariantKey | null, sale: string) => Promise<CounterDone | CounterRefused>;
  /** a folha "Qual você vendeu?" já pode fechar */
  onDone: () => void;
};
export type Now = { stock?: number | null; variants?: Variant[]; /** à venda ou não, quando quem respondeu foi o banco */ available?: boolean };

/** O "Vendi" da lista, no painel e na tela do atendente: cada peça espera só a venda dela, e as outras seguem livres */
export function useSales(pieces: PieceRow[], { sell, undo, onDone }: Calls) {
  const router = useRouter();
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  // o servidor já respondeu e a página nova ainda não chegou
  const [moved, setMoved] = useState<{ from: PieceRow[]; rows: Record<string, PieceRow> }>({ from: pieces, rows: {} });
  const rows = moved.from === pieces ? moved.rows : null;
  const list = useMemo(() => (rows ? pieces.map((p) => rows[p.id] ?? p) : pieces), [pieces, rows]);
  // duas vendas no ar: a segunda resposta chega com a lista já trocada pela primeira
  const latest = useRef(pieces);
  useEffect(() => void (latest.current = pieces), [pieces]);
  const going = useRef(new Set<string>());
  const settling = useRef(false);

  const lock = (id: string, on: boolean) => {
    going.current[on ? "add" : "delete"](id);
    setBusy(new Set(going.current));
  };
  /** a peça está esperando o servidor, ou a lista acabou de andar */
  const held = (id: string) => settling.current || going.current.has(id);
  const move = (id: string, now: Now) =>
    setMoved((m) => {
      const from = latest.current;
      const kept = m.from === from ? m.rows : {};
      const p = kept[id] ?? from.find((x) => x.id === id);
      if (!p) return m;
      const row = afterMove(p, now);
      return { from, rows: { ...kept, [id]: now.available === undefined ? row : { ...row, available: now.available } } };
    });
  /** a lista vai andar: segura o "Vendi" um instante */
  const settle = () => {
    settling.current = true;
    setTimeout(() => (settling.current = false), SETTLE_MS);
  };
  const back = async (p: PieceRow, key: VariantKey | null, sale: string) => {
    const r = await runAction(() => undo(p.id, key, sale));
    if (r?.ok) move(p.id, r);
  };
  const take = async (p: PieceRow, key: VariantKey | null) => {
    if (held(p.id)) return;
    lock(p.id, true);
    const r = await runAction(() => sell(p.id, key));
    lock(p.id, false);
    if (!r) return;
    const news = r.ok || r.variants || r.stock !== undefined;
    if (news && leaves(p, afterMove(p, r))) settle();
    if (r.ok) {
      const which = key ? keyText(p, key) : "";
      onDone();
      toast.success(`Vendida: ${p.name}${which ? `, ${which}` : ""}`, { label: "Desfazer", run: () => void back(p, key, r.sale) });
    }
    // recusada porque um pedido levou antes: a folha fica aberta com o que sobrou
    if (news) move(p.id, r);
    if (!r.ok) {
      if (!r.variants?.some((v) => v.q > 0)) onDone();
      router.refresh();
    }
  };
  return { list, busy, lock, held, move, take, settle };
}
