/* O pedido andou com a página dele aberta: o que dizer, e o toque curto que chama a atenção */

import { wasNoShow } from "@/lib/order-details";

type Now = {
  status: string;
  cancelledBy: string | null;
  cancelReason?: string | null;
  mode: string | null;
  service?: boolean;
  /** encomenda */
  lead?: boolean;
  /** atendimento com hora marcada */
  booked?: boolean;
};

const STEPS = ["NEW", "ACCEPTED", "READY", "COMPLETED"];

/** null = nada a dizer: não andou, voltou (horário remarcado) ou foi o próprio cliente que cancelou */
export function orderNews(before: string, now: Now): { text: string; good: boolean } | null {
  if (now.status === before) return null;
  if (wasNoShow(now)) return { text: "A loja anotou que você não compareceu.", good: false };
  if (now.status === "CANCELLED") return now.cancelledBy === "CUSTOMER" ? null : { text: "A loja cancelou o pedido.", good: false };
  if (STEPS.indexOf(now.status) <= STEPS.indexOf(before)) return null;
  const delivery = now.mode === "DELIVERY";
  const what = now.lead ? "Sua encomenda" : "Seu pedido";
  const text =
    now.status === "ACCEPTED"
      ? now.booked
        ? "A loja confirmou seu horário."
        : now.lead
          ? "A loja confirmou sua encomenda."
          : `A loja ${now.service ? "confirmou" : "aceitou"} seu pedido.`
      : now.status === "READY"
        ? now.service
          ? delivery
            ? "O profissional está a caminho."
            : "Tudo pronto para atender você."
          : delivery
            ? `${what} saiu para entrega.`
            : `${what} está ${now.lead ? "pronta" : "pronto"} para retirar.`
        : now.service
          ? "Atendimento concluído."
          : delivery
            ? "Pedido entregue."
            : "Pedido retirado.";
  return { text, good: true };
}

/** O nome da aba acompanha o pedido: dá para ver o passo de outra aba */
export const nameTab = (text: string) => void (document.title = text);

/** Vibração curta e duas notas baixas, só se a pessoa já tocou na página (antes disso o navegador barra os dois) */
export function nudge() {
  if (navigator.userActivation?.hasBeenActive === false) return;
  navigator.vibrate?.([60, 40, 60]);
  void softTone().catch(() => {});
}

async function softTone() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  const a = new AC();
  // o iPhone pode segurar o som até o próximo toque: atrasado, ele não diz mais nada
  await Promise.race([a.resume(), new Promise((r) => window.setTimeout(r, 500))]);
  if (a.state !== "running") return void a.close();
  const t0 = a.currentTime + 0.02;
  for (const [freq, at] of [[880, 0], [1318.5, 0.14]] as const) {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t0 + at);
    gain.gain.exponentialRampToValueAtTime(0.1, t0 + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.35);
    osc.connect(gain).connect(a.destination);
    osc.start(t0 + at);
    osc.stop(t0 + at + 0.4);
  }
  window.setTimeout(() => void a.close(), 900);
}
