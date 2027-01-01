/** Uma linha do Início, uma ação: o que o toque faz agora. Puro, para o servidor e a tela */
import { toMinutes } from "@/lib/booking";
import { needsWeighing, type ItemMeasure } from "@/lib/measure";
import { parseSlot, PERIOD_HOURS } from "@/lib/preferred-slot";

export type RowTo = "ACCEPTED" | "READY" | "COMPLETED";
/** a palavra de quem conclui: quem atende, quem faz o trabalho, quem entrega a encomenda */
export type DoneWord = "Atendi" | "Concluir" | "Entreguei";
export type RowTap = { to: RowTo; label: string };

/** O que a linha e a folha dela sabem fazer */
export type RowAct = {
  id: string;
  kind: "order" | "visit";
  /** a situação que a tela mostrava: se mudou, o servidor recusa */
  from: string;
  seen: { slot: string | null; pro: string | null } | null;
  /** o toque único; null = a linha só abre a folha */
  tap: RowTap | null;
  /** na folha, o passo que ainda não é a hora de oferecer na linha */
  extra: RowTap | null;
  /** conversa no WhatsApp; null = sem telefone, ou loja fora do ar */
  chat: string | null;
  /** remarcar: a agenda (consulta) ou a conversa pronta */
  move: { href: string; out: boolean } | null;
  /** não veio: na consulta e em quem tem ficha volta atrás; no pedido comum, cancela e avisa o cliente */
  missed: "visit" | "file" | "order" | null;
  /** cancelou e o cliente não recebe aviso sozinho: a mensagem pronta */
  gone?: string | null;
};

type Source = { status: string; mode: string | null; /** pede conferência na tela completa */ check: boolean; /** um entregador está com o pedido */ courier: boolean };

/** Pix avisado e não conferido, ou item por pesar: resolver sem olhar custaria dinheiro */
export const needsCheck = (o: { pixClaimedAt: Date | null; paidAt: Date | null; items: readonly { measure?: ItemMeasure | null }[] }): boolean => Boolean(o.pixClaimedAt && !o.paidAt) || needsWeighing(o.items);

/** `began`: a hora (ou o período, ou o dia da encomenda) já chegou */
export function rowTap(o: Source, word: DoneWord, began: boolean): RowTap | null {
  if (o.check) return null;
  if (o.status === "NEW") return { to: "ACCEPTED", label: "Aceitar" };
  const made = word === "Entreguei";
  if (made && o.status === "ACCEPTED") return began ? { to: "READY", label: o.mode === "DELIVERY" ? "Saiu" : "Pronta" } : null;
  // com entregador, concluir pula o código do cliente: a tela completa pergunta antes
  if (!["ACCEPTED", "READY"].includes(o.status) || o.courier || !(began || made)) return null;
  return { to: "COMPLETED", label: word };
}

const FLOW = ["NEW", "ACCEPTED", "READY", "COMPLETED"];
/** De qual situação sai cada passo até `to`; null = não é um caminho de um toque */
export function stepsTo(from: string, to: RowTo): string[] | null {
  const [a, b] = [FLOW.indexOf(from), FLOW.indexOf(to)];
  return a < 0 || b <= a || (from === "NEW" && to !== "ACCEPTED") ? null : FLOW.slice(a, b);
}

/** `at`: minutos do dia no relógio da loja. Sem dia combinado, a loja conclui quando quiser */
export function slotBegan(raw: string | null, today: string, at: number): boolean {
  const s = parseSlot(raw);
  if (!s) return true;
  if (s.day !== today) return s.day < today;
  return (s.time === undefined ? PERIOD_HOURS[s.period][0] * 60 : toMinutes(s.time)) <= at;
}
