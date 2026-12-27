/* Relógio à parte: o navegador não atrasa os dele com a janela escondida (steady.ts) */
const clock = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; ms: number }>) => void) | null; postMessage(id: number): void };
clock.onmessage = ({ data: { id, ms } }) => void setTimeout(() => clock.postMessage(id), ms);
