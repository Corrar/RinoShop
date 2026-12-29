import { plain } from "@/lib/item-check/suggest";

/** O texto lido perde os acentos; cada palavra volta como a pessoa escreveu */
export function speller(raw: string) {
  const words = new Map<string, string>();
  const shouting = raw === raw.toLocaleUpperCase("pt-BR");
  for (const w of raw.normalize("NFC").match(/[\p{L}\p{N}²]+/gu) ?? []) {
    const word = !shouting && w.length > 1 && w === w.toLocaleUpperCase("pt-BR") ? w : w.toLocaleLowerCase("pt-BR");
    const key = plain(w);
    // quem escreve com e sem acento quis o acento
    if (key.length > 1 && (!words.has(key) || words.get(key) === key)) words.set(key, word);
  }
  // palavra comum de vitrine: a loja quase sempre digita sem acento
  const common = new Map("pão pães mão mãos pé pés médio média caminhão caminhões água ração feijão açaí acém narguilé essência prestígio maracujá limão mamão melão filé linguiça árvore aniversário decoração elástica francês moída tilápia pressão injeção instalação manutenção maçã café chá calça calçado tênis sandália crochê tricô óleo farmácia cílios depilação hidratação higienização vidraçaria portão elétrica hidráulica".split(" ").map((w) => [plain(w), w]));
  const extra: Record<string, string> = { instalacao: "instalação", diaria: "diária", video: "vídeo", servico: "serviço", movel: "móvel", mecanico: "mecânico", mes: "mês", sessoes: "sessões", sessao: "sessão", aplicacao: "aplicação", medicao: "medição" };
  return (name: string) => {
    const s = name.replace(/[a-z0-9]+/g, (w) => common.get(w) ?? words.get(w) ?? extra[w] ?? w).replace(/_/g, " ").replace(/ +/g, " ").trim().replace(/ (?:pp|p|m|g|gg|xg)$/, (x) => x.toUpperCase());
    return s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1);
  };
}
