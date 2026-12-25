"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Moon } from "lucide-react";
import { cn } from "@/lib/utils";
import { THEME_KEY, THEME_OPTIONS, applyTheme, parseTheme, type ThemeChoice } from "@/lib/theme";

const CHANGED = "vitraa:tema-mudou";

function readChoice(): ThemeChoice {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return "claro";
  }
}

/** avisa quando o tema muda nesta aba ou em outra aba do mesmo aparelho */
function subscribe(on: () => void) {
  const fromOtherTab = (e: StorageEvent) => {
    if (e.key !== THEME_KEY) return;
    applyTheme(readChoice());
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
  const choice = useSyncExternalStore(subscribe, readChoice, () => null);

  // com "do celular", acompanha a troca do aparelho enquanto a página está aberta
  useEffect(() => {
    if (choice !== "sistema") return;
    const q = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("sistema");
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, [choice]);

  function pick(next: ThemeChoice) {
    try {
      if (next === "claro") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {}
    applyTheme(next);
    window.dispatchEvent(new Event(CHANGED));
  }

  return (
    <div className={cn("grid gap-2.5 px-3.5 py-2.5 sm:gap-3 sm:px-4 sm:py-3.5", className)}>
      <span className="flex min-w-0 items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-ink sm:size-10 [&_svg]:size-[17px] sm:[&_svg]:size-[18px]" aria-hidden>
          <Moon />
        </span>
        <span className="min-w-0">
          <span id="tema-label" className="block text-[14px] font-semibold text-ink sm:text-[15px]">
            Tema
          </span>
          <span className="block text-[12.5px] text-fg-2 sm:text-[13px]">Vale para este aparelho</span>
        </span>
      </span>
      <div role="radiogroup" aria-labelledby="tema-label" className="flex w-full items-center gap-0.5 rounded-full bg-sunken p-1">
        {THEME_OPTIONS.map((o) => {
          const on = choice === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => pick(o.value)}
              className={cn(
                "hit relative inline-flex h-9 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full px-2 text-[13px] font-medium sm:text-[13.5px] transition-colors",
                on ? "bg-card text-ink shadow-[0_1px_3px_rgb(0_0_0/.12)]" : "text-fg-2 hover:text-ink",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
