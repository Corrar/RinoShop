import type { ComponentProps } from "react";
import { Camera, Footprints, Gem, Handbag, Shirt } from "lucide-react";
import { normalize } from "@/lib/utils";
import { ItemArt } from "./item-art";

const SHOES = /[👟👠👡👢🥾🥿👞🩴]/u;

/** O desenho de linha da peça sem foto: sapato, bolsa, acessório ou roupa */
export function PieceIcon({ name, emoji, ...icon }: { name: string; emoji: string } & ComponentProps<typeof Shirt>) {
  const said = normalize(name);
  const Icon = SHOES.test(emoji) ? Footprints : /\b(bolsa|mochila|carteira|necessaire)/.test(said) ? Handbag : /\b(brinco|colar|anel|aneis|pulseira|corrente|joia|tornozeleira)/.test(said) ? Gem : Shirt;
  return <Icon strokeWidth={1.5} aria-hidden {...icon} />;
}

/** A foto da peça. Sem ela, um desenho de linha discreto; `add`: a loja vê a câmera e "Pôr foto" */
export function PieceArt({ add = false, ...art }: Omit<ComponentProps<typeof ItemArt>, "blank" | "scale"> & { add?: boolean }) {
  return (
    <ItemArt
      {...art}
      blank={
        <span className="grid justify-items-center gap-1 text-fg-3">
          {add ? <Camera strokeWidth={1.5} aria-hidden className="size-5" /> : <PieceIcon name={art.name} emoji={art.emoji} className="size-[34cqmin]" />}
          {add && <span className="text-[11px] font-medium leading-tight text-fg-2">Pôr foto</span>}
        </span>
      }
    />
  );
}
