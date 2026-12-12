import { authSecretProblem } from "@/lib/session";

/** Roda uma vez quando o servidor sobe: sem AUTH_SECRET válido o deploy falha na hora, em vez de logins quebrarem depois. */
export function register() {
  const problem = authSecretProblem();
  if (problem) throw new Error(`[config] ${problem}`);
}
