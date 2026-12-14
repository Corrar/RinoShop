import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Mascot } from "@/components/brand/mascot";
import { WhatsAppIcon } from "@/components/site/icons";
import { PILOT_SEATS, type PilotSeats } from "@/lib/pilot-shared";
import { siteUrl } from "@/lib/site";
import { cn } from "@/lib/utils";

/**
 * Home enquanto a cidade ainda não tem nenhuma loja: uma tela de lançamento calma,
 * no lugar de um "vazio". Título grande em duas cores (preto + cinza), o mascote
 * espiando por cima de um cartão branco dividido em dois: para lojistas (vagas do
 * piloto numa barra de uso) e para clientes (indicar uma loja pelo WhatsApp).
 */
export function CityLaunch({ seats, greeting, firstName }: { seats: PilotSeats; greeting: string; firstName?: string }) {
  const pilotOpen = seats.next !== null;
  const share = `https://wa.me/?text=${encodeURIComponent(
    `Conhece o Vitraa? É o app do comércio de Rinópolis e está abrindo agora. Cadastra a sua loja, é grátis: ${siteUrl()}/cadastro/empresa`,
  )}`;

  return (
    <div className="mx-auto max-w-[1000px]">
      {/* TOPO: status, título em duas cores e a legenda */}
      <section aria-labelledby="home-title" className="stagger pt-8 text-center md:pt-16">
        <p className="inline-flex h-8 items-center gap-2 rounded-full border-[1.5px] border-ink/12 bg-card px-3.5 text-[13px] font-medium text-ink">
          <span aria-hidden="true" className="relative grid size-2 place-items-center">
            <span className="absolute size-2 animate-ping rounded-full bg-brand/60 motion-reduce:hidden" />
            <span className="size-2 rounded-full bg-brand" />
          </span>
          Rinópolis · abrindo agora
        </p>
        <h1
          id="home-title"
          className="mx-auto mt-6 max-w-[12ch] text-balance text-[44px] font-bold leading-[.98] tracking-[-0.055em] text-ink sm:text-[60px] md:text-[76px]"
        >
          A cidade inteira, <span className="text-muted">quase aqui.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-[44ch] text-[16px] leading-snug text-fg-2 md:text-[19px]">
          {greeting}
          {firstName ? `, ${firstName}` : ""}. Estamos abrindo o Vitraa com as primeiras lojas de Rinópolis. Logo, restaurantes, lojas
          e serviços da cidade aparecem aqui.
        </p>
      </section>

      {/* CARTÃO: mascote espiando por cima da borda, duas metades */}
      <section aria-label="Como participar" className="rise relative mt-[92px] md:mt-[120px]" style={{ "--d": 4 } as React.CSSProperties}>
        <span aria-hidden="true" className="pointer-events-none absolute -top-[64px] left-1/2 z-10 -translate-x-1/2 md:-top-[78px] md:left-auto md:right-16 md:translate-x-0">
          <Mascot sizes="120px" className="w-[96px] drop-shadow-[0_10px_12px_rgb(120_40_10/.16)] md:w-[116px]" />
        </span>

        <div className="grid gap-px overflow-hidden rounded-[32px] bg-line-2 shadow-[0_40px_80px_-48px_rgb(30_28_24/.35)] md:grid-cols-2">
          {/* PARA LOJISTAS */}
          <article className="flex flex-col bg-white px-6 pb-7 pt-12 sm:px-9 sm:pb-9 md:pt-14">
            <Tag>Para lojistas</Tag>
            <h2 className="mt-4 text-balance text-[26px] font-bold leading-[1.05] tracking-[-0.04em] text-ink md:text-[32px]">
              Abra a sua vitrine primeiro.
            </h2>
            <p className="mt-3 max-w-[38ch] text-[15px] leading-relaxed text-fg-2">
              {pilotOpen
                ? `As ${PILOT_SEATS} primeiras empresas entram no projeto piloto, com o selo de empresa piloto na página para sempre.`
                : "Cadastre a sua loja e apareça para toda a cidade, com pedidos direto pelo app."}
            </p>

            {pilotOpen && <SeatBar taken={seats.taken} />}

            <ul className="mt-6 flex flex-wrap gap-1.5" aria-label="Condições">
              {["Comece grátis", "Sem cartão", "Poucos minutos"].map((t) => (
                <li key={t}>
                  <Tag soft>{t}</Tag>
                </li>
              ))}
            </ul>

            <div className="mt-auto pt-8">
              <Link
                href="/cadastro/empresa"
                className="press group inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-[16px] font-semibold text-white transition-colors hover:bg-black sm:w-auto"
              >
                Cadastrar minha loja
                <ArrowRight className="size-[18px] transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
          </article>

          {/* PARA VOCÊ */}
          <article className="flex flex-col bg-white px-6 pb-7 pt-9 sm:px-9 sm:pb-9 md:pt-14">
            <Tag>Para você</Tag>
            <h2 className="mt-4 text-balance text-[26px] font-bold leading-[1.05] tracking-[-0.04em] text-ink md:text-[32px]">
              Conhece uma loja que devia estar aqui?
            </h2>
            <p className="mt-3 max-w-[38ch] text-[15px] leading-relaxed text-fg-2">
              Mande o Vitraa para ela pelo WhatsApp. Cada loja que entra deixa a cidade inteira mais perto.
            </p>

            <GhostList />

            <div className="mt-auto pt-8">
              <a
                href={share}
                target="_blank"
                rel="noopener noreferrer"
                className="press inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-ink/15 bg-white px-6 text-[16px] font-semibold text-ink transition-colors hover:border-ink/30 hover:bg-bg sm:w-auto"
              >
                <WhatsAppIcon className="size-[18px]" /> Indicar uma loja
              </a>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}

/** Pílula de contorno (como as etiquetas do fivebot) */
function Tag({ children, soft }: { children: React.ReactNode; soft?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center self-start rounded-full border-[1.5px] px-3 text-[12.5px] font-semibold",
        soft ? "border-line-2 text-fg-2" : "border-ink text-ink",
      )}
    >
      {children}
    </span>
  );
}

