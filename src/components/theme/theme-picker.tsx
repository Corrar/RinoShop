"use client";

import { useSyncExternalStore } from "react";
import { Moon } from "lucide-react";
import { GlassTabs } from "@/components/ui/glass";
import { cn } from "@/lib/utils";
import { THEME_KEY, THEME_OPTIONS, applyTheme, savedTheme, type ThemeChoice } from "@/lib/theme";

const CHANGED = "vitraa:tema-mudou";

/** avisa quando o tema muda nesta aba ou em outra aba do mesmo aparelho */
function subscribe(on: () => void) {
  const fromOtherTab = (e: StorageEvent) => {
    if (e.key !== THEME_KEY) return;
    applyTheme(savedTheme());
    on();
  };
  window.addEventListener(CHANGED, on);
  window.addEventListener("storage", fromOtherTab);
  return () => {
    window.removeEventListener(CHANGED, on);
    window.removeEventListener("storage", fromOtherTab);
  };
}

/** Escolha do tema (Claro / Escuro / Do celular). Fica salva neste aparelho. */
export function ThemePicker({ className }: { className?: string }) {
  const choice = useSyncExternalStore(subscribe, savedTheme, () => null);

  function pick(next: ThemeChoice) {
    try {
      if (next === "claro") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {}
    applyTheme(next);
    window.dispatchEvent(new Event(CHANGED));
  }

  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-2.5 px-3.5 py-2.5 sm:gap-3 sm:px-4 sm:py-3.5", className)}>
      <span className="flex min-w-0 items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-ink sm:size-10 [&_svg]:size-[17px] sm:[&_svg]:size-[18px]" aria-hidden>
          <Moon />
        </span>
        <span className="min-w-0">
          <span className="block text-[14px] font-semibold text-ink sm:text-[15px]">
            Tema
          </span>
          <span className="block text-[12.5px] text-fg-2 sm:text-[13px]">Vale para este aparelho</span>
        </span>
      </span>
      <GlassTabs kind="radio" size="sm" fill label="Tema" value={choice} onSelect={(k) => pick(k as ThemeChoice)} items={THEME_OPTIONS.map((o) => ({ key: o.value, label: o.label }))} />
    </div>
  );
}
