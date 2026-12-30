/**
 * Validação do cadastro de empresa no navegador: todos os campos do passo de uma vez,
 * uma mensagem por campo. As mesmas regras valem no servidor (actions.ts, com zod).
 */
import { documentError } from "@/lib/document";
import { newPasswordSchema } from "@/lib/password-strength";
import { isNoiseSearch } from "@/lib/search-noise";
import { normalize } from "@/lib/utils";

export const MAX_CATEGORIES = 2;
export const OTHER_MAX = 40;

/** "Outro": o ramo escrito pelo lojista (vira palavra de busca da loja); sem texto sem sentido */
export function otherError(text: string): string | undefined {
  const t = text.trim();
  if (t.length < 2) return "Conte em poucas palavras o que sua loja faz.";
  if (isNoiseSearch(normalize(t))) return "Escreva o nome do ramo, por exemplo: Floricultura, Bicicletaria.";
  return undefined;
}

export type AccountValues = { ownerName: string; email: string; password: string; ownerPhone: string };
export type BusinessValues = {
  storeName: string;
  categoryIds: string[];
  otherOn: boolean;
  categoryOther: string;
  whatsapp: string;
  document: string;
  /** código do IBGE da cidade escolhida */
  cityId: number | null;
  address: string;
  neighborhood: string;
};
export type FieldErrors = Partial<Record<string, string>>;

/** ordem dos campos na tela: o foco vai para o primeiro com erro */
export const ACCOUNT_FIELDS = ["ownerName", "email", "password", "ownerPhone"] as const;
export const BUSINESS_FIELDS = ["storeName", "categories", "categoryOther", "whatsapp", "document", "city", "neighborhood", "address"] as const;

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[^\s@.]{2,}$/;
const digits = (v: string) => v.replace(/\D/g, "");

export function checkAccount(v: AccountValues): FieldErrors {
  const e: FieldErrors = {};
  if (v.ownerName.trim().length < 3) e.ownerName = "Informe seu nome completo.";
  if (!v.email.trim()) e.email = "Informe seu e-mail.";
  else if (!EMAIL.test(v.email.trim())) e.email = "Este e-mail não parece certo. Confira, ex.: voce@email.com";
  // a regra é a do servidor: tamanho e não ser fácil de adivinhar
  const password = newPasswordSchema.safeParse(v.password);
  if (!password.success) e.password = password.error.issues[0].message;
  if (digits(v.ownerPhone).length < 10) e.ownerPhone = "Informe seu celular com DDD.";
  return e;
}

export function checkBusiness(v: BusinessValues): FieldErrors {
  const e: FieldErrors = {};
  if (v.storeName.trim().length < 2) e.storeName = "Informe o nome da sua loja.";
  const picked = v.categoryIds.length + (v.otherOn ? 1 : 0);
  if (picked === 0) e.categories = "Escolha pelo menos uma categoria.";
  else if (picked > MAX_CATEGORIES) e.categories = `Escolha no máximo ${MAX_CATEGORIES} categorias.`;
  if (v.otherOn) e.categoryOther = otherError(v.categoryOther) ?? e.categoryOther;
  if (digits(v.whatsapp).length < 10) e.whatsapp = "Informe o WhatsApp da loja com DDD.";
  const doc = digits(v.document);
  const docErr = documentError(doc);
  if (docErr) e.document = docErr;
  if (!v.cityId) e.city = "Escolha a cidade da lista.";
  if (v.address.trim().length < 3) e.address = "Informe a rua e o número.";
  if (v.neighborhood.trim().length < 2) e.neighborhood = "Selecione o bairro.";
  return e;
}

/** primeiro campo com erro, na ordem da tela */
export function firstError(errors: FieldErrors, order: readonly string[]): string | null {
  return order.find((k) => errors[k]) ?? null;
}

/** liga/desliga uma categoria respeitando o máximo (contando o "Outro") */
export function toggleCategory(ids: string[], id: string, otherOn: boolean): string[] {
  if (ids.includes(id)) return ids.filter((x) => x !== id);
  if (ids.length + (otherOn ? 1 : 0) >= MAX_CATEGORIES) return ids;
  return [...ids, id];
}

/** `auto`: a que a pesquisa marcou sozinha; `off`: a que a pessoa desmarcou */
export type Picks = { ids: string[]; auto: string | null; off: string | null };
/**
 * A pesquisa achou uma categoria só: ela já vem marcada, e a próxima pesquisa troca. O que a pessoa tocou nunca muda,
 * e a segunda categoria é sempre ela que escolhe. `before`: o que estava escrito antes.
 */
export function searchPick(s: Picks, on: { q: string; before: string; found: string | null; loading: boolean; otherOn: boolean }): Picks {
  const q = on.q.trim();
  if (!q) return { ids: s.ids, auto: null, off: null };
  // apagar letras não diz nada; o agente ainda está conferindo o ramo
  if (on.loading || (on.q !== on.before && on.before.startsWith(on.q))) return s;
  const found = q.length >= 3 && on.found !== s.off ? on.found : null;
  if (found === s.auto) return s;
  const ids = s.ids.filter((id) => id !== s.auto);
  if (!found || ids.length || on.otherOn) return { ...s, ids, auto: null };
  return { ...s, ids: [found], auto: found };
}
