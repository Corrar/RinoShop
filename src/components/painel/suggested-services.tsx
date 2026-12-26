"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { priceText } from "@/lib/price-type";
import { durationText } from "@/lib/service-questions";
import type { ServiceSuggestion } from "@/lib/service-kinds";
import { reportActionFailure } from "@/lib/safe-action";

/** Catálogo vazio de quem presta serviço: começa pelos serviços mais comuns do ramo */
export function SuggestedServices({
  kindLabel,
  suggestions,
  action,
}: {
  kindLabel: string;
  suggestions: ServiceSuggestion[];
  action: (names: string[]) => Promise<{ ok: boolean; message: string }>;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>(() => suggestions.slice(0, 3).map((s) => s.name));
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!suggestions.length) return null;
  const toggle = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((n) => n !== name) : [...p, name]));

  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-[28px] bg-card p-5 shadow-float sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-5">
          <Sparkles />
        </span>
        <div>
          <h2 className="text-[17px] font-bold tracking-[-0.01em] text-ink">Comece com os serviços mais comuns</h2>
          <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">
            Sugestões para {kindLabel}. Marque os que você faz: eles entram com um preço de exemplo, e você ajusta depois.
          </p>
        </div>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {suggestions.map((s) => {
          const on = picked.includes(s.name);
          return (
            <li key={s.name}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(s.name)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-[18px] border-[1.5px] px-4 py-3 text-left transition-colors",
                  on ? "border-ink" : "border-line-2 hover:border-fg-3",
                )}
              >
                <span className={cn("grid size-5 shrink-0 place-items-center rounded-md border-[1.5px]", on ? "border-ink bg-ink text-on-ink" : "border-line-2")}>
                  {on && <Check className="size-3.5" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold text-ink">{s.name}</span>
                  <span className="block text-[12.5px] text-fg-2">
                    {priceText({ price: s.price, promoPrice: null, priceType: s.priceType })}
                    {s.durationMin ? ` · ${durationText(s.durationMin)}` : ""}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending || picked.length === 0}
          onClick={() =>
            start(async () => {
              let r: Awaited<ReturnType<typeof action>>;
              try {
                r = await action(picked);
              } catch (e) {
                // falha de rede ou versão nova: aviso na tela, sem derrubar a página
                reportActionFailure(e);
                return;
              }
              setMessage(r.message);
              if (r.ok) router.refresh();
            })
          }
          className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink transition-opacity disabled:opacity-40"
        >
          {pending ? "Adicionando…" : picked.length ? `Adicionar ${picked.length} ${picked.length === 1 ? "serviço" : "serviços"}` : "Marque um serviço"}
        </button>
        {message && (
          <p role="status" className="text-[13px] text-fg-2">
            {message}
          </p>
        )}
      </div>
    </section>
  );
}
