import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { Logo } from "@/components/brand/logo";
import { Mascot } from "@/components/brand/mascot";
import { db } from "@/lib/db";
import { activeCouponWhere } from "@/lib/queries/public";
import { TagPill } from "@/app/(site)/perfil/parts";

const PERKS = [
  { tag: "Favoritas", title: "Guarde as lojas que você mais pede", caption: "e volte nelas num toque" },
  { tag: "Cupons", title: "Use os descontos das lojas da cidade", caption: "desconto, entrega grátis e brindes" },
  { tag: "Pedidos", title: "Peça direto com a loja", caption: "sem taxa de app, acompanhando até chegar" },
  { tag: "Avaliações", title: "Conte como foi o atendimento", caption: "sua nota ajuda a cidade a escolher" },
];

async function cityNumbers() {
  const now = new Date();
  const [stores, coupons] = await Promise.all([
    db.store.count({ where: { status: "ACTIVE" } }),
    db.coupon.count({ where: { ...activeCouponWhere(now), store: { status: "ACTIVE" } } }),
  ]);
  return { stores, coupons };
}

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const { stores, coupons } = await cityNumbers();

  return (
    <div className="min-h-dvh bg-bg">
      {/* topo branco: voltar + logo */}
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-2 px-2 sm:px-6 md:h-[72px]">
          <Link
            href="/"
            aria-label="Voltar ao início"
            className="grid size-10 place-items-center rounded-full text-coral transition-colors hover:bg-coral-soft md:hidden"
          >
            <ChevronLeft className="size-6" strokeWidth={2} />
          </Link>
          <Logo className="max-md:absolute max-md:left-1/2 max-md:-translate-x-1/2" />
          <Link
            href="/"
            className="ml-auto hidden h-10 items-center gap-1 rounded-[8px] px-3 text-[14px] font-medium text-coral transition-colors hover:bg-coral-soft md:inline-flex"
          >
            <ChevronLeft className="size-4" /> Voltar ao início
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1200px] grid-cols-[minmax(0,1fr)] gap-10 px-4 pb-16 pt-4 sm:px-6 md:pt-10 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-16 lg:pt-12">
        <main className="w-full max-w-[440px] justify-self-center lg:justify-self-start">
          {children}

          {/* vantagens (celular): no desktop elas ficam no painel ao lado */}
          <section className="mt-8 rounded-[28px] bg-card px-5 pb-5 pt-6 shadow-float lg:hidden" aria-labelledby="perks-m">
            <h2 id="perks-m" className="text-[21px] font-bold tracking-[-0.025em] text-ink">
              Com sua conta você pode
            </h2>
            <p className="mt-1 text-[13.5px] leading-snug text-fg-2">Tudo de graça, para quem mora em Rinópolis e região.</p>
            <PerkList className="mt-6" />
            <CityNumbers stores={stores} coupons={coupons} className="mt-7" />
          </section>
        </main>

        {/* painel (desktop): cartão claro com o mascote, números da cidade e vantagens */}
        <aside className="relative hidden self-start rounded-[32px] bg-card p-9 shadow-float lg:sticky lg:top-8 lg:block" aria-label="Por que criar uma conta">
          <div className="flex items-start justify-between gap-6">
            <div className="max-w-[340px]">
              <p className="text-[12.5px] font-semibold uppercase tracking-[.08em] text-coral">PedeRino · Rinópolis, SP</p>
              <h2 className="mt-2 text-[32px] font-bold leading-[1.08] tracking-[-0.03em] text-ink">Rinópolis inteira num só app</h2>
              <p className="mt-2.5 text-[15px] leading-snug text-fg-2">Lojas, restaurantes, farmácias e serviços com horários atualizados.</p>
            </div>
            <Mascot className="-mt-2 w-[132px] shrink-0 drop-shadow-[0_14px_14px_rgb(120_40_10/.18)]" />
          </div>
          <CityNumbers stores={stores} coupons={coupons} className="mt-7" />
          <PerkList className="mt-6" />
          <div className="mt-5 flex items-center gap-3 rounded-[20px] bg-mint-soft px-4 py-3.5">
            <Emoji char="🛵" className="text-[30px]" />
            <p className="text-[14px] leading-snug text-ink">
              <b className="font-semibold">Entrega Grátis</b> em várias lojas da cidade. É só procurar o selo.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Vantagens no estilo das telas de configurações: pílula com contorno, frase forte e legenda cinza */
function PerkList({ className }: { className?: string }) {
  return (
    <ul className={`grid gap-5 ${className ?? ""}`}>
      {PERKS.map((p) => (
        <li key={p.tag} className="grid grid-cols-[100px_1fr] items-start gap-x-3">
          <TagPill className="mt-px justify-self-start">{p.tag}</TagPill>
          <span className="grid min-w-0">
            <b className="text-[15.5px] font-semibold leading-snug tracking-[-0.01em] text-ink">{p.title}</b>
            <span className="mt-0.5 text-[13px] leading-snug text-fg-2">{p.caption}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "Rinópolis agora": dois números grandes lado a lado, sem enfeite */
function CityNumbers({ stores, coupons, className }: { stores: number; coupons: number; className?: string }) {
  const items = [
    { value: stores, label: stores === 1 ? "loja no app" : "lojas no app" },
    { value: coupons, label: coupons === 1 ? "cupom valendo" : "cupons valendo" },
  ];
  return (
    <div className={`rounded-[22px] bg-sunken px-4 pb-4 pt-3.5 ${className ?? ""}`}>
      <p className="flex items-center gap-2 text-[12.5px] font-medium text-fg-2">
        <span className="live-pulse" aria-hidden />
        Rinópolis agora
      </p>
      <dl className="mt-2 grid grid-cols-2 divide-x divide-line-2">
        {items.map((i) => (
          <div key={i.label} className="grid px-1 leading-tight first:pr-4 last:pl-4">
            <dd className="text-[30px] font-bold tabular-nums tracking-[-0.035em] text-ink">{i.value}</dd>
            <dt className="order-last text-[13px] text-fg-2">{i.label}</dt>
          </div>
        ))}
      </dl>
    </div>
  );
}
