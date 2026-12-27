/** Antes de excluir a conta: o que a loja ainda tem com os motoboys. Só avisa, nunca prende */
export function leavingLines({ booked, open }: { booked: number; open: number }): string[] {
  const days = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;
  return [
    booked === 1 && "Você tem 1 dia marcado com motoboy. Ele será desmarcado, e o motoboy é avisado.",
    booked > 1 && `Você tem ${days(booked)} marcados com motoboys. Eles serão desmarcados, e os motoboys são avisados.`,
    open > 0 && `Falta confirmar o pagamento de ${days(open)} de motoboy. Você continua devendo o que combinou: guarde o contrato e o comprovante.`,
  ].filter((x): x is string => Boolean(x));
}
