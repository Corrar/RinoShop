import { Check, ChevronRight } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";

export type QualityItem = { key: string; emoji: string; label: string; href: string; done: boolean };

/** Anel de progresso (0–1) */
function Ring({ value }: { value: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative grid size-16 shrink-0 place-items-center">
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--color-sunken)" strokeWidth="7" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke={value >= 1 ? "var(--color-mint)" : "var(--color-coral)"}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value)}
          className="transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <b className="text-[15px] font-extrabold tabular-nums text-ink">{Math.round(value * 100)}%</b>
    </span>
  );
}

/**
 * "Qualidade da vitrine": o quanto o perfil da loja está completo.
 * Lojas completas convertem mais — cada pendência leva direto à seção certa.
 */
export function StoreQuality({ items }: { items: QualityItem[] }) {
  const done = items.filter((i) => i.done).length;
  const value = items.length ? done / items.length : 1;
  const pending = items.filter((i) => !i.done);
  const title = value >= 1 ? "Vitrine caprichada!" : value >= 0.7 ? "Quase lá" : "Dá pra caprichar mais";
  const text =
    value >= 1
      ? "Sua loja tem tudo o que o cliente procura."
      : `Faltam ${pending.length} ${pending.length === 1 ? "item" : "itens"} pra sua loja chamar mais atenção.`;

  return (
    <section className="rounded-2xl border border-line bg-white p-4" aria-label="Qualidade da vitrine">
      <div className="flex items-center gap-3.5">
        <Ring value={value} />
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-[.06em] text-fg-3">Qualidade da vitrine</p>
          <p className="flex items-center gap-1.5 text-[16px] font-bold leading-tight text-ink">
            {title}
            {value >= 1 && <Emoji char="🎉" className="text-[18px]" />}
          </p>
          <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">{text}</p>
        </div>
      </div>
      {pending.length > 0 && (
        <ul className="mt-3.5 grid gap-1.5">
          {pending.map((i) => (
            <li key={i.key}>
              <a
                href={i.href}
                className="group flex items-center gap-2.5 rounded-xl bg-sunken px-2.5 py-2 text-[13px] font-medium text-ink transition-colors hover:bg-coral-soft"
              >
                <Emoji char={i.emoji} className="text-[18px]" />
                <span className="min-w-0 flex-1">{i.label}</span>
                <ChevronRight className="size-4 text-coral transition-transform group-hover:translate-x-0.5" />
              </a>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 flex items-center gap-1.5 text-[12px] text-fg-3">
        <span className="grid size-4 place-items-center rounded-full bg-mint text-white">
          <Check className="size-2.5" strokeWidth={3} />
        </span>
        {done} de {items.length} itens completos
      </p>
    </section>
  );
}
