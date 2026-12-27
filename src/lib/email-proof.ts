/** O que é preciso ler da conta para saber se o e-mail é mesmo dela */
export const emailProofSelect = { email: true, emailConfirmedAt: true, oauthAccounts: { select: { provider: true, email: true } } } as const;
type Account = { email: string; emailConfirmedAt: Date | null; oauthAccounts: { provider: string; email: string }[] };

/** Como a pessoa provou que o e-mail da conta é dela. Google ou Apple ligados com OUTRO e-mail não provam */
export function emailProof(u: Account): "EMAIL_CODE" | "GOOGLE" | "APPLE" | null {
  if (u.emailConfirmedAt) return "EMAIL_CODE";
  const proved = new Set(u.oauthAccounts.filter((a) => a.email.trim().toLowerCase() === u.email.trim().toLowerCase()).map((a) => a.provider));
  return proved.has("GOOGLE") ? "GOOGLE" : proved.has("APPLE") ? "APPLE" : null;
}
