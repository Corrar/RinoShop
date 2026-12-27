import { money } from "@/lib/format";

/* Troco como a loja e o entregador leem. Ao pesar, o total pode passar do valor que o cliente ia entregar:
   ele continua querendo troco, só que para outra nota. Dizer "sem troco" faria a loja sair sem nenhum. */

type Cash = { payment?: string | null; changeFor: number | null; total: number };

/** pediu troco para um valor que já não cobre o total */
export const changeShort = (o: Pick<Cash, "changeFor" | "total">) => o.changeFor !== null && o.changeFor > 0 && o.changeFor < o.total;

/** Rótulo e valor da linha do troco na comanda */
export function changePair(o: Pick<Cash, "changeFor" | "total">): [string, string] {
  if (!o.changeFor) return ["Troco", "sem troco"];
  return changeShort(o) ? ["Troco", `a combinar (pediu para ${money(o.changeFor)})`] : ["Troco para", money(o.changeFor)];
}

/** "sem troco", "troco para R$ 50,00" ou "troco a combinar (pediu para R$ 50,00)"; null = não é dinheiro */
export function changeText(o: Cash): string | null {
  if (o.payment !== "CASH") return null;
  const [label, value] = changePair(o);
  return o.changeFor ? `${label.toLowerCase()} ${value}` : value;
}
