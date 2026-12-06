import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { Logo } from "@/components/brand/logo";
import { db } from "@/lib/db";
import { activeCouponWhere } from "@/lib/queries/public";

const PERKS = [
  { emoji: "❤️", title: "Lojas favoritas", text: "Salve quem você mais pede e volte em um toque." },
  { emoji: "🎟️", title: "Cupons da cidade", text: "Descontos e entrega grátis das lojas de Rinópolis." },
  { emoji: "🏪", title: "Direto com a loja", text: "Pedido pronto no WhatsApp, sem taxa de app." },
  { emoji: "⭐", title: "Avalie quem te atendeu", text: "Sua nota ajuda a cidade a escolher melhor." },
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
          <section className="mt-10 lg:hidden" aria-labelledby="perks-m">
            <h2 id="perks-m" className="text-[17px] font-bold text-ink">
              Com sua conta você pode
            </h2>
            <ul className="mt-3 grid grid-cols-2 gap-3">
              {PERKS.map((p) => (
                <li key={p.title} className="rounded-2xl bg-sunken p-3.5">
                  <Emoji char={p.emoji} className="text-[30px]" />
                  <b className="mt-2 block text-[14px] font-semibold leading-tight text-ink">{p.title}</b>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">{p.text}</span>
                </li>
              ))}
            </ul>
            <CityNumbers stores={stores} coupons={coupons} className="mt-3" />
          </section>
        </main>

        {/* painel ilustrado (desktop) */}
        <aside
          className="relative isolate hidden self-start overflow-hidden rounded-3xl p-10 text-white lg:sticky lg:top-8 lg:block"
          style={{ background: "linear-gradient(140deg, #EA1D2C 0%, #B3121F 100%)" }}
          aria-label="Por que criar uma conta"
        >
          <span
            aria-hidden
            className="absolute inset-0 -z-10 opacity-50"
            style={{ backgroundImage: "radial-gradient(rgb(255 255 255 / .14) 1.4px, transparent 1.6px)", backgroundSize: "20px 20px" }}
          />
          <span
            aria-hidden
            className="absolute right-8 top-8 -z-10 grid size-[200px] place-items-center rounded-full bg-white shadow-[inset_0_-14px_30px_rgb(0_0_0/.10)] xl:right-12"
          >
            <span className="relative block">
              <Emoji char="🛍️" className="rotate-[-8deg] text-[100px] drop-shadow-[0_16px_18px_rgb(0_0_0/.25)]" />
              <Emoji char="❤️" className="absolute -left-10 top-0 rotate-[-14deg] text-[40px]" />
              <Emoji char="🎟️" className="absolute -bottom-4 -left-6 rotate-[12deg] text-[44px]" />
              <Emoji char="✨" className="absolute -right-3 -top-4 text-[34px]" />
            </span>
          </span>

          <div className="min-h-[200px] max-w-[300px] xl:max-w-[340px]">
            <p className="text-[12px] font-semibold uppercase tracking-[.08em] text-white/85">RinoShop · Rinópolis, SP</p>
            <h2 className="mt-2 text-[34px] font-extrabold leading-[1.05] tracking-[-0.02em]">Rinópolis inteira num só app</h2>
            <p className="mt-3 text-[15px] text-white/90">Lojas, restaurantes, farmácias e serviços com horários atualizados.</p>
          </div>

          <CityNumbers stores={stores} coupons={coupons} onColor className="mt-8" />

          <ul className="mt-6 grid grid-cols-2 gap-3">
            {PERKS.map((p) => (
              <li key={p.title} className="rounded-2xl bg-white p-4 text-fg shadow-[0_8px_24px_rgb(0_0_0/.12)]">
                <span className="grid size-12 place-items-center rounded-full bg-sunken">
                  <Emoji char={p.emoji} className="text-[28px]" />
                </span>
                <b className="mt-3 block text-[15px] font-semibold leading-tight text-ink">{p.title}</b>
                <span className="mt-1 block text-[13px] leading-snug text-fg-2">{p.text}</span>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white/12 p-4 backdrop-blur-sm">
            <Emoji char="🛵" className="text-[34px]" />
            <p className="text-[14px] leading-snug">
              <b className="font-semibold">Entrega Grátis</b> em várias lojas da cidade — é só procurar o selo.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function CityNumbers({
  stores,
  coupons,
  onColor,
  className,
}: {
  stores: number;
  coupons: number;
  onColor?: boolean;
  className?: string;
}) {
  const items = [
    { emoji: "🏪", value: stores, label: stores === 1 ? "loja no app" : "lojas no app" },
    { emoji: "🎟️", value: coupons, label: coupons === 1 ? "cupom valendo" : "cupons valendo" },
  ];
  return (
    <div className={`grid grid-cols-2 gap-3 ${className ?? ""}`}>
      {items.map((i) => (
        <div
          key={i.label}
          className={
            onColor
              ? "flex items-center gap-3 rounded-2xl bg-white/12 px-4 py-3"
              : "flex items-center gap-3 rounded-2xl border border-line px-3.5 py-3"
          }
        >
          <Emoji char={i.emoji} className="text-[26px]" />
          <span className="grid leading-tight">
            <b className={onColor ? "text-[20px] font-extrabold" : "text-[18px] font-extrabold text-ink"}>{i.value}</b>
            <span className={onColor ? "text-[12.5px] text-white/85" : "text-[12px] text-fg-2"}>{i.label}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
