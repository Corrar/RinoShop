/** Contas dos indicadores do painel (Desempenho e relatório de pedidos), sem tela nem banco. */

/** Variação contra o período anterior ("+12%", "novo"). null = não mudou, ou mudou tão pouco que apareceria 0% */
export function delta(current: number, prev: number) {
  if (!prev) return current > 0 ? { up: true, text: "novo" } : null;
  const pct = Math.round(((current - prev) / prev) * 100);
  return pct === 0 ? null : { up: pct > 0, text: `${pct > 0 ? "+" : ""}${pct}%` };
}

/** Contatos por visita, até 100%: na mesma visita a pessoa pode ligar e chamar no WhatsApp */
export const contactRate = (contacts: number, views: number) => (views ? Math.min(1, contacts / views) : 0);
