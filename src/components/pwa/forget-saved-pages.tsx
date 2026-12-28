"use client";

import { useEffect, type ComponentProps } from "react";
import { forgetSavedPages } from "./service-worker";

/** Tela de entrar: "Sair de todos os aparelhos" termina aqui, e as páginas guardadas da conta não podem ficar */
export function ForgetSavedPages() {
  useEffect(forgetSavedPages, []);
  return null;
}

/** Formulário de "Sair": as páginas guardadas da conta somem no toque */
export function LogoutForm(props: Omit<ComponentProps<"form">, "onSubmit">) {
  return <form {...props} onSubmit={forgetSavedPages} />;
}
