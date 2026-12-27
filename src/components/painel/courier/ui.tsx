import type { ReactNode } from "react";
import { Check, CircleDashed, TriangleAlert } from "lucide-react";
import { Missing } from "@/components/motoboy/missing";
import type { ItemView } from "@/lib/courier/deal-view";
import type { CourierRecord } from "@/lib/courier/reviews";
import { dayText } from "@/lib/courier/rules";
import { cn } from "@/lib/utils";

export { RiderPhoto } from "./rider-photo";

/* Peças pequenas das telas de motoboy da loja: foto, itens conferidos, aviso, linha com ícone */

export const pill = "inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-4 text-[14px] font-semibold transition-[opacity,background-color,border-color] disabled:pointer-events-none disabled:opacity-45";
export const pillInk = cn(pill, "bg-ink text-on-ink hover:opacity-90");
export const pillLine = cn(pill, "border-[1.5px] border-line-2 bg-card text-ink hover:border-ink");
/** segunda ação, só texto, com alvo de 44 px */
export const textButton = "inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-[13.5px] font-semibold text-ink underline-offset-2 hover:underline disabled:opacity-45";

/** Rótulo curto dos itens que a loja quer ver de relance */
const SHORT: Partial<Record<ItemView["key"], string>> = { ear: "EAR", course: "Curso", redPlate: "Placa vermelha", inspection: "Vistoria" };

/**
 * O que está conferido, o que ele só declarou e o que falta, num olhar. É informação: nada aqui é vermelho nem
 * impede de chamar. MEI é opcional, por isso nunca aparece em "Falta".
 */
export function Glance({ items, mei, missing }: { items: ItemView[]; mei: boolean; missing: string }) {
  const seen = items.filter((i) => SHORT[i.key]);
  const chips = [
    ...seen.filter((i) => i.state === "CHECKED").map((i) => ({ key: i.key, text: SHORT[i.key]!, ok: true })),
    ...seen.filter((i) => i.state === "DECLARED").map((i) => ({ key: i.key, text: `${SHORT[i.key]} declarad${i.key === "course" ? "o" : "a"}`, ok: false })),
    ...(mei ? [{ key: "mei", text: "MEI declarado", ok: false }] : []),
  ];
  return (
    <div className="grid gap-1.5">
      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <li key={c.key} className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold", c.ok ? "bg-mint-soft text-mint-deep" : "bg-sunken text-fg-2")}>
              {c.ok ? <Check className="size-3" strokeWidth={3} aria-hidden /> : <CircleDashed className="size-3" aria-hidden />}
              {c.text}
              {c.ok && <span className="sr-only"> conferido</span>}
            </li>
          ))}
        </ul>
      )}
      {missing && (
        <p className="text-[12.5px] leading-snug text-fg-2">
          <Missing text={missing} />
        </p>
      )}
    </div>
  );
}

/** "R$ 6" nunca quebra entre o cifrão e o número: a mesma das telas do motoboy */
export { keepMoney as nb } from "@/components/motoboy/text";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "11 dias em 3 lojas · Em 8 de 9 combinados, a loja chamaria de novo". Sem 3 respostas: "Novo na rede" */
export function recordText(r: CourierRecord): string {
  const worked = r.days ? `${plural(r.days, "dia", "dias")} em ${plural(r.stores, "loja", "lojas")}` : "";
  const again = r.reviewed ? `Em ${r.again} de ${r.reviewed} combinados, a loja chamaria de novo` : "";
  const missed = r.noShows ? `Não compareceu: ${r.noShows} de ${plural(r.days + r.noShows, "dia", "dias")}` : "";
  return [worked || "Novo na rede", again, missed].filter(Boolean).join(" · ");
}

export const checkedText = (iso: string | null, tz: string) => (iso ? `Documentos conferidos em ${new Date(iso).toLocaleDateString("pt-BR", { timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric" })}` : "Documentos em conferência");
/** "2029-08-14" → "CNH A válida até 08/2029" */
export const cnhText = (key: string | null) => (key ? `CNH A válida até ${dayText(key).slice(3)}` : "CNH em conferência");

/** Aviso amarelo, o mesmo do resto do painel */
export function Notice({ children, icon = true, className }: { children: ReactNode; icon?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-start gap-2.5 rounded-[18px] bg-amber-soft px-3.5 py-3 text-[13px] leading-snug text-amber-deep", className)}>
      {icon && <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden />}
      <div className="min-w-0 [overflow-wrap:anywhere]">{children}</div>
    </div>
  );
}

/** Vazio dentro da lista: borda tracejada, ícone, uma frase e o que fazer */
export function Empty({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-[24px] border-[1.5px] border-dashed border-line-2 px-5 py-10 text-center">
      <span className="grid size-11 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-3 [&_svg]:size-[18px]">{icon}</span>
      <p className="text-balance text-[15px] font-semibold text-ink">{title}</p>
      {text && <p className="max-w-[320px] text-[13.5px] leading-snug text-fg-2">{text}</p>}
      {children && <div className="mt-2 grid w-full max-w-[320px] gap-2">{children}</div>}
    </div>
  );
}

export type Fact = { icon: ReactNode; label: string; value: ReactNode };
/** Resumo do combinado: ícone, o que é e o valor, uma linha por assunto */
export function Facts({ rows }: { rows: Fact[] }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map((r) => (
        <div key={r.label} className="relative py-2.5 pl-[29px] first:pt-0 last:pb-0">
          <dt className="text-[12.5px] text-fg-2">
            <span className="absolute left-0 mt-0.5 text-fg-3 [&_svg]:size-[17px]" aria-hidden>
              {r.icon}
            </span>
            {r.label}
          </dt>
          <dd className="text-[14.5px] font-medium leading-snug text-ink [overflow-wrap:anywhere]">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}
