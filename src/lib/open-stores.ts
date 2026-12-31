import { openNow } from "./hours";

type Shop = { name: string; logoUrl: string | null; open: boolean; openLabel: string; paused?: boolean };

const FACES = 4;
const DAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "Abre hoje às 18:00" → ordem de quem abre antes (`today`: dia da semana na cidade); quem não diz quando abre fica de fora */
function opensIn(label: string, today: number): number | null {
  const m = label.match(/^Abre (\S+) às (\d{1,2}):(\d{2})$/);
  if (!m) return null;
  // o mesmo dia da semana de hoje só pode ser o da semana que vem
  const day = m[1] === "hoje" ? 0 : m[1] === "amanhã" ? 1 : ((DAYS.indexOf(m[1]) - today + 6) % 7) + 1;
  return day * 1440 + Number(m[2]) * 60 + Number(m[3]);
}

/** Faixa do Início: quantas lojas atendem agora e os logos delas; com tudo fechado, quando a primeira abre. Sem loja, nada. */
export function openStores<T extends Shop>(stores: readonly T[], city: string, today = new Date().getDay()) {
  if (stores.length === 0) return null;
  const now = stores.filter(openNow);
  const from = now.length ? now : stores;
  const faces = [...from.filter((s) => s.logoUrl), ...from.filter((s) => !s.logoUrl)].slice(0, FACES);
  const count = (n: number) => `${n} ${n === 1 ? "loja" : "lojas"}`;
  if (now.length) return { open: now.length, faces, title: `${count(now.length)} ${now.length === 1 ? "aberta" : "abertas"}`, sub: `agora em ${city}` };
  const [next] = stores
    .map((s) => ({ label: s.openLabel, at: s.paused ? null : opensIn(s.openLabel, today) }))
    .filter((s): s is { label: string; at: number } => s.at != null)
    .sort((a, b) => a.at - b.at);
  const sub = !next ? "Veja quem atende na cidade" : stores.length === 1 ? next.label : `A primeira a${next.label.slice(1)}`;
  return { open: 0, faces, title: `${count(stores.length)} em ${city}`, sub };
}
