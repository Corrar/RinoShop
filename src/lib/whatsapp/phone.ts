import { onlyDigits } from "@/lib/utils";

/**
 * Telefone digitado no pedido → identificadores do WhatsApp (wa_id) que ele pode ter.
 * Celular brasileiro tem o 9 na frente, mas contas antigas do WhatsApp guardam o wa_id
 * sem ele: por isso vale também a forma sem o nono dígito.
 */
export function waIdsForPhone(phone: string | null | undefined): string[] {
  // identificador de quem tem nome de usuário ("BR.1349…") não é telefone, mesmo com 13 dígitos
  if (/[a-z]/i.test(phone ?? "")) return [];
  let d = onlyDigits(phone);
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (!d.startsWith("55") || (d.length !== 12 && d.length !== 13)) return [];
  if (d.length === 13 && d[4] === "9") return [d, d.slice(0, 4) + d.slice(5)];
  return [d];
}

/** dois wa_id da mesma pessoa (com ou sem o nono dígito) */
export function sameWaId(a: string, b: string): boolean {
  const ids = waIdsForPhone(b);
  return waIdsForPhone(a).some((x) => ids.includes(x));
}
