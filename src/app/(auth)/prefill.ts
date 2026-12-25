import type { CustomerPrefs } from "@/components/site/cart/cart-storage";

/**
 * Cadastro depois de um pedido sem conta: nome e WhatsApp que a pessoa já digitou na sacola.
 * Telefone pela metade fica de fora: o campo é opcional e um número inválido travaria o cadastro.
 */
export function signupPrefill(c: Pick<CustomerPrefs, "name" | "phone">): { name: string; phone: string } {
  const digits = c.phone.replace(/\D/g, "").length;
  return { name: c.name.trim(), phone: digits >= 10 && digits <= 13 ? c.phone.trim() : "" };
}
