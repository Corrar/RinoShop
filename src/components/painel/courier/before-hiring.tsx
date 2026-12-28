import { ChevronDown, Scale } from "lucide-react";
import { DUTY_TITLE, STORE_DUTY_TEXT } from "@/lib/legal";

export const BEFORE_HIRING = [
  "Quem contrata é você. O Vitraa só aproxima.",
  "Chamar sempre a mesma pessoa, com horário fixo e ordens, pode ser emprego, mesmo com contrato.",
  "A loja pode responder por acidente e por motoboy ou moto irregular.",
  "Loja com CNPJ pode ter que descontar e pagar o INSS dele. Pergunte ao contador.",
  "Nunca fique com a CNH de ninguém.",
];

const points = (items: readonly string[], boldFirst = false) => (
  <ul className="grid gap-2.5">
    {items.map((t, i) => (
      <li key={t} className="flex items-start gap-3 text-[14px] leading-snug text-fg">
        <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-ink" aria-hidden />
        <span className={boldFirst && i === 0 ? "font-semibold text-ink" : undefined}>{t}</span>
      </li>
    ))}
  </ul>
);
const list = (
  <>
    {points(BEFORE_HIRING, true)}
    <h3 className="mb-2.5 mt-4 border-t border-line pt-4 text-[15px] font-semibold text-ink">{DUTY_TITLE}</h3>
    {points(STORE_DUTY_TEXT)}
  </>
);

/** Bloco "Antes de contratar": aberto na entrada, fechado depois que a loja já está na rede */
export function BeforeHiring({ closed }: { closed?: boolean }) {
  if (closed)
    return (
      <details className="group rounded-[24px] bg-card shadow-float">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
          <Scale className="size-[18px] text-fg-3" aria-hidden /> <span className="flex-1">Antes de contratar</span>
          <ChevronDown className="size-5 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="px-4 pb-4">{list}</div>
      </details>
    );
  return (
    <section aria-labelledby="antes" className="rounded-[24px] bg-card p-4 shadow-float sm:p-5">
      <h2 id="antes" className="mb-3 text-[18px] font-semibold tracking-[-0.01em] text-ink">Antes de contratar</h2>
      {list}
    </section>
  );
}
