/**
 * Projeto piloto: as 10 primeiras empresas que entram no app ganham uma vaga
 * numerada (1 a 10), um cadastro especial e o selo de loja piloto na página.
 * Só constantes e contas puras: pode ser importado por componentes do navegador.
 * As consultas ao banco ficam em lib/pilot.ts.
 */
export const PILOT_SEATS = 10;

export type PilotSeats = {
  /** vagas já ocupadas (maior número entregue) */
  taken: number;
  left: number;
  /** a próxima vaga, ou null se o piloto já fechou */
  next: number | null;
};

export function seatsFrom(highest: number | null | undefined): PilotSeats {
  const taken = Math.min(PILOT_SEATS, Math.max(0, highest ?? 0));
  return { taken, left: PILOT_SEATS - taken, next: taken < PILOT_SEATS ? taken + 1 : null };
}

/** "04" — o número da vaga com dois dígitos, como num ingresso */
export const pilotLabel = (n: number) => String(n).padStart(2, "0");
