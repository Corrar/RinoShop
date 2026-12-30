"use client";

import { useState } from "react";
import { SizePicks } from "@/components/painel/pieces/choices";
import { presetSizes } from "@/lib/variants";
import type { Choice } from "./grid";
import { tabFor } from "./work";

/** Os tamanhos da peça. Abre na numeração dos já escolhidos, ou na da seção */
export function SizePicker({ sizes, section, categorySlug, onTap }: { sizes: readonly Choice[]; section: string; categorySlug: string; onTap: (sizes: Choice[]) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const known = presetSizes.find((p) => p.sizes.some((s) => sizes.some((x) => x.id === s.id)))?.id;
  const set = picked ?? known ?? tabFor(section, categorySlug);
  const tap = (list: Choice[]) => {
    setPicked(set);
    onTap(list);
  };
  return <SizePicks set={set} onSet={setPicked} list={sizes} onAdd={tap} onRemove={(id) => tap(sizes.filter((s) => s.id === id))} />;
}
