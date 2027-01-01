/** O mês de agora não vai no endereço */
export const monthHref = (month: string, today: string) => (month === today.slice(0, 7) ? "/painel/caixa" : `/painel/caixa?mes=${month}`);
