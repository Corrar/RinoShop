"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownUp, Ellipsis, FileSpreadsheet, Images, Link2, ListChecks, ListPlus, Plus, ScanText, SearchCheck, Sparkles, type LucideIcon } from "lucide-react";
import { afterWindows } from "@/lib/sheet-history";
import { Action, Actions, Window } from "../addons/window";

const ICON = { add: Plus, sort: ArrowDownUp, addons: ListPlus, ready: ListChecks, works: Images, read: ScanText, link: Link2, sheet: FileSpreadsheet, check: SearchCheck, guide: Sparkles } satisfies Record<string, LucideIcon>;
export type MenuEntry = { icon: keyof typeof ICON; label: string; hint?: string; href: string };

/** O botão redondo "⋯" */
export const MoreButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" aria-label="Mais opções" aria-haspopup="dialog" onClick={onClick} className="grid size-11 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float transition-transform active:scale-[.97] motion-reduce:transition-none sm:size-12">
    <Ellipsis className="size-5" aria-hidden />
  </button>
);

/** Tudo o que não é do dia a dia: organizar, importar, adicionais, lista pronta, Assistente */
export function CatalogMenu({ entries }: { entries: MenuEntry[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <MoreButton onClick={() => setOpen(true)} />
      {open && (
        <Window title="Mais" onClose={() => setOpen(false)}>
          <Actions>
            {entries.map((e) => {
              const Icon = ICON[e.icon];
              return (
                <Action
                  key={e.href}
                  icon={<Icon />}
                  label={e.label}
                  hint={e.hint}
                  onClick={() => {
                    setOpen(false);
                    // a folha tira a entrada dela do histórico antes de a página trocar
                    afterWindows(() => router.push(e.href));
                  }}
                />
              );
            })}
          </Actions>
        </Window>
      )}
    </>
  );
}
