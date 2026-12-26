import Link from "next/link";
import { SERVED_CITIES, SERVED_CITIES_TEXT } from "@/lib/served-cities";
import type { CSSProperties, ReactNode } from "react";
import { ChevronLeft, Store } from "lucide-react";
import { Wordmark } from "@/components/brand/logo";
import { Mascot } from "@/components/brand/mascot";
import { WORDMARK_TAG_BOX, WORDMARK_TAG_PATH, WORDMARK_TAG_PIVOT } from "@/components/brand/wordmark-path";
import { cn } from "@/lib/utils";

/**
 * Telas de entrar e cadastrar no layout de "boas-vindas" dos apps de iPhone (visual no
 * topo, marca no centro, botões empilhados embaixo), com a identidade do Vitraa: o
 * vermelho da abertura do app, branco e tinta, e a etiqueta do pingo do "i" como desenho.
 */

/*
 * A etiqueta do pingo do "i" do logotipo, pendurada pelo furo (girada 120° em torno
 * dele). viewBox recortado com o furo e a ponta no centro horizontal.
 */
const TAG_BOX = WORDMARK_TAG_BOX;
/** o fio termina na ponta de cima da etiqueta (0,9 abaixo do topo do viewBox), um pouco por trás dela: nada atravessa o furo */
const TIP_TUCK = 2.2;

/**
 * Etiquetas penduradas, como numa vitrine: cada uma presa num fio que sobe até o topo
 * da tela. Ficam logo acima da marca (o pai é o bloco da marca), em qualquer altura de tela.
 * x: centro em % da largura; lift: quanto sobe acima do bloco; size: largura em px
 * (`big`: na coluna da marca, no computador).
 */
const TAGS = [
  { x: 56, lift: 0, size: "clamp(56px, 8.4svh, 80px)", big: { lift: 0, size: "clamp(80px, 12svh, 120px)" }, tone: "fill-white", d: 0, sway: 3.4 },
  { x: 33, lift: 42, size: "clamp(33px, 4.7svh, 45px)", big: { lift: 64, size: "clamp(46px, 6.6svh, 66px)" }, tone: "fill-ink", d: 160, sway: 4.1 },
] as const;

