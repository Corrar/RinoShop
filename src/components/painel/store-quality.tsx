import type { LucideIcon } from "lucide-react";
import { Check, ChevronRight } from "lucide-react";
import type { StoreSection } from "@/lib/store-sections";

export type QualityItem = { key: string; icon: LucideIcon; label: string; section: StoreSection; done: boolean };

/** Anel de progresso (0–1) */
function Ring({ value }: { value: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative grid size-16 shrink-0 place-items-center">
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--color-sunken)" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke={value >= 1 ? "var(--color-mint)" : "var(--color-ink)"}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value)}
          className="transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <b className="text-[15px] font-bold tracking-[-0.02em] tabular-nums text-ink">{Math.round(value * 100)}%</b>
    </span>
  );
}

/**
 * "Qualidade da vitrine": o quanto o perfil da loja está completo.
 * Lojas completas convertem mais — cada pendência leva direto à seção certa.
 */
export function StoreQuality({ items, onOpen }: { items: QualityItem[]; onOpen: (s: StoreSection) => void }) {
  const done = items.filter((i) => i.done).length;
  const value = items.length ? done / items.length : 1;
  const pending = items.filter((i) => !i.done);
  const title = value >= 1 ? "Vitrine caprichada" : value >= 0.7 ? "Quase lá" : "Dá pra caprichar mais";
  const text =
    value >= 1
      ? "Sua loja tem tudo o que o cliente procura."
      : `Faltam ${pending.length} ${pending.length === 1 ? "item" : "itens"} pra sua loja chamar mais atenção.`;

  return (
    <section className="rounded-[28px] bg-card p-5 shadow-float" aria-label="Qualidade da vitrine">
      <div className="flex items-center gap-4">
        <Ring value={value} />
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-fg-3">Qualidade da vitrine</p>
          <p className="text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">{title}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{text}</p>
        </div>
      </div>
      {pending.length > 0 && (
        <ul className="mt-4 grid gap-1">
          {pending.map((i) => (
            <li key={i.key}>
              <button
                type="button"
                onClick={() => onOpen(i.section)}
                className="group flex w-full items-center gap-3 rounded-[16px] py-1.5 pl-1.5 pr-2 text-left text-[13.5px] font-medium text-ink transition-colors hover:bg-hover"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full border-[1.5px] border-dashed border-line-2 text-fg-2 transition-colors group-hover:border-ink group-hover:text-ink">
                  <i.icon className="size-[15px]" />
                </span>
                <span className="min-w-0 flex-1">{i.label}</span>
                <ChevronRight className="size-4 text-fg-3 transition-[color,transform] group-hover:translate-x-0.5 group-hover:text-ink" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 flex items-center gap-2 border-t border-line pt-3.5 text-[12.5px] text-fg-2">
        <span className="grid size-[18px] place-items-center rounded-full bg-mint text-white">
          <Check className="size-2.5" strokeWidth={3.5} />
        </span>
        {done} de {items.length} itens completos
      </p>
    </section>
  );
}
