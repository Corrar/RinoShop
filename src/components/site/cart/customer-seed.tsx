"use client";

import { useEffect } from "react";
import { customerStore } from "./cart-storage";

/** (18) 99999-0000, sem o 55 do país */
function formatPhone(digits: string | null) {
  const d = (digits ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

/**
 * Cliente logado: preenche nome e WhatsApp do checkout com os dados da conta.
 * Só completa campos vazios: o que a pessoa já digitou na sacola fica.
 */
export function CustomerSeed({ name, phone }: { name: string; phone: string | null }) {
  useEffect(() => {
    const p = formatPhone(phone);
    customerStore.set((c) => {
      const next = { ...c, name: c.name.trim() ? c.name : name.slice(0, 80), phone: c.phone.trim() ? c.phone : p.slice(0, 20) };
      return next.name === c.name && next.phone === c.phone ? c : next;
    });
  }, [name, phone]);
  return null;
}
