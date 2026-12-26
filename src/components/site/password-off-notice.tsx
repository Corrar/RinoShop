"use client";

import { useEffect } from "react";
import { toast } from "@/components/ui/toast";
import { takePasswordOff } from "@/lib/password-off";

/** Depois de entrar com Google/Apple: avisa uma vez, em qualquer tela, que a senha antiga foi desligada (fica depois do Toaster) */
export function PasswordOffNotice() {
  useEffect(() => {
    const text = takePasswordOff(document);
    if (text) toast(text, "info", { href: "/esqueci-senha", label: "Criar senha" });
  }, []);
  return null;
}
