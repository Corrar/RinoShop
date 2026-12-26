import type { LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import type { StoreSection } from "@/lib/store-sections";
import { Ring } from "./ring";

export type QualityItem = { key: string; icon: LucideIcon; label: string; section: StoreSection; done: boolean };

/**
 * "Qualidade da vitrine": o quanto o perfil da loja está completo.
 * Lojas completas convertem mais — cada pendência leva direto à seção certa.
 */
export function StoreQuality({ items, onOpen }: { items: QualityItem[]; onOpen: (s: StoreSection) => void }) {
  const pending = items.filter((i) => !i.done);
  const value = items.length ? 1 - pending.length / items.length : 1;
  const title = value >= 1 ? "Vitrine caprichada" : value >= 0.7 ? "Quase lá" : "Dá pra caprichar mais";
  const text =
    value >= 1
      ? "Sua loja tem tudo o que o cliente procura."
      : `${pending.length === 1 ? "Falta 1 item" : `Faltam ${pending.length} itens`} pra sua loja chamar mais atenção.`;

  return (
    <section className="rounded-[28px] bg-card p-5 shadow-float" aria-label="Qualidade da vitrine">
      <div className="flex items-center gap-4">
        <Ring value={value}>{Math.round(value * 100)}%</Ring>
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
    </section>
  );
}
