import type { PrinterStatus } from "@/components/painel/printer/device";

/** Cor do palco: brand = por conectar ou terminar · ok = pronta · off = precisa de alguém */
export type Tone = "brand" | "ok" | "off";

/** O que a loja vê de longe na tela da impressora, sem ler a frase */
export function printerMood(p: Pick<PrinterStatus, "state" | "error" | "ok" | "alone" | "low" | "queued">): { tone: Tone; label: string | null } {
  if (p.state === "none") return { tone: "brand", label: null };
  if (p.state === "lost") return { tone: "off", label: "Desconectada" };
  if (p.state === "error") return { tone: "off", label: "Precisa de atenção" };
  if (p.state === "printing") return { tone: p.ok ? "ok" : "brand", label: "Imprimindo" };
  if (p.error) return { tone: "off", label: "Precisa de atenção" };
  if (p.queued) return { tone: "off", label: "Pedido na fila" };
  if (!p.ok) return { tone: "brand", label: "Falta o teste" };
  if (!p.alone) return { tone: "brand", label: "Abre uma janela" };
  return { tone: "ok", label: p.low ? "Papel acabando" : "Pronta" };
}
