import type { ReactNode } from "react";
import { ArrowLeft, Bike, CalendarDays, CircleAlert, FileText, Fuel, HandCoins, MapPin, MessageSquareText, Package, ShieldAlert, Store, Wallet } from "lucide-react";
import { BackLink } from "@/components/ui/back-link";
import type { StoreFacts, TermsView } from "@/lib/courier/deal-view";
import { reais } from "@/lib/courier/rules";
import { cn } from "@/lib/utils";
import type { Place } from "@/lib/courier/places";
import { keepMoney } from "./text";

/* Peças das telas do motoboy, nas medidas do Perfil e dos Pedidos do cliente: cartão branco, letra pequena,
   um botão principal por cartão */

/** a coluna do Perfil no celular; no computador, uma só, no centro */
export const page = "mx-auto grid w-full max-w-[620px] grid-cols-[minmax(0,1fr)] gap-3 px-4 pb-12 pt-3 sm:gap-4 sm:px-6 md:pt-10";
/** a mesma coluna dentro do app, onde a moldura já dá a largura e as margens */
export const pageIn = (at: Place) => (at === "app" ? "grid grid-cols-[minmax(0,1fr)] gap-3" : page);
export const card = "relative min-w-0 rounded-[20px] bg-card p-3.5 shadow-float sm:rounded-[26px] sm:p-5";
// altura mínima: com a letra do celular aumentada, o texto quebra e o botão cresce. Para outro tamanho, `min-h-…!`
const button = "press inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-center text-[14px] leading-tight font-semibold transition-[background-color,opacity,transform] disabled:pointer-events-none disabled:opacity-45 sm:min-h-12 sm:text-[15px]";
/** o botão principal, um por cartão */
export const inkButton = cn(button, "bg-ink text-on-ink hover:opacity-90");
export const softButton = cn(button, "bg-sunken text-ink hover:bg-raised");
/** ação menor, só texto, com 44 px de toque */
export const textButton = "inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-ink underline decoration-line-2 underline-offset-[5px] hover:decoration-ink disabled:opacity-45 sm:text-[14px]";

export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Voltar + título, como nas telas internas do site */
export function PageHead({ title, sub, back, aside }: { title: ReactNode; sub?: ReactNode; back?: { href: string; label: string }; aside?: ReactNode }) {
  return (
    <header className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
      {back && (
        <BackLink href={back.href} className="-ml-1 -mt-2 inline-flex min-h-11 items-center gap-1.5 justify-self-start text-[13.5px] font-medium text-fg-2 transition-colors hover:text-ink">
          <ArrowLeft className="size-4" /> {back.label}
        </BackLink>
      )}
      <div className="flex items-start justify-between gap-3 px-1">
        <div className="min-w-0">
          <h1 className="text-balance text-[22px] font-bold leading-tight tracking-[-0.03em] text-ink [overflow-wrap:anywhere] sm:text-[28px]">{title}</h1>
          {sub && <p className="mt-0.5 text-[13px] leading-snug text-fg-2 sm:text-[14px]">{sub}</p>}
        </div>
        {aside}
      </div>
    </header>
  );
}

/** Nome de um grupo de cartões */
export const GroupLabel = ({ children, id }: { children: ReactNode; id?: string }) => (
  <h2 id={id} className="px-1 pt-1.5 text-[13px] font-semibold text-fg-2">
    {children}
  </h2>
);

const TONES = {
  good: "bg-mint-soft text-mint-deep",
  wait: "bg-amber-soft text-amber-deep",
  bad: "bg-coral-soft text-coral-deep",
  plain: "bg-sunken text-fg-2",
} as const;
export type Tone = keyof typeof TONES;

/** Situação em uma ou duas palavras */
export const Tag = ({ tone = "plain", children, className }: { tone?: Tone; children: ReactNode; className?: string }) => (
  <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-semibold", TONES[tone], className)}>{children}</span>
);

/** Recado dentro da tela: amarelo quando falta algo, cinza quando só informa */
export function Note({ tone = "wait", icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start gap-2.5 rounded-[16px] px-3 py-2.5 text-[13px] leading-snug", TONES[tone], tone === "plain" && "text-fg!", className)}>
      <span className="mt-px shrink-0 [&_svg]:size-4" aria-hidden>
        {icon ?? <CircleAlert />}
      </span>
      <div className="min-w-0 [overflow-wrap:anywhere]">{children}</div>
    </div>
  );
}

