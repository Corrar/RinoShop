import { phoneDigits } from "@/lib/utils";

/** O que o aparelho devolve em "Escolher dos contatos": só o que pedimos, nome e telefone */
export type PickedContact = { name?: string[]; tel?: string[] };
export type ContactPicker = { select: (what: ["name", "tel"], options: { multiple: false }) => Promise<PickedContact[]> };

/** O seletor existe só em alguns celulares (Chrome no Android). Null = o botão nem aparece */
export function contactPicker(): ContactPicker | null {
  const c = (navigator as Navigator & { contacts?: ContactPicker }).contacts;
  return typeof c?.select === "function" ? c : null;
}

/** Sem o +55 e sem o 0 da operadora ("0 15 18 99111-2222") */
const clean = (raw: string) => phoneDigits(raw.replace(/\D/g, "").replace(/^0\d{2}(?=\d{10,11}$)/, ""));

/** O nome e um telefone; com mais de um número, o celular. Sem DDD, vai o da loja (`ddd`). `note`: o que ela precisa conferir */
export function pickContact(c: PickedContact | undefined, ddd?: string): { name: string; phone: string; note?: string } | null {
  if (!c) return null;
  const name = (c.name?.[0] ?? "").trim().slice(0, 80);
  const all = (c.tel ?? []).map(clean);
  const phone = all.find((d) => d.length === 11) ?? all.find((d) => d.length === 10);
  if (phone || !all.length) return { name, phone: phone ?? "" };
  const local = all.find((d) => /^9\d{8}$/.test(d)) ?? all.find((d) => /^[2-9]\d{7}$/.test(d));
  if (!local) return { name, phone: "", note: "Não deu para usar o número deste contato. Escreva com DDD." };
  return ddd ? { name, phone: ddd + local, note: `O contato está sem DDD. Confira se é ${ddd}.` } : { name, phone: "", note: "Este contato está sem DDD. Escreva o número com DDD." };
}
