import type { StaffRole } from "@prisma/client";

/** Nome e explicação de cada papel da equipe (iguais no painel do dono e no convite) */
export const STAFF_ROLE_LABEL: Record<StaffRole, string> = { ATTENDANT: "Atendente", COURIER: "Entregador" };
export const STAFF_ROLE_TEXT: Record<StaffRole, string> = {
  ATTENDANT: "Cuida dos pedidos, responde orçamentos, pausa a loja e marca o que acabou.",
  COURIER: "Vê só as entregas passadas para essa pessoa.",
};