/** Vagas do piloto como barra de uso: 10 segmentos, laranja os já ocupados */
function SeatBar({ taken }: { taken: number }) {
  const left = PILOT_SEATS - taken;
  return (
    <div className="mt-7 rounded-[20px] bg-bg px-4 py-4">
      <p className="flex items-baseline justify-between gap-3 text-[13.5px]">
        <span className="font-semibold text-ink">Vagas do piloto</span>
        <span className="tabular-nums text-fg-2">
          <b className="font-semibold text-ink">{left}</b> de {PILOT_SEATS} livres
        </span>
      </p>
      <div
        role="meter"
        aria-label="Vagas do piloto ocupadas"
        aria-valuemin={0}
        aria-valuemax={PILOT_SEATS}
        aria-valuenow={taken}
        className="mt-3 grid grid-cols-10 gap-1"
      >
        {Array.from({ length: PILOT_SEATS }, (_, i) => (
          <span key={i} className={cn("h-2 rounded-full", i < taken ? "bg-brand" : "bg-ink/10")} />
        ))}
      </div>
      <p className="mt-2.5 text-[12.5px] text-fg-3">
        {taken === 0 ? "Nenhuma ocupada ainda: a nº 1 pode ser a sua." : left === 1 ? "Só resta a última vaga." : "As vagas são numeradas e não voltam."}
      </p>
    </div>
  );
}

/** Prévia do que vem por aí: linhas "fantasma" de lojas que ainda vão chegar */
function GhostList() {
  const rows = [
    ["A padaria da esquina", "Pão quentinho de manhã"],
    ["A pizzaria do bairro", "Entrega à noite"],
    ["A farmácia de plantão", "Aberta até mais tarde"],
  ];
  return (
    <ul aria-hidden="true" className="mt-7 grid gap-1 rounded-[20px] bg-bg p-2">
      {rows.map(([name, line], i) => (
        <li key={name} className={cn("flex items-center gap-3 rounded-[14px] px-2.5 py-2", i === 0 && "bg-white")}>
          <span className="size-10 shrink-0 rounded-[12px] border-[1.5px] border-dashed border-ink/20" />
          <span className="min-w-0 flex-1">
            <b className="block truncate text-[14px] font-semibold text-ink">{name}</b>
            <span className="block truncate text-[12.5px] text-fg-3">{line}</span>
          </span>
          <span className="hidden shrink-0 rounded-full border-[1.5px] border-line-2 px-2.5 py-0.5 text-[11.5px] font-medium text-fg-3 sm:inline">
            em breve
          </span>
        </li>
      ))}
    </ul>
  );
}
