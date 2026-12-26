import type { CustomerPrefs } from "@/components/site/cart/cart-storage";
import { phoneDigits } from "@/lib/utils";

/**
 * Cadastro depois de um pedido sem conta: nome e WhatsApp que a pessoa já digitou na sacola.
 * Telefone pela metade fica de fora: o campo é opcional e um número inválido travaria o cadastro.
 */
export function signupPrefill(c: Pick<CustomerPrefs, "name" | "phone">): { name: string; phone: string } {
  const digits = phoneDigits(c.phone).length;
  return { name: c.name.trim(), phone: digits >= 10 && digits <= 11 ? c.phone.trim() : "" };
}
