"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { dark, Window } from "@/components/painel/addons/window";
import { MoneyInput } from "@/components/painel/fields";
import { ColorPicks } from "@/components/painel/pieces/choices";
import { Units } from "@/components/painel/pieces/units";
import { Field, Textarea } from "@/components/ui/field";
import { MAX_MONEY_CENTS } from "@/lib/format";
import { typedMoneyError } from "@/lib/typed-money";
import { cn } from "@/lib/utils";
import type { PhotoState } from "./flow";
import { addColor, dropColor, ONE_SIZE, qtyAt, setQty, tapSize, type Grid } from "./grid";
import { PiecePhoto } from "./piece-row";
import { SectionField } from "./section-field";
import { SizePicker } from "./size-picker";
import { editPiece, gridOf, issueOf, nameOf, nextMissing, sectionOf, type Common, type Piece } from "./work";

type Props = {
  piece: Piece;
  list: readonly Piece[];
  common: Common;
  photo: PhotoState;
  /** seções para escolher */
  sections: readonly string[];
  categorySlug: string;
  /** abriu por "Pôr os preços": começa no preço, e o botão leva à próxima que falta */
  guided: boolean;
  onChange: (p: Piece) => void;
  onRemove: () => void;
  onClose: () => void;
  onNext: (key: string) => void;
};

/** Tudo de uma peça. Vale na hora: fechar já é ter salvo */
export function PieceSheet({ piece, list, common, photo, sections, categorySlug, guided, onChange, onRemove, onClose, onNext }: Props) {
  const grid = gridOf(piece, common);
  const [promo, setPromo] = useState(false);
  const price = useRef<HTMLDivElement>(null);
  const edit = (patch: Partial<Piece>) => onChange(editPiece(piece, patch));
  const setGrid = (own: Grid) => edit({ own });
  const next = guided ? nextMissing(list, common, piece.key) : null;
  const go = () => {
    setPromo(false);
    if (next) onNext(next);
    else onClose();
  };

  const issue = issueOf(piece, common);
  const toPrice = useRef(false);
  useEffect(() => {
    toPrice.current = guided && issue === "price";
  });
  useEffect(() => {
    if (toPrice.current) price.current?.querySelector("input")?.focus();
  }, [piece.key]);

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    go();
  };
  const name = piece.name ?? nameOf(piece, common);
  return (
    <Window
      title={`${list.findIndex((p) => p.key === piece.key) + 1} de ${list.length}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onRemove} className="inline-flex h-12 items-center gap-2 rounded-full px-3.5 text-[15px] font-semibold text-danger-deep hover:bg-hover">
            <Trash2 className="size-[18px]" /> Tirar da lista
          </button>
          <button type="button" onClick={go} className={cn(dark, "ml-auto min-w-[150px]")}>
            {next ? "Próxima" : "Pronto"}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3.5 rounded-[22px] bg-card p-3.5 shadow-float">
        <PiecePhoto piece={piece} photo={photo} sizes="112px" className="h-[148px] w-[112px] rounded-[16px]" />
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-3">
          <Field label="Preço" htmlFor="preco-da-peca" error={piece.price ? typedMoneyError(piece.price, MAX_MONEY_CENTS) : null}>
            <div ref={price}>
              <MoneyInput id="preco-da-peca" className="[&_input]:text-[16px]" enterKeyHint={next ? "next" : "done"} value={piece.price ?? common.price} onKeyDown={onEnter} onChange={(e) => onChange({ ...piece, price: e.target.value })} onBlur={() => edit({})} />
            </div>
          </Field>
          <SectionField key={piece.key} value={sectionOf(piece, common)} sections={sections} onChange={(section) => edit({ section: section === common.section ? "" : section })} />
        </div>
        <div className="col-span-2">
          <Field label="Nome" error={piece.name != null && issue === "name" ? "Escreva o nome." : null}>
            {/* apagado, volta o sugerido, que aparece como dica */}
            <Textarea
              value={name}
              placeholder={nameOf({ ...piece, name: undefined }, common)}
              rows={name.length > 34 ? 2 : 1}
              maxLength={80}
              autoComplete="off"
              enterKeyHint="done"
              className="min-h-11! resize-none py-2.5! text-[16px]! leading-snug!"
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                e.currentTarget.blur();
              }}
              onChange={(e) => onChange({ ...piece, name: e.target.value.replace(/\n/g, " ") })}
              onBlur={() => edit({})}
            />
          </Field>
        </div>
        {promo || piece.promo ? (
          <Field label="Preço na promoção" htmlFor="promocao-da-peca" className="col-span-2" error={piece.promo ? (typedMoneyError(piece.promo, MAX_MONEY_CENTS) ?? (issue === "promo" ? "Precisa ser menor que o preço." : null)) : null}>
            <MoneyInput id="promocao-da-peca" autoFocus={promo} className="[&_input]:text-[16px]" value={piece.promo ?? ""} onChange={(e) => (setPromo(true), edit({ promo: e.target.value }))} />
          </Field>
        ) : (
          <button type="button" onClick={() => setPromo(true)} className="col-span-2 -my-1.5 inline-flex h-11 items-center gap-1.5 justify-self-start px-1 text-[14.5px] font-semibold text-fg-2 hover:text-ink">
            <Plus className="size-4" aria-hidden /> Promoção
          </button>
        )}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 rounded-[22px] bg-card p-3.5 shadow-float">
        <SizePicker key={piece.key} sizes={grid.sizes} section={sectionOf(piece, common)} categorySlug={categorySlug} onTap={(list) => setGrid(list.reduce(tapSize, grid))} />
        {grid.sizes.length > 0 && (
          <>
            <ColorPicks key={piece.key} list={grid.colors} onAdd={(list) => setGrid(list.reduce(addColor, grid))} onRemove={(id) => setGrid(dropColor(grid, id))} />
            <div className="border-t border-line pt-3.5">
              <Units
                sizes={grid.sizes.map((s) => (s.id === ONE_SIZE ? { ...s, name: "Quantidade" } : s))}
                colors={grid.colors}
                qty={(s, c) => qtyAt(grid, s, c)}
                onQty={(s, c, n) => setGrid(setQty(grid, grid.sizes.find((x) => x.id === s)!, c, n))}
              />
            </div>
          </>
        )}
      </div>
    </Window>
  );
}
