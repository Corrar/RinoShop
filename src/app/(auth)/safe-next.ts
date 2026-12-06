/** Só aceita caminhos internos ("/x"), nunca URLs externas ("//x", "/\\x") nem as próprias telas de auth */
export function safeNext(raw: unknown): string | null {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return null;
  if (v.startsWith("/entrar") || v === "/cadastro" || v.startsWith("/cadastro?")) return null;
  return v;
}

/** Destino pós-login conforme o papel */
export function destination(role: string, next: string | null) {
  if (role === "ADMIN") return next?.startsWith("/admin") ? next : "/admin";
  if (role === "MERCHANT") return next?.startsWith("/painel") ? next : "/painel";
  return next ?? "/";
}
