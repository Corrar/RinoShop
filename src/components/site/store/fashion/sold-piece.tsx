"use client";

import { useId } from "react";
import { useStorePage } from "@/components/site/cart/cart-context";
import { PieceArt } from "@/components/site/piece-art";
import { similarPieces } from "@/lib/fashion-view";
import { Sheet, SheetHeader } from "../sheet";
import { StockAlertButton } from "../stock-alert-button";
import type { MenuProduct } from "../types";
import { FashionCard } from "./fashion-card";

/** Link direto para uma peça que já foi: diz isso e mostra parecidas. `piece` null = ela nem está mais na lista */
export function SoldPiece({ piece, open, onClose }: { piece: MenuProduct | null; open: boolean; onClose: () => void }) {
  const { products, openProduct, toast } = useStorePage();
  const titleId = useId();
  const similar = open ? similarPieces(piece, products) : [];
  // um tamanho só é peça única: não volta
  const mayReturn = (piece?.variants?.length ?? 0) > 1;
  const pick = (id: string) => {
    onClose();
    openProduct(id);
  };
  return (
    <Sheet open={open} onClose={onClose} labelledBy={titleId}>
      <SheetHeader title="Esta peça já foi vendida" titleId={titleId} onClose={onClose} />
      <div className="px-4 pb-6 pt-4 sm:px-5">
        {piece && (
          <div className="flex items-center gap-3">
            <PieceArt name={piece.name} imageUrl={piece.imageUrl} emoji={piece.emoji} dim sizes="60px" rounded="rounded-[12px]" className="aspect-[3/4] w-[60px]" />
            <p className="min-w-0 text-[14.5px] font-medium leading-snug text-fg-2 [overflow-wrap:anywhere]">{piece.name}</p>
          </div>
        )}
        {mayReturn && (
          <div className="mt-4">
            <StockAlertButton productId={piece!.id} toast={toast} />
          </div>
        )}
        {similar.length > 0 && (
          <>
            <h3 className={piece ? "mt-6 text-[16px] font-semibold text-ink" : "text-[16px] font-semibold text-ink"}>{piece ? "Parecidas nesta loja" : "Você pode gostar"}</h3>
            <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-5">
              {similar.map((p) => (
                <li key={p.id} className="min-w-0">
                  <FashionCard p={p} onOpen={pick} sizes="(min-width: 640px) 240px, 46vw" />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Sheet>
  );
}
