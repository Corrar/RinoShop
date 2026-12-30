"use client";

import { useState } from "react";
import { Input } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { OptionAxis } from "@/lib/cart";
import type { Variant } from "@/lib/variants";
import { Block, Title, Wrong } from "../charge/ui";
import { ColorPicks, SizePicks } from "./choices";
import { addChoice, gridTotal, maxChoices, putBack, qtyAt, removeChoice, renameChoice, setQty, sizeSetFor, type AxisLines, type PieceGrid } from "./grid";
import { Stepper, Units, piecesText } from "./units";

const link = "hit-y relative justify-self-start text-[13.5px] font-semibold text-ink underline underline-offset-4";

/** "Tamanhos e quantidade" do cadastro. A peça salva mostra só quantas tem; os botões de tamanho e cor abrem em "Mudar" */
export function SizeGrid({
  grid, lines, change, counts, category, opened, stock, linked, onLinked, wrong,
}: {
  grid: PieceGrid;
  lines: AxisLines;
  change: (fn: (g: PieceGrid) => PieceGrid) => void;
  /** false: encomenda ou orçamento, só os nomes */
  counts: boolean;
  /** ramo da loja: loja de calçados começa pelos números de calçado */
  category: string;
  /** ids que a peça já tinha: tirar um deles avisa */
  opened: readonly Variant[];
  /** peça de tamanho único */
  stock: { value: string; onChange: (v: string) => void };
  /** o tamanho desta peça vem de um grupo dos adicionais da loja */
  linked: boolean;
  onLinked: () => void;
  wrong?: string;
}) {
  const any = lines.sizes.length > 0 || lines.colors.length > 0;
  const [set, setSet] = useState(() => (!any && stock.value ? "unico" : sizeSetFor(lines.sizes, category).id));
  // já tem o que contar: abre só com as quantidades
  const [ready] = useState(any || Boolean(stock.value));
  const [picking, setPicking] = useState(!ready);
  // os campos de nome repetem os botões: só para quem pede
  const [naming, setNaming] = useState(false);
  const single = !any && (set === "unico" || !picking);
  const counting = any && counts;

  const add = (axis: OptionAxis) => (list: { id: string; name: string }[]) => change((g) => list.reduce((now, x) => addChoice(now, { ...lines, sizes: lines.priced === "size" ? lines.sizes : now.sizes, colors: lines.priced === "color" ? lines.colors : now.colors }, axis, x), g));
  const remove = (axis: OptionAxis) => (id: string) => {
    const before = grid;
    const [list, other] = axis === "size" ? [lines.sizes, lines.colors] : [lines.colors, lines.sizes];
    const units = (other.length ? other : [{ id: "" }]).reduce((n, o) => n + (axis === "size" ? qtyAt(grid, id, o.id) : qtyAt(grid, o.id, id)), 0);
    change((g) => removeChoice(g, axis, id));
    const saved = opened.some((v) => (axis === "size" ? v.s : v.c) === id);
    const name = list.find((x) => x.id === id)?.name;
    // o último deixa as unidades na peça
    const kept = list.length === 1 && grid[axis === "size" ? "colors" : "sizes"].length > 0;
    if (units > 1 || (units && saved))
      toast.success(kept ? `Você tirou ${name}. As quantidades ficaram.` : `Você tirou ${name}, que tinha ${piecesText(units)}.`, { label: "Desfazer", run: () => change((g) => putBack(g, before, axis, id)) });
  };

  const total = counting && grid.counted && (
    <output className="shrink-0 text-[13px] tabular-nums text-fg-2">
      <b className="font-semibold text-ink">{gridTotal(grid, lines)}</b> no total
    </output>
  );
  const units = any ? (
    counts ? (
      <Units sizes={lines.sizes} colors={lines.colors} qty={(s, c) => (grid.counted ? qtyAt(grid, s, c) : null)} onQty={(s, c, n) => change((g) => setQty(g, s, c, n))} />
    ) : (
      !picking && <p className="text-[14.5px] text-fg">{[...lines.sizes, ...lines.colors].map((x) => x.name).join(" · ")}</p>
    )
  ) : single && counts ? (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[14.5px] text-fg">Quantas você tem?</span>
      <Stepper label="esta peça" max={99_999} value={stock.value === "" ? null : Number(stock.value)} onChange={(n) => stock.onChange(String(n))} />
    </div>
  ) : null;
  const names = (["size", "color"] as const).flatMap((axis) => (lines.priced === axis ? [] : (axis === "size" ? lines.sizes : lines.colors).map((x) => ({ ...x, axis }))));

  if (linked)
    return (
      <Block label="Tamanhos e quantidade">
        <Title>Tamanhos e quantidade</Title>
        <button type="button" onClick={onLinked} className="h-11 rounded-full border-[1.5px] border-ink px-5 text-[14px] font-semibold text-ink">
          Contar quantas tem de cada tamanho
        </button>
        <Wrong>{wrong}</Wrong>
      </Block>
    );
  if (!picking)
    return (
      <Block label="Tamanhos e quantidade">
        <div className="flex items-baseline justify-between gap-3">
          <Title>{!counts ? "Tamanhos" : any && !grid.counted ? "Quantas tem de cada?" : any ? "Tamanhos e quantidade" : "Quantidade"}</Title>
          {total}
        </div>
        {units}
        <Wrong>{wrong}</Wrong>
        <button type="button" onClick={() => setPicking(true)} className={link}>
          Mudar tamanhos e cores
        </button>
      </Block>
    );
  return (
    <Block label="Tamanhos e quantidade">
      {lines.priced === "size" ? (
        <Title hint="Os nomes ficam na lista de preços.">Tamanhos</Title>
      ) : (
        <SizePicks
          set={set}
          onSet={(v) => {
            setSet(v);
            if (v === "unico" && counts && !stock.value) stock.onChange("1");
          }}
          label={<Title>Tamanhos</Title>}
          noOne={any}
          list={lines.sizes}
          max={maxChoices("size", lines)}
          onAdd={add("size")}
          onRemove={remove("size")}
        >
          {single ? <></> : undefined}
        </SizePicks>
      )}
      {!single && lines.priced !== "color" && <ColorPicks list={lines.colors} max={maxChoices("color", lines)} onAdd={add("color")} onRemove={remove("color")} />}
      {ready && names.length > 0 && !naming && (
        <button type="button" onClick={() => setNaming(true)} className={link}>
          Trocar nomes
        </button>
      )}
      {naming && names.length > 0 && (
        <div className="grid grid-cols-2 gap-2 border-t border-line pt-3">
          {names.map((x) => (
            <Input key={x.id} aria-label={`Nome ${x.axis === "size" ? "do tamanho" : "da cor"}`} value={x.name} onChange={(e) => change((g) => renameChoice(g, x.axis, x.id, e.target.value))} maxLength={60} className="text-[16px]!" />
          ))}
        </div>
      )}
      {units && (
        <div className={any ? "grid gap-3 border-t border-line pt-3" : undefined}>
          {total && (
            <div className="flex items-baseline justify-between gap-3">
              <Title>Quantas tem de cada?</Title>
              {total}
            </div>
          )}
          {units}
        </div>
      )}
      <Wrong>{wrong}</Wrong>
      {ready && (
        <button type="button" onClick={() => (setPicking(false), setNaming(false))} className={link}>
          Pronto
        </button>
      )}
    </Block>
  );
}
