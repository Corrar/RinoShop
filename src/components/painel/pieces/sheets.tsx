"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownUp, FileSpreadsheet, Link2, ListPlus, Loader2, Percent, Plus, ScanText } from "lucide-react";
import { restockPiece } from "@/app/painel/produtos/piece-actions";
import { toast } from "@/components/ui/toast";
import { runAction } from "@/lib/safe-action";
import { afterWindows } from "@/lib/sheet-history";
import { cn } from "@/lib/utils";
import { sameVariant, type Variant, type VariantKey } from "@/lib/variants";
import { Action, Actions, Window, dark } from "../addons/window";
import { keyText, type PieceRow } from "./list";
import { Stepper, Units } from "./units";

/* As folhas da lista "Peças": qual tamanho saiu, quantas chegaram e o "Mais" */

const cell =
  "flex min-h-[60px] min-w-0 flex-col items-center justify-center rounded-[18px] bg-card px-2 py-2 text-center shadow-float transition-transform active:scale-[.97] disabled:opacity-45 motion-reduce:transition-none";

/** "Vendi" com mais de um tamanho (ou cor): um toque baixa uma e fecha */
export function SellSheet({ piece, busy, onPick, onCount, onClose }: { piece: PieceRow; busy: boolean; onPick: (key: VariantKey) => void; /** chegou mais de um tamanho que acabou: abre as quantidades. Só para quem repõe */ onCount?: () => void; onClose: () => void }) {
  const left = piece.v.filter((v) => v.q > 0);
  const both = piece.sizes.length > 0 && piece.colors.length > 0;
  const groups = both ? piece.colors.map((c) => ({ id: c.id, name: c.name, list: left.filter((v) => v.c === c.id) })) : [{ id: "", name: "", list: left }];
  return (
    <Window title="Qual você vendeu?" note={piece.name} onClose={onClose}>
      {groups
        .filter((g) => g.list.length)
        .map((g) => (
          <section key={g.id} className="grid gap-2 px-1">
            {g.name && <h3 className="text-[14px] font-semibold text-ink">{g.name}</h3>}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">
              {g.list.map((v) => (
                <button key={`${v.s}|${v.c}`} type="button" disabled={busy} onClick={() => onPick({ s: v.s, c: v.c })} className={cell}>
                  <b className="max-w-full truncate text-[17px] font-semibold text-ink">{both ? keyText(piece, { s: v.s, c: "" }) : keyText(piece, v)}</b>
                  {v.q > 1 && <span className="text-[12.5px] tabular-nums text-fg-2">tem {v.q}</span>}
                </button>
              ))}
            </div>
          </section>
        ))}
      {onCount && (
        <button type="button" disabled={busy} onClick={onCount} className="h-11 justify-self-start px-1 text-[14.5px] font-semibold text-fg-2 underline decoration-line-2 underline-offset-4 disabled:opacity-45">
          Mudar quantidades
        </button>
      )}
    </Window>
  );
}

/** "Repor", e também a primeira contagem da peça que ainda não dizia quantas tem */
export function RestockSheet({ piece, onDone, onClose }: { piece: PieceRow; onDone: (now: { stock: number; variants: Variant[] }) => void; onClose: () => void }) {
  // a folha guarda o que mostrou ao abrir: um pedido pode baixar enquanto a pessoa conta
  const [opened] = useState(piece);
  const [cells, setCells] = useState(opened.v);
  const [one, setOne] = useState<number | null>(opened.kind === "ask" ? null : opened.stock);
  const [busy, setBusy] = useState(false);
  const { sizes, colors } = opened;
  const byGrid = sizes.length > 0 || colors.length > 0;
  const qty = (s: string, c: string) => cells.find((v) => sameVariant(v, { s, c }))?.q ?? (opened.v.length ? 0 : null);
  const set = (s: string, c: string, q: number) => setCells((list) => [...list.filter((v) => !sameVariant(v, { s, c })), { s, c, q }]);
  const typed = byGrid ? cells.length > 0 : one !== null;

  const save = async () => {
    if (busy || !typed) return;
    setBusy(true);
    const all = (sizes.length ? sizes : [{ id: "" }]).flatMap((s) => (colors.length ? colors : [{ id: "" }]).map((c) => ({ s: s.id, c: c.id, q: qty(s.id, c.id) ?? 0 })));
    const r = await runAction(() => restockPiece(opened.id, byGrid ? { variants: all, before: opened.v } : { stock: one!, before: opened.stock }));
    setBusy(false);
    if (r?.ok) {
      toast.success(r.stock ? "Quantidade salva." : "Quantidade salva. A peça ficou em Vendidas.");
      onDone(r);
    }
  };
  return (
    <Window
      title="Quantas tem de cada?"
      note={opened.name}
      onClose={onClose}
      busy={busy}
      footer={
        <button type="button" onClick={save} disabled={busy || !typed} className={cn(dark, "w-full")}>
          {busy && <Loader2 className="animate-spin" />} Salvar
        </button>
      }
    >
      <div className="rounded-[22px] bg-card p-4 shadow-float">
        {byGrid ? (
          <Units sizes={sizes} colors={colors} qty={qty} onQty={set} />
        ) : (
          <div className="flex items-center justify-between gap-3">
            <span className="text-[15px] font-semibold text-ink">Unidades</span>
            <Stepper label="unidades" value={one} onChange={setOne} max={99_999} />
          </div>
        )}
      </div>
    </Window>
  );
}

/** Tudo o que não é do dia a dia */
export function MoreSheet({ empty, full, photo, onAuto, onClose }: { empty: boolean; /** chegou ao limite do plano */ full: boolean; photo: boolean; /** só com o automático ligado: ver e desligar */ onAuto?: () => void; onClose: () => void }) {
  const router = useRouter();
  const go = (href: string) => () => {
    onClose();
    // a folha tira a entrada dela do histórico antes de a página trocar
    afterWindows(() => router.push(href));
  };
  return (
    <Window title="Mais" onClose={onClose}>
      <Actions>
        {!full && <Action icon={<Plus />} label="Cadastrar uma peça" onClick={go("/painel/produtos/novo")} />}
        {!empty && <Action icon={<ArrowDownUp />} label="Organizar a loja" onClick={go("/painel/produtos/organizar")} />}
        {!full && photo && <Action icon={<ScanText />} label="Ler tabela de preços" onClick={go("/painel/produtos/foto")} />}
        {!full && photo && <Action icon={<Link2 />} label="Trazer pelo link" onClick={go("/painel/produtos/link")} />}
        {!full && <Action icon={<FileSpreadsheet />} label="Importar planilha" onClick={go("/painel/produtos/importar")} />}
        <Action icon={<ListPlus />} label="Adicionais" onClick={go("/painel/produtos/adicionais")} />
        {onAuto && <Action icon={<Percent />} label="Baixar preço sozinho: ligado" onClick={onAuto} />}
      </Actions>
    </Window>
  );
}