function HangingTags({ big = false }: { big?: boolean }) {
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-x-0 bottom-full -z-10", big ? "mb-[clamp(18px,4svh,40px)]" : "mb-[clamp(14px,3svh,28px)]")}>
      {TAGS.map((t) => (big ? { ...t, ...t.big } : t)).map((t, i) => (
        <div key={i} className="absolute bottom-0" style={{ left: `${t.x}%`, bottom: t.lift, width: t.size, marginLeft: `calc(${t.size} / -2)` }}>
          <div className="tag-drop" style={{ "--d": `${t.d}ms` } as CSSProperties}>
            <div className="tag-sway flex flex-col items-center" style={{ "--t": `${t.sway}s` } as CSSProperties}>
              <span className="block h-[100svh] w-[1.5px] bg-ink" />
              <svg
                viewBox={`${TAG_BOX.x} ${TAG_BOX.y} ${TAG_BOX.w} ${TAG_BOX.h}`}
                className={cn("block w-full", t.tone)}
                style={{ marginTop: `calc(${t.size} * ${(TIP_TUCK / TAG_BOX.w).toFixed(4)} * -1)` }}
              >
                <path
                  d={WORDMARK_TAG_PATH}
                  fillRule="evenodd"
                  transform={`rotate(120.3 ${WORDMARK_TAG_PIVOT.x} ${WORDMARK_TAG_PIVOT.y})`}
                />
              </svg>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Barra do topo no fundo vermelho: voltar à esquerda e, opcional, a marca e um atalho */
function TopBar({
  back,
  center,
  right,
  className,
}: {
  back: { href: string; label: string };
  center?: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative z-20 mx-auto flex h-[calc(48px+env(safe-area-inset-top))] w-full max-w-[1200px] items-center justify-between px-3 pt-[env(safe-area-inset-top)] sm:h-14 sm:px-6 sm:pt-4",
        className,
      )}
    >
      <Link
        href={back.href}
        aria-label={back.label}
        className="grid size-11 place-items-center rounded-full text-white transition-colors hover:bg-white/15"
      >
        <ChevronLeft className="size-[22px]" strokeWidth={2.2} />
      </Link>
      {center && <div className="absolute left-1/2 -translate-x-1/2">{center}</div>}
      {right ?? <span className="size-11" />}
    </div>
  );
}


/**
 * Lado da marca, só do computador (lg para cima): o vermelho da abertura com as
 * etiquetas penduradas, a marca, a frase do app e o Rino espiando do canto. O login
 * fica na coluna branca ao lado. Acompanha a rolagem (sticky) se o formulário for longo.
 */
function BrandSide({ back }: { back: { href: string; label: string } }) {
  return (
    <aside className="relative hidden overflow-hidden bg-brand text-ink lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
      <div className="relative z-20 flex h-[72px] items-center px-[clamp(28px,4vw,56px)] pt-2">
        <Link
          href={back.href}
          className="-ml-3 inline-flex h-10 items-center gap-1 rounded-full pl-1.5 pr-4 text-[14.5px] font-semibold text-white transition-colors hover:bg-white/15"
        >
          <ChevronLeft className="size-[22px]" strokeWidth={2.2} />
          {back.label}
        </Link>
      </div>

      {/* espaço das etiquetas, como no celular */}
      <div className="flex-1" style={{ minHeight: "clamp(170px, 26svh, 300px)" }} />

      <div className="relative z-10 px-[clamp(40px,5.5vw,88px)] pb-[clamp(44px,9svh,96px)]">
        <HangingTags big />
        <div className="stagger max-w-[480px]">
          <Link href="/" aria-label="Vitraa, início" className="inline-block">
            <Wordmark className="h-[clamp(44px,4.4vw,60px)] text-white" />
          </Link>
          <p className="mt-8 text-[clamp(36px,3.6vw,54px)] font-bold leading-[1.02] tracking-[-0.04em] text-white">
            Tudo da sua cidade,
            <br />
            num toque.
          </p>
          <p className="mt-4 max-w-[400px] text-[17px] font-medium leading-snug">
            Lojas, pedidos e cupons do comércio de {SERVED_CITIES_TEXT} num só lugar.
          </p>
          <ul className="mt-7 flex flex-wrap gap-2">
            {SERVED_CITIES.map((s) => `${s.name}/${s.uf}`).map((c) => (
              <li
                key={c}
                className="inline-flex h-8 items-center rounded-full border-[1.5px] border-ink px-3.5 text-[13.5px] font-semibold"
              >
                {c}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* o Rino espia da borda de baixo, sem cobrir o texto */}
      <div className="pointer-events-auto absolute -bottom-[clamp(28px,3.4vw,48px)] right-[clamp(24px,4vw,64px)] hidden w-[clamp(150px,13vw,220px)] xl:block">
        <Mascot sizes="220px" className="w-full drop-shadow-[0_24px_26px_rgb(120_40_10/.25)]" />
      </div>
    </aside>
  );
}

/** Grade do computador: marca à esquerda, login à direita. No celular é só a coluna do login. */
const SPLIT = "lg:grid lg:grid-cols-[minmax(0,1.12fr)_minmax(480px,1fr)] lg:bg-white";

/* texto pequeno no vermelho vai em tinta (4,6:1); branco só em tamanho grande */
/**
 * Tela de boas-vindas (entrar/cadastrar), no vermelho da abertura do app: etiquetas do
 * logotipo penduradas no topo, a marca em branco no centro, os botões empilhados e os
 * links de privacidade e termos no rodapé.
 */
export function AuthWelcome({
  title,
  text,
  notice,
  children,
  switchRow,
}: {
  title: string;
  text: string;
  notice?: ReactNode;
  children: ReactNode;
  switchRow: { text: string; cta: string; href: string };
}) {
  const forStores = (
    <Link
      href="/cadastro/empresa"
      className="hit inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-semibold lg:h-9 lg:px-3.5 lg:text-[13px] text-ink transition-colors hover:bg-white/90 lg:bg-bg lg:hover:bg-sunken"
    >
      <Store className="size-3.5 lg:size-[15px]" strokeWidth={2.2} />
      Para lojas
    </Link>
  );

  return (
    <div className={cn("relative min-h-dvh bg-brand text-ink", SPLIT)}>
      <BrandSide back={{ href: "/", label: "Voltar ao início" }} />

      <div className="relative flex min-h-dvh flex-col overflow-hidden lg:overflow-visible">
        <TopBar className="lg:hidden" back={{ href: "/", label: "Voltar ao início" }} right={forStores} />
        <div className="hidden h-[72px] items-center justify-end px-10 pt-2 lg:flex">{forStores}</div>

        {/* sobra de tela: a maior parte acima da marca, o resto entre ela e os botões (que ficam no pé, perto do dedo).
            espaço das etiquetas: nunca menor que a maior delas, para não subirem na barra do topo */}
        <div className="flex-1 lg:hidden" style={{ minHeight: "clamp(116px, 18svh, 190px)" }} />

        <main className="relative z-10 mx-auto flex w-full max-w-[420px] flex-[0.5_1_auto] flex-col px-5 pb-[max(env(safe-area-inset-bottom),18px)] lg:mb-auto lg:mt-auto lg:block lg:max-w-[440px] lg:flex-none lg:px-0 lg:pb-16">
          <div className="lg:hidden">
            <HangingTags />
          </div>
          <div className="stagger flex flex-1 flex-col lg:block">
            <div className="mb-auto grid justify-items-center pb-6 text-center lg:mb-9 lg:pb-0 lg:justify-items-start lg:text-left">
              <Wordmark title="Vitraa" className="h-[32px] text-white lg:hidden" />
              <h1 className="mt-4 text-[20px] font-bold leading-tight tracking-[-0.03em] text-white lg:mt-0 lg:text-[36px] lg:leading-[1.04] lg:tracking-[-0.035em] lg:text-ink">
                {title}
              </h1>
              <p className="mt-1 max-w-[270px] text-[13.5px] font-medium lg:text-[15px] leading-snug lg:mt-2.5 lg:max-w-[380px] lg:font-normal lg:text-fg-2 [@media(max-height:620px)]:hidden">
                {text}
              </p>
            </div>
            {notice}
            {children}
            <p className="mt-4 text-center text-[13.5px] lg:mt-7 lg:text-[14.5px] lg:text-left lg:text-fg-2">
              {switchRow.text}{" "}
              <Link href={switchRow.href} className="font-bold underline underline-offset-4 hover:no-underline lg:text-ink">
                {switchRow.cta}
              </Link>
            </p>
            {/* entrar com Google/Apple pode criar a conta: o aceite fica registrado (User.termsAcceptedAt) */}
            <p className="mx-auto mt-4 max-w-[290px] text-center text-[12px] lg:text-[13px] font-medium leading-snug lg:mx-0 lg:mt-10 lg:max-w-none lg:text-left lg:border-t lg:border-line-2 lg:pt-5 lg:font-normal lg:text-fg-2">
              Ao continuar, você concorda com os{" "}
              <Link href="/termos" className="font-semibold underline underline-offset-2 hover:no-underline lg:text-ink">
                Termos de uso
              </Link>{" "}
              e a{" "}
              <Link href="/privacidade" className="font-semibold underline underline-offset-2 hover:no-underline lg:text-ink">
                Política de privacidade
              </Link>
              .
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}

/**
 * Folha branca sobre o vermelho, para os formulários (e-mail e senha, esqueci a senha,
 * criar senha...). No celular sobe de baixo, com cantos arredondados em cima; no tablet
 * vira um cartão centralizado; no computador ocupa a coluna branca ao lado da marca.
 */
export function AuthSheet({ back, children }: { back: { href: string; label: string }; children: ReactNode }) {
  return (
    <div className={cn("relative min-h-dvh bg-brand", SPLIT)}>
      <BrandSide back={back} />

      <div className="relative flex min-h-dvh flex-col">
        <TopBar
          className="lg:hidden"
          back={back}
          center={
            <Link href="/" aria-label="Vitraa, início" className="block">
              <Wordmark className="h-[21px] text-white" />
            </Link>
          }
        />
        <main className="sheet-up relative z-10 mt-3 flex-1 rounded-t-[24px] bg-white px-5 pb-[max(env(safe-area-inset-bottom),32px)] pt-6 sm:mx-auto sm:mb-12 sm:mt-10 sm:w-full sm:max-w-[500px] sm:flex-none sm:rounded-[28px] sm:px-10 sm:pb-10 sm:pt-10 lg:mb-auto lg:mt-auto lg:max-w-[520px] lg:rounded-none lg:px-10 lg:py-16">
          <div className="stagger mx-auto w-full max-w-[400px] lg:max-w-[440px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
