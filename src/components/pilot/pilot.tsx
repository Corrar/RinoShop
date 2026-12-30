import type { CSSProperties } from "react";
import { Check, Sparkles, Ticket } from "lucide-react";
import { Wordmark } from "@/components/brand/logo";
import { Mascot } from "@/components/brand/mascot";
import { PILOT_SEATS, pilotLabel } from "@/lib/pilot-shared";
import { cn, normalize } from "@/lib/utils";

/**
 * Peças do projeto piloto (as 10 primeiras empresas): a fileira de vagas, o
 * ingresso numerado e o selo que aparece na página da loja.
 */

/** As 10 vagas lado a lado: ocupadas, a sua (com um anel) e as livres */
export function PilotSeats({ taken, mine, tone = "dark" }: { taken: number; mine: number | null; tone?: "dark" | "light" | "brand" }) {
  return (
    <ol className="grid grid-cols-5 gap-x-2 gap-y-8 sm:grid-cols-10 sm:gap-y-2" aria-label={`${taken} de ${PILOT_SEATS} vagas do piloto ocupadas`}>
      {Array.from({ length: PILOT_SEATS }, (_, i) => {
        const n = i + 1;
        const isMine = n === mine;
        const isTaken = !isMine && n <= taken;
        return (
          <li
            key={n}
            style={{ "--i": i } as CSSProperties}
            aria-label={isMine ? `Vaga ${n}: a sua` : isTaken ? `Vaga ${n}: ocupada` : `Vaga ${n}: livre`}
            className={cn(
              "pilot-seat relative grid aspect-[4/5] place-items-center rounded-[14px] text-[15px] font-bold tabular-nums sm:text-[16px]",
              isMine &&
                (tone === "brand"
                  ? "pilot-next bg-white text-brand [--ring:#fff]"
                  : "pilot-next bg-coral text-white shadow-[0_10px_24px_-10px_rgb(200_55_31/.8)]"),
              isTaken && (tone === "light" ? "bg-ink text-on-ink" : tone === "brand" ? "bg-ink text-on-ink" : "bg-white/[.14] text-white/70"),
              !isMine &&
                !isTaken &&
                (tone === "brand"
                  ? "border-[1.5px] border-white/45 text-white/85"
                  : tone === "light"
                    ? "border-[1.5px] border-dashed border-line-2 text-fg-3"
                    : "border-[1.5px] border-dashed border-white/25 text-white/40"),
            )}
          >
            {isTaken ? <Check className="size-4" strokeWidth={3} aria-hidden /> : pilotLabel(n)}
            {isMine && (
              <span
                className={cn(
                  "absolute -bottom-[22px] whitespace-nowrap text-[10.5px] font-bold uppercase tracking-[.1em]",
                  tone === "brand" ? "text-white" : "text-coral",
                )}
              >
                sua
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * O ingresso da loja piloto: número grande, nome da loja e a data de entrada.
 * `reserved` = ainda não é dela (o cadastro não terminou): mostra "reservada".
 * `tone`: laranja chapado da marca (padrão) ou papel branco (sobre fundo laranja).
 */
export function PilotTicket({
  number,
  storeName,
  since,
  reserved,
  tone = "brand",
  className,
}: {
  number: number;
  storeName?: string;
  since?: Date;
  reserved?: boolean;
  tone?: "brand" | "paper";
  className?: string;
}) {
  const month = (since ?? new Date()).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
  const paper = tone === "paper";
  return (
    <div className={cn("theme-light pilot-in relative w-full max-w-[360px] -rotate-2", className)}>
      <div
        className={cn(
          "pilot-ticket relative overflow-hidden rounded-[24px]",
          paper ? "bg-white text-ink shadow-[0_24px_48px_-28px_rgb(60_14_6/.55)]" : "bg-brand text-white shadow-[0_22px_44px_-28px_rgb(120_30_15/.6)]",
        )}
      >
        <div className="relative px-6 pb-5 pt-5">
          <div className="flex items-center justify-between gap-3">
            <Wordmark className={cn("h-[15px]", paper ? "text-brand" : "text-white")} />
            <span
              className={cn(
                "rounded-full border-[1.5px] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[.12em]",
                paper ? "border-ink/15 text-ink" : "border-white/50",
              )}
            >
              Projeto piloto
            </span>
          </div>
          <p className={cn("mt-6 text-[12px] font-semibold uppercase tracking-[.14em]", paper ? "text-fg-3" : "text-white/75")}>Empresa piloto</p>
          <p className="mt-1 flex items-baseline gap-1.5 font-bold leading-none tracking-[-0.05em]">
            <span className={cn("text-[13px] tracking-normal", paper ? "text-fg-3" : "text-white/75")}>nº</span>
            <span className={cn("text-[80px] tabular-nums", paper && "text-brand")}>{pilotLabel(number)}</span>
            <span className={cn("text-[26px]", paper ? "text-ink/25" : "text-white/55")}>/{PILOT_SEATS}</span>
          </p>
        </div>
        {/* picote */}
        <div aria-hidden className={cn("relative mx-5 border-t-2 border-dashed", paper ? "border-ink/15" : "border-white/35")} />
        <div className="relative flex items-end justify-between gap-3 px-6 pb-5 pt-4">
          <div className="min-w-0">
            <p className="truncate text-[16px] font-bold tracking-[-0.01em]">{storeName || "Sua loja aqui"}</p>
            <p className={cn("mt-0.5 text-[12.5px]", paper ? "text-fg-2" : "text-white/80")}>
              {reserved ? "Vaga reservada para você" : `Fundadora desde ${month}`}
            </p>
          </div>
          <Ticket className={cn("size-6 shrink-0", paper ? "text-ink/30" : "text-white/70")} strokeWidth={1.8} aria-hidden />
        </div>
      </div>
    </div>
  );
}

/** Selo na página da loja: "Loja piloto nº 4" */
export function PilotBadge({ number, className, soft = false }: { number: number; className?: string; soft?: boolean }) {
  return (
    <span
      title={`Uma das ${PILOT_SEATS} primeiras empresas do Vitraa`}
      className={cn(
        soft
          ? "inline-flex h-[22px] items-center gap-1 rounded-full bg-coral/10 pl-1.5 pr-2 text-[11.5px] font-semibold text-coral sm:h-6 sm:pr-2.5 sm:text-[12px]"
          : "inline-flex h-7 items-center gap-1.5 rounded-full bg-[linear-gradient(135deg,#ff6a4d,#c8371f)] pl-2 pr-3 text-[12.5px] font-semibold text-white shadow-[0_6px_14px_-8px_rgb(200_55_31/.9)]",
        className,
      )}
    >
      <Sparkles className={soft ? "size-3" : "size-3.5"} strokeWidth={2.4} aria-hidden />
      Loja piloto nº {number}
    </span>
  );
}

const CONFETTI = ["#ff6a4d", "#ffd166", "#1e1c18", "#34a86e", "#ffffff", "#eb3b25"];

/** Certificado do painel: aparece no primeiro acesso de uma loja piloto */
export function PilotCertificate({
  number,
  storeName,
  ownerName,
  since,
  pending,
  children,
}: {
  number: number;
  storeName: string;
  ownerName: string;
  since: Date;
  pending: boolean;
  children?: React.ReactNode;
}) {
  // loja com o nome da dona: "Lia, Lia Prado é..." repetiria
  const hello = ownerName && !` ${normalize(storeName)} `.startsWith(` ${normalize(ownerName)} `) ? `${ownerName}, ` : "";
  return (
    <section className="relative isolate overflow-hidden rounded-[28px] theme-ink bg-ink px-5 pb-7 pt-6 text-on-ink shadow-[0_18px_36px_-20px_rgb(0_0_0/.55)] sm:px-8 sm:py-8">
      <span aria-hidden className="pointer-events-none absolute -left-24 -top-28 -z-10 size-96 rounded-full bg-[radial-gradient(closest-side,rgb(235_59_37/.45),transparent)]" />
      <div aria-hidden className="pilot-confetti pointer-events-none absolute inset-x-0 top-0 h-full overflow-hidden">
        {Array.from({ length: 26 }, (_, i) => (
          <i
            key={i}
            style={
              {
                left: `${(i * 37) % 100}%`,
                background: CONFETTI[i % CONFETTI.length],
                "--d": `${(i % 9) * 90}ms`,
                "--x": `${((i * 53) % 120) - 60}px`,
                "--r": `${360 + ((i * 97) % 540)}deg`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="grid items-center gap-7 md:grid-cols-[minmax(0,1fr)_auto] md:gap-10">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#ff8a70]">
            <Sparkles className="size-4" strokeWidth={2.4} />
            Projeto piloto Vitraa
          </p>
          <h2 className="mt-2 text-balance text-[28px] font-bold leading-[1.05] tracking-[-0.035em] sm:text-[38px]">
            {hello}{storeName} é a empresa piloto <span className="text-[#ff8a70]">nº {number}</span> de {PILOT_SEATS}.
          </h2>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/65">
            Você está entre as primeiras empresas no app.{" "}
            {pending
              ? "Assim que a equipe conferir os dados, a loja aparece para toda a Região com o selo de loja piloto."
              : "A sua página já mostra o selo de loja piloto para toda a Região."}
          </p>
          <ul className="mt-5 grid gap-2 text-[14px] text-white/80">
            {[
              `Selo “Loja piloto nº ${number}” na sua página, para sempre`,
              "Seu número de vaga é só seu: ninguém mais será a nº " + number,
              "Sua opinião ajuda a construir o Vitraa",
            ].map((t) => (
              <li key={t} className="flex items-start gap-2.5">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-white/15">
                  <Check className="size-3" strokeWidth={3} />
                </span>
                {t}
              </li>
            ))}
          </ul>
          {children && <div className="mt-6">{children}</div>}
        </div>
        <div className="relative mx-auto w-full max-w-[340px] md:w-[320px]">
          <PilotTicket number={number} storeName={storeName} since={since} />
          {/* o Rino fica no vão ao lado do número, sem encostar no botão nem no selo (o wrapper posiciona; o Mascot já é relative) */}
          <div aria-hidden className="pointer-events-none absolute right-3 top-[76px] w-[72px] rotate-6">
            <Mascot sizes="72px" className="w-full drop-shadow-[0_10px_14px_rgb(0_0_0/.35)]" />
          </div>
        </div>
      </div>
    </section>
  );
}
