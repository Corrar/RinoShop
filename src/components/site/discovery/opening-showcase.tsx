import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PILOT_SEATS, type PilotSeats } from "@/lib/pilot-shared";
import { siteUrl } from "@/lib/site";
import { WhatsAppIcon } from "@/components/site/icons";
import { cn } from "@/lib/utils";

/**
 * Home sem nenhuma loja ainda: em vez de um "vazio", a vitrine da cidade abrindo.
 * Cartão laranja da marca com uma fachada desenhada ("sua loja aqui"), as vagas do
 * projeto piloto e duas saídas: cadastrar a própria loja ou indicar uma pelo WhatsApp.
 */
export function OpeningShowcase({ seats }: { seats: PilotSeats }) {
  const pilotOpen = seats.next !== null;
  const share = `https://wa.me/?text=${encodeURIComponent(
    `Conhece o Vitraa? É o app do comércio de Rinópolis e está abrindo agora. Cadastra a sua loja, é grátis: ${siteUrl()}/cadastro/empresa`,
  )}`;

  return (
    <section
      aria-labelledby="opening-title"
      className="relative isolate overflow-hidden rounded-[28px] bg-brand px-6 pb-8 pt-7 text-white sm:px-10 sm:py-10"
    >
      {/* luz suave vinda do canto, só branco sobre o laranja */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-[15%] -top-[45%] -z-10 size-[420px] rounded-full bg-[radial-gradient(closest-side,rgb(255_255_255/0.16),transparent)]"
      />

      <div className="grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,300px)] md:gap-12">
        <div className="min-w-0">
          {pilotOpen && (
            <p className="inline-flex h-8 items-center gap-2 rounded-full bg-white/15 pl-1.5 pr-3.5 text-[12px] font-semibold uppercase tracking-[.08em]">
              <span className="grid size-5 place-items-center rounded-full bg-white text-[11px] tabular-nums text-ink">{seats.left}</span>
              Projeto piloto · {seats.left === 1 ? "última vaga" : `${seats.left} vagas`}
            </p>
          )}
          <h2
            id="opening-title"
            className="mt-4 max-w-[16ch] text-balance text-[30px] font-bold leading-[1.02] tracking-[-0.04em] sm:text-[40px]"
          >
            A vitrine de Rinópolis está abrindo.
          </h2>
          <p className="mt-3 max-w-[44ch] text-[15px] leading-relaxed text-white/85 sm:text-[16px]">
            As lojas da cidade estão chegando ao Vitraa. Tem um comércio?{" "}
            {pilotOpen ? (
              <>
                Entre agora e ganhe o <b className="font-semibold text-white">selo de empresa piloto</b> na sua página, para sempre.
              </>
            ) : (
              "Entre agora e apareça para toda a cidade."
            )}{" "}
            Comece grátis, sem cartão.
          </p>

          <div className="mt-6 flex flex-wrap gap-2.5">
            <Link
              href="/cadastro/empresa"
              className="press inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-semibold text-ink transition-colors hover:bg-white/90"
            >
              Cadastrar minha loja <ArrowRight className="size-[18px]" />
            </Link>
            <a
              href={share}
              target="_blank"
              rel="noopener noreferrer"
              className="press inline-flex h-12 items-center gap-2 rounded-full border-[1.5px] border-white/45 px-5 text-[15px] font-semibold text-white transition-colors hover:bg-white/10"
            >
              <WhatsAppIcon className="size-[18px]" /> Indicar uma loja
            </a>
          </div>
        </div>

        <div className="grid justify-items-center gap-5 md:justify-items-end">
          <Storefront />
          {pilotOpen && <SeatDots taken={seats.taken} />}
        </div>
      </div>
    </section>
  );
}

/** Fachada de loja em traço branco: toldo listrado, vitrine vazia com "sua loja aqui" e a placa "em breve" */
function Storefront() {
  const scallops = Array.from({ length: 8 }, (_, i) => i);
  return (
    <svg viewBox="0 0 300 230" className="h-auto w-full max-w-[240px] md:max-w-[300px]" role="img" aria-label="Uma vitrine vazia esperando a sua loja">
      {/* fachada */}
      <rect x="22" y="58" width="256" height="166" rx="10" fill="none" stroke="#fff" strokeWidth="3" />
      {/* toldo: faixas alternadas e borda em ondas */}
      <g>
        {scallops.map((i) => (
          <rect key={`s${i}`} x={14 + i * 34} y="30" width="34" height="34" fill={i % 2 ? "rgb(255 255 255 / .28)" : "#fff"} />
        ))}
        {scallops.map((i) => (
          <path
            key={`w${i}`}
            d={`M${14 + i * 34} 63 a17 13 0 0 0 34 0 Z`}
            fill={i % 2 ? "rgb(255 255 255 / .28)" : "#fff"}
          />
        ))}
        <rect x="10" y="22" width="280" height="10" rx="5" fill="#fff" />
      </g>
      {/* vitrine vazia */}
      <rect x="42" y="98" width="148" height="104" rx="8" fill="rgb(255 255 255 / .1)" stroke="#fff" strokeWidth="2.5" strokeDasharray="7 6" />
      <text x="116" y="146" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="700" letterSpacing=".06em">
        SUA LOJA
      </text>
      <text x="116" y="166" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="700" letterSpacing=".06em">
        AQUI
      </text>
      {/* porta */}
      <rect x="208" y="98" width="52" height="126" rx="6" fill="none" stroke="#fff" strokeWidth="3" />
      <circle cx="248" cy="162" r="3.5" fill="#fff" />
      {/* placa pendurada "em breve" */}
      <path d="M220 104 L234 88 L248 104" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      <rect x="207" y="104" width="54" height="22" rx="5" fill="var(--color-ink)" />
      <text x="234" y="118.5" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="700" letterSpacing=".04em">
        EM BREVE
      </text>
    </svg>
  );
}

/** As 10 vagas do piloto: cheias as já ocupadas, vazadas as livres */
function SeatDots({ taken }: { taken: number }) {
  return (
    <div className="grid w-full max-w-[280px] gap-2 md:max-w-[300px]">
      <ol className="flex justify-between gap-1" aria-label={`Vagas do piloto: ${taken} de ${PILOT_SEATS} ocupadas`}>
        {Array.from({ length: PILOT_SEATS }, (_, i) => (
          <li
            key={i}
            className={cn(
              "grid size-[24px] place-items-center rounded-full text-[10.5px] font-semibold tabular-nums",
              i < taken ? "bg-white text-ink" : "border-[1.5px] border-white/55 text-white",
            )}
          >
            {i + 1}
          </li>
        ))}
      </ol>
      <p className="text-center text-[12px] font-medium text-white/80 md:text-right">
        {taken === 0 ? "Nenhuma vaga ocupada: a nº 1 pode ser sua" : `${taken} de ${PILOT_SEATS} vagas do piloto já ocupadas`}
      </p>
    </div>
  );
}
