import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ChevronLeft, Store } from "lucide-react";
import { Wordmark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

/**
 * Telas de entrar e cadastrar no estilo "boas-vindas" dos apps de iPhone: fundo tinta,
 * o horizonte de Rinópolis nascendo no topo, a marca no centro e os botões empilhados
 * embaixo. Tudo chapado nas cores da marca (tinta, vermelho e branco): o aro do planeta
 * é uma linha vermelha e o "sol" é o pingo branco, sem brilho nem degradê.
 */

/* estrelas fixas (mesma posição no servidor e no cliente): x%, y%, tamanho px, opacidade */
const STARS: [number, number, number, number][] = [
  [6, 12, 1.5, 0.5], [14, 30, 1, 0.35], [21, 8, 1, 0.3], [27, 44, 1.5, 0.25], [33, 19, 1, 0.45],
  [39, 61, 1, 0.2], [44, 6, 1.5, 0.4], [49, 35, 1, 0.3], [55, 14, 1, 0.5], [61, 50, 1.5, 0.22],
  [66, 26, 1, 0.38], [72, 9, 1.5, 0.3], [77, 40, 1, 0.42], [83, 18, 1, 0.28], [88, 57, 1.5, 0.3],
  [93, 31, 1, 0.45], [97, 11, 1, 0.3], [9, 52, 1, 0.22], [17, 68, 1.5, 0.18], [52, 72, 1, 0.15],
  [69, 66, 1, 0.2], [84, 76, 1, 0.15], [3, 80, 1, 0.14], [36, 84, 1, 0.12],
];

/** Céu: estrelas fixas piscando devagar na parte de cima */
function Stars({ height }: { height: string }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0" style={{ height }}>
      {STARS.map(([x, y, s, o], i) => (
        <span
          key={i}
          className="twinkle absolute rounded-full bg-white"
          style={
            {
              left: `${x}%`,
              top: `${y}%`,
              width: s,
              height: s,
              "--o": o,
              "--d": `${(i % 7) * 0.6}s`,
              "--t": `${3.2 + (i % 5) * 0.7}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/**
 * O horizonte: um planeta enorme (260% da largura da tela) com aro vermelho, e o sol
 * no aro, um pouco à direita (o planeta inteiro gira 8° e o sol fica no topo dele).
 * `top` é onde o aro passa no centro, medido a partir do elemento pai.
 */
function Planet({ top, className }: { top: string; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "horizon-in pointer-events-none absolute left-1/2 aspect-square w-[260vw] rounded-full border-[1.5px] border-brand bg-[#181817] [--sun-angle:8deg]",
        className,
      )}
      style={{ top, transform: "translateX(-50%) rotate(var(--sun-angle))" }}
    >
      {/* atmosfera: um segundo aro bem fino, branco e quase transparente */}
      <span className="absolute -inset-[11px] rounded-full border border-white/[.07]" />
      {/* o sol: o pingo da marca nascendo no horizonte */}
      <span
        className="sun-in absolute left-1/2 top-0 size-[9px] rounded-full bg-white ring-[5px] ring-white/[.08]"
        style={{ transform: "translate(-50%, -50%)" }}
      />
    </div>
  );
}

/** Barra do topo no fundo escuro: voltar à esquerda e, opcional, um atalho à direita */
function TopBar({ back, center, right }: { back: { href: string; label: string }; center?: ReactNode; right?: ReactNode }) {
  return (
    <div className="relative z-10 mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between px-3 pt-[env(safe-area-inset-top)] sm:px-6 sm:pt-4">
      <Link
        href={back.href}
        aria-label={back.label}
        className="grid size-11 place-items-center rounded-full text-white transition-colors hover:bg-white/10"
      >
        <ChevronLeft className="size-6" strokeWidth={2} />
      </Link>
      {center && <div className="absolute left-1/2 -translate-x-1/2">{center}</div>}
      {right ?? <span className="size-11" />}
    </div>
  );
}

/** distância do aro do planeta até o topo do bloco da marca */
const RIM_GAP = "clamp(72px, 15svh, 170px)";

const footLink = "rounded-md px-1 py-1.5 transition-colors hover:text-white";

/**
 * Tela de boas-vindas (entrar/cadastrar): horizonte, marca e frase no centro, os botões
 * e os links de privacidade e termos no rodapé.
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
    <div className="auth-dark relative flex min-h-dvh flex-col overflow-hidden bg-ink text-white">
      <Stars height="62%" />
      <TopBar
        back={{ href: "/", label: "Voltar ao início" }}
        right={
          <Link
            href="/cadastro/empresa"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 px-3.5 text-[13px] font-semibold text-white/85 transition-colors hover:border-white/30 hover:text-white"
          >
            <Store className="size-[15px]" strokeWidth={2} />
            Para lojas
          </Link>
        }
      />

      {/* espaço do céu: nunca menor que a distância do aro até a marca (o aro não sobe na barra do topo) */}
      <div className="flex-1" style={{ minHeight: `calc(${RIM_GAP} - 16px)` }} />

      {/* o aro fica sempre a uma distância fixa acima da marca, em qualquer altura de tela */}
      <main className="relative z-10 mx-auto w-full max-w-[420px] px-5 pb-[max(env(safe-area-inset-bottom),18px)] pt-10">
        <Planet top={`calc(-1 * ${RIM_GAP})`} className="-z-10" />
        <div className="stagger">
        <div className="mb-9 grid justify-items-center text-center">
          <Wordmark title="Vitraa" className="h-[38px] text-white" />
          <h1 className="mt-5 text-[22px] font-semibold leading-tight tracking-[-0.025em]">{title}</h1>
          <p className="mt-1.5 max-w-[300px] text-[14.5px] leading-snug text-white/55 [@media(max-height:620px)]:hidden">{text}</p>
        </div>
        {notice}
        {children}
        <p className="mt-6 text-center text-[14px] text-white/55">
          {switchRow.text}{" "}
          <Link href={switchRow.href} className="font-semibold text-white underline-offset-4 hover:underline">
            {switchRow.cta}
          </Link>
        </p>
        <nav aria-label="Documentos" className="mt-7 flex justify-center gap-6 text-[13px] text-white/40">
          <Link href="/privacidade" className={footLink}>
            Política de privacidade
          </Link>
          <Link href="/termos" className={footLink}>
            Termos de uso
          </Link>
        </nav>
        </div>
      </main>
    </div>
  );
}

/**
 * Folha branca sobre o fundo escuro, para os formulários (e-mail e senha, esqueci a
 * senha, criar senha...). No celular sobe de baixo, com cantos arredondados em cima;
 * do tablet para cima vira um cartão centralizado sobre o planeta.
 */
export function AuthSheet({ back, children }: { back: { href: string; label: string }; children: ReactNode }) {
  return (
    <div className="auth-dark relative flex min-h-dvh flex-col overflow-hidden bg-ink">
      <Stars height="40%" />
      <Planet top="clamp(96px, 16svh, 150px)" />
      <TopBar
        back={back}
        center={
          <Link href="/" aria-label="Vitraa, início" className="block">
            <Wordmark className="h-[22px] text-white" />
          </Link>
        }
      />
      <main className="sheet-up relative z-10 mt-[clamp(40px,9svh,90px)] flex-1 rounded-t-[28px] bg-white px-5 pb-[max(env(safe-area-inset-bottom),48px)] pt-8 sm:mx-auto sm:mb-12 sm:w-full sm:max-w-[500px] sm:flex-none sm:rounded-[28px] sm:px-10 sm:pb-10 sm:pt-10">
        <div className="stagger mx-auto w-full max-w-[400px]">{children}</div>
      </main>
    </div>
  );
}
