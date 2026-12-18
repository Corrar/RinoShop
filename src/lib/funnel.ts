/**
 * Funil do primeiro pedido (admin): visitas às lojas → puseram na sacola → tentaram enviar →
 * pedidos enviados. As etapas são contadas em separado (não há id de visitante), então a
 * passagem de uma para a outra é uma estimativa e fica entre 0% e 100%.
 */

/**
 * Início do período. Nunca antes da primeira sacola medida (`measuredSince`): antes dela só as
 * visitas existiam, e a sacola zerada faria o funil apontar uma queda que não aconteceu. Sem
 * nenhuma sacola medida ainda, o período fica vazio.
 */
export function funnelWindow(days: number, now: Date, measuredSince: Date | null): { since: Date; clamped: boolean } {
  const since = new Date(now.getTime() - days * 86_400_000);
  const start = measuredSince ?? now;
  return since < start ? { since: start, clamped: true } : { since, clamped: false };
}

/** "25%"; abaixo de 1% (mas acima de zero) não vira "0%" */
export function passText(pass: number): string {
  if (pass > 0 && pass < 0.01) return "menos de 1%";
  return `${Math.round(pass * 100)}%`;
}

export type FunnelCounts = { views: number; carts: number; tries: number; orders: number };
export type FunnelKey = keyof FunnelCounts;
export type FunnelStep = { key: FunnelKey; label: string; hint: string; count: number; pass: number | null };

const STEPS: { key: FunnelKey; label: string; hint: string }[] = [
  { key: "views", label: "Visitas às lojas", hint: "visitas às páginas das lojas, sem repetir a mesma pessoa em seguida" },
  { key: "carts", label: "Puseram na sacola", hint: "adicionaram algum item" },
  { key: "tries", label: "Tentaram enviar", hint: "apertaram Enviar pedido" },
  { key: "orders", label: "Pedidos enviados", hint: "pedidos que chegaram na loja" },
];

export function funnelSteps(c: FunnelCounts): FunnelStep[] {
  return STEPS.map((s, i) => {
    const prev = i ? c[STEPS[i - 1].key] : 0;
    return { ...s, count: c[s.key], pass: i === 0 || prev <= 0 ? null : Math.min(1, c[s.key] / prev) };
  });
}

/** A passagem em que mais gente ficou pelo caminho (em número de pessoas) */
export function worstDrop(steps: FunnelStep[]): { from: FunnelKey; to: FunnelKey; lost: number; pass: number } | null {
  let worst: { from: FunnelKey; to: FunnelKey; lost: number; pass: number } | null = null;
  for (let i = 1; i < steps.length; i++) {
    const prev = steps[i - 1];
    const cur = steps[i];
    if (cur.pass == null) continue;
    const lost = Math.max(0, prev.count - cur.count);
    if (lost > 0 && (!worst || lost > worst.lost)) worst = { from: prev.key, to: cur.key, lost, pass: cur.pass };
  }
  return worst;
}

export const stepLabel = (key: FunnelKey) => STEPS.find((s) => s.key === key)!.label;

/* ----------------------------- o que travou ----------------------------- */

const BLOCK_LABEL = {
  "campo:items": "Problema nos itens da sacola",
  "campo:mode": "Faltou escolher entrega ou retirada",
  "campo:name": "Faltou o nome",
  "campo:phone": "Faltou o telefone",
  "campo:address": "Faltou o endereço",
  "campo:neighborhood": "Bairro faltando ou fora da área de entrega",
  "campo:payment": "Faltou a forma de pagamento",
  "campo:changeFor": "Troco faltando ou menor que o total",
  cupom: "Cupom que não vale para a pessoa",
  perguntas: "Perguntas do serviço sem resposta",
  horario: "Dia ou horário do atendimento",
  pausada: "Loja pausada",
  fechada: "Loja fechada",
  recusado: "Pedido recusado ao enviar",
} as const;

export type BlockReason = keyof typeof BLOCK_LABEL;
export const BLOCK_REASONS = Object.keys(BLOCK_LABEL) as BlockReason[];

export function blockLabel(reason: string | null | undefined): string {
  return (reason && (BLOCK_LABEL as Record<string, string>)[reason]) || "Outro motivo";
}