/** Aviso fixo contra golpe (seção 4 do desenho) */
export function ScamNote({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-start gap-2.5 px-1 text-[12.5px] leading-snug text-fg-2", className)}>
      <ShieldAlert className="mt-px size-4 shrink-0 text-fg-3" aria-hidden />
      <p>
        O Vitraa nunca pede senha do gov.br, reconhecimento facial por link, foto de cartão nem pagamento para você trabalhar. Se uma loja pedir documento por fora, não mande e avise a gente.
      </p>
    </div>
  );
}

/** Lista vazia: borda tracejada, ícone, uma frase e o que fazer */
export function Empty({ icon, title, children }: { icon: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-3 rounded-[24px] border-[1.5px] border-dashed border-line-2 px-5 py-9 text-center">
      <span className="grid size-11 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-3 [&_svg]:size-[18px]" aria-hidden>
        {icon}
      </span>
      <p className="max-w-[300px] text-balance text-[14.5px] font-semibold leading-snug text-ink">{title}</p>
      {children}
    </div>
  );
}

export type Fact = { icon: ReactNode; label: string; value: ReactNode };
/** Uma linha por assunto: ícone, o que é e a resposta */
export function Facts({ rows }: { rows: Fact[] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {rows.map((r) => (
        <div key={r.label} className="relative flex min-h-9 min-w-0 flex-col justify-center pl-12">
          <dt className="text-[12px] leading-tight text-fg-2 sm:text-[13px]">
            <span className="absolute left-0 top-0 grid size-9 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-[17px]" aria-hidden>
              {r.icon}
            </span>
            {r.label}
          </dt>
          <dd className="text-[14px] font-semibold leading-snug text-ink [overflow-wrap:anywhere] sm:text-[15px]">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const BIKE = { COURIER: "A sua", STORE: "A loja empresta", ANY: "A sua ou a da loja, você escolhe" } as const;

/** O combinado em linhas curtas, falando com o motoboy. O contrato traz tudo por extenso */
export function JobFacts({ view, when = true }: { view: TermsView; when?: boolean }) {
  const { terms: t, summary: s } = view;
  const model = t.bike !== "COURIER" ? t.storeBike?.model : null;
  const needs = [t.needsBag && "bag", t.cardMachine && "levar a maquininha", t.cash && `receber em dinheiro, até ${reais(t.cashMaxCents ?? 0)} por saída`].filter(Boolean).join("; ");
  const fuel = t.bike === "STORE" ? "Por conta da loja" : t.fuel === "STORE" && t.fuelCents ? `Por sua conta, com ajuda de ${reais(t.fuelCents)} por dia` : "Por sua conta";
  return (
    <Facts
      rows={[
        ...(when ? [{ icon: <CalendarDays />, label: "Quando", value: upper(s.when) }] : []),
        { icon: <HandCoins />, label: "Você recebe", value: keepMoney(s.pay) },
        { icon: <Wallet />, label: "Pagamento", value: `${upper(s.payWhen)}, direto da loja` },
        { icon: <Bike />, label: "Moto", value: `${BIKE[t.bike]}${model ? ` (${model})` : ""}` },
        { icon: <Fuel />, label: "Gasolina", value: t.bike === "ANY" ? "Da loja, se usar a moto dela" : fuel },
        { icon: <MapPin />, label: "Onde entrega", value: t.area },
        ...(needs || t.snack ? [{ icon: <Package />, label: "Também", value: upper([needs, t.snack && "a loja dá o lanche"].filter(Boolean).join("; ")) }] : []),
        ...(t.note ? [{ icon: <MessageSquareText />, label: "Recado da loja", value: t.note }] : []),
      ]}
    />
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** O que ele precisa saber da loja antes de aceitar. Só números do que aconteceu, sem nota nem elogio */
export function ShopFacts({ store }: { store: StoreFacts }) {
  const r = store.record;
  const since = new Date(store.since);
  const rows: Fact[] = [
    { icon: <Store />, label: "Endereço", value: `${store.address}, ${store.city}/${store.uf}` },
    { icon: <CalendarDays />, label: "No Vitraa", value: `Desde ${MONTHS[since.getUTCMonth()]} de ${since.getUTCFullYear()}` },
    r.days
      ? { icon: <Bike />, label: "Dias com motoboys da rede", value: `${count(r.days, "dia", "dias")}${r.toPay ? `. Pagamentos confirmados: ${r.paid} de ${r.toPay}` : ""}` }
      : { icon: <Bike />, label: "Dias com motoboys da rede", value: "Nenhum ainda" },
    ...(r.reviewed ? [{ icon: <FileText />, label: "Trabalhariam de novo", value: `${r.again} de ${r.reviewed}` }] : []),
    ...(r.lateCancels ? [{ icon: <CircleAlert />, label: "Desmarcou em cima da hora", value: count(r.lateCancels, "vez", "vezes") }] : []),
  ];
  return <Facts rows={rows} />;
}
