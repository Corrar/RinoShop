import { openNow, unknownHours, zonedClock } from "./hours";
import type { StoreZone } from "./store-zone";

/* Regras da página da categoria: o que entra em destaque e o que dizer quando os filtros esvaziam a lista */

type Listed = { id: string; name: string; open: boolean; openLabel: string; paused?: boolean };

/** "Lojas em destaque": o anúncio pago aparece sempre; sem anúncio, só vale a pena com duas ou mais abertas */
export function categoryHighlights<S extends Listed>(top: readonly { store: S; promotionId: string }[], ranked: readonly S[]) {
  const paid = new Set(top.map((t) => t.store.id));
  const list = [
    ...top.map((t) => ({ store: t.store, promotionId: t.promotionId as string | null })),
    ...ranked.filter((s) => !paid.has(s.id) && openNow(s)).map((store) => ({ store, promotionId: null })),
  ].slice(0, 10);
  return top.length > 0 || list.length > 1 ? list : [];
}

const WEEK = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** A próxima loja a abrir, pelo rótulo do horário ("Abre hoje|amanhã|segunda às 08:00"). `tz`: fuso da cidade das lojas */
export function nextToOpen<S extends Listed>(stores: readonly S[], tz: StoreZone, now = new Date()): S | undefined {
  const today = zonedClock(now, tz).day;
  let best: { store: S; at: string } | undefined;
  for (const store of stores) {
    const [, day, time] = /^Abre (\S+) às (\d\d:\d\d)$/.exec(store.openLabel) ?? [];
    if (!day) continue;
    // o dia de hoje pelo nome ("Abre sábado" num sábado) é só na semana que vem
    const days = day === "hoje" ? 0 : day === "amanhã" ? 1 : (WEEK.indexOf(day) - today + 7) % 7 || 7;
    const at = `${days} ${time}`;
    if (!best || at < best.at) best = { store, at };
  }
  return best?.store;
}

/**
 * Lista vazia: diz qual filtro esvaziou, e não só "nenhuma loja" embaixo de "3 lojas".
 * `hidden` são as lojas que só o "Aberto agora" tirou (vazio quando foram os outros filtros).
 */
export function noMatchText({ category, total, hidden, tz, now }: { category: string; total: number; hidden: readonly Listed[]; tz: StoreZone; now?: Date }) {
  const name = category.toLowerCase();
  const n = hidden.length;
  if (n === 0)
    return {
      title: total === 1 ? `A loja de ${name} não tem esses filtros` : `Nenhuma das ${total} lojas tem esses filtros`,
      description: "Tente remover algum filtro para ver mais opções.",
    };
  const which = n < total ? "com esses filtros" : `de ${name}`;
  // sem horário informado a loja pode estar atendendo: nada de dizer que está fechada
  const unknown = hidden.filter((s) => unknownHours(s) && !s.paused).length;
  if (unknown === n)
    return {
      title: n === 1 ? `A loja ${which} não informou o horário` : `As ${n} lojas ${which} não informaram o horário`,
      description: n === 1 ? "Abra a loja e pergunte no WhatsApp se ela está atendendo." : "Abra uma delas e pergunte no WhatsApp se está atendendo.",
    };
  const next = nextToOpen(hidden, tz, now);
  const opens = next ? `${next.name} ${next.openLabel.replace(/^Abre/, "abre")}. ` : "";
  if (unknown > 0)
    return {
      title: `Nenhuma das ${n} lojas ${which} aparece como aberta agora`,
      description: `${opens}${unknown} ${unknown === 1 ? "não informou" : "não informaram"} o horário: pergunte no WhatsApp.`,
    };
  // fechadas pelo horário ou com os pedidos pausados: a frase vale para as duas
  return {
    title: n === 1 ? `A loja ${which} não está aberta agora` : `Nenhuma das ${n} lojas ${which} está aberta agora`,
    description: `${opens}Dá para ver ${n === 1 ? "a loja" : "as lojas"} e o catálogo mesmo assim.`,
  };
}
