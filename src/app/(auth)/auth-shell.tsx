import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ChevronLeft, Store } from "lucide-react";
import { Wordmark } from "@/components/brand/logo";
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
 * x: centro em % da largura; lift: quanto sobe acima do bloco; size: largura em px.
 */
const TAGS = [
  { x: 56, lift: 0, size: "clamp(80px, 12svh, 120px)", tone: "fill-white", d: 0, sway: 3.4 },
  { x: 33, lift: 64, size: "clamp(46px, 6.6svh, 66px)", tone: "fill-ink", d: 160, sway: 4.1 },
] as const;

function HangingTags() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-full -z-10 mb-[clamp(18px,4svh,40px)]">
      {TAGS.map((t, i) => (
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
function TopBar({ back, center, right }: { back: { href: string; label: string }; center?: ReactNode; right?: ReactNode }) {
  return (
    <div className="relative z-20 mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between px-3 pt-[env(safe-area-inset-top)] sm:px-6 sm:pt-4">
      <Link
        href={back.href}
        aria-label={back.label}
        className="grid size-11 place-items-center rounded-full text-white transition-colors hover:bg-white/15"
      >
        <ChevronLeft className="size-6" strokeWidth={2.2} />
      </Link>
      {center && <div className="absolute left-1/2 -translate-x-1/2">{center}</div>}
      {right ?? <span className="size-11" />}
    </div>
  );
}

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
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-brand text-ink">
      <TopBar
        back={{ href: "/", label: "Voltar ao início" }}
        right={
          <Link
            href="/cadastro/empresa"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-[13px] font-semibold text-ink transition-colors hover:bg-white/90"
          >
            <Store className="size-[15px]" strokeWidth={2.2} />
            Para lojas
          </Link>
        }
      />

      {/* espaço das etiquetas: nunca menor que a maior delas, para não subirem na barra do topo */}
      <div className="flex-1" style={{ minHeight: "clamp(150px, 24svh, 260px)" }} />

      <main className="relative z-10 mx-auto w-full max-w-[420px] px-5 pb-[max(env(safe-area-inset-bottom),18px)]">
        <HangingTags />
        <div className="stagger">
          <div className="mb-8 grid justify-items-center text-center">
            <Wordmark title="Vitraa" className="h-[40px] text-white" />
            <h1 className="mt-5 text-[24px] font-bold leading-tight tracking-[-0.03em] text-white">{title}</h1>
            <p className="mt-1 max-w-[300px] text-[15px] font-medium leading-snug [@media(max-height:620px)]:hidden">{text}</p>
          </div>
          {notice}
          {children}
          <p className="mt-6 text-center text-[14.5px]">
            {switchRow.text}{" "}
            <Link href={switchRow.href} className="font-bold underline underline-offset-4 hover:no-underline">
              {switchRow.cta}
            </Link>
          </p>
          {/* entrar com Google/Apple pode criar a conta: o aceite fica registrado (User.termsAcceptedAt) */}
          <p className="mx-auto mt-6 max-w-[320px] text-center text-[13px] font-medium leading-snug">
            Ao continuar, você concorda com os{" "}
            <Link href="/termos" className="font-semibold underline underline-offset-2 hover:no-underline">
              Termos de uso
            </Link>{" "}
            e a{" "}
            <Link href="/privacidade" className="font-semibold underline underline-offset-2 hover:no-underline">
              Política de privacidade
            </Link>
            .
          </p>
        </div>
      </main>
    </div>
  );
}

/**
 * Folha branca sobre o vermelho, para os formulários (e-mail e senha, esqueci a senha,
 * criar senha...). No celular sobe de baixo, com cantos arredondados em cima; do tablet
 * para cima vira um cartão centralizado.
 */
export function AuthSheet({ back, children }: { back: { href: string; label: string }; children: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col bg-brand">
      <TopBar
        back={back}
        center={
          <Link href="/" aria-label="Vitraa, início" className="block">
            <Wordmark className="h-[24px] text-white" />
          </Link>
        }
      />
      <main className="sheet-up relative z-10 mt-6 flex-1 rounded-t-[28px] bg-white px-5 pb-[max(env(safe-area-inset-bottom),48px)] pt-8 sm:mx-auto sm:mb-12 sm:mt-10 sm:w-full sm:max-w-[500px] sm:flex-none sm:rounded-[28px] sm:px-10 sm:pb-10 sm:pt-10">
        <div className="stagger mx-auto w-full max-w-[400px]">{children}</div>
      </main>
    </div>
  );
}
