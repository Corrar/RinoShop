import type { AccountReport } from "./api";

/* O que a Meta diz da conta, em português, e o próximo passo. */

export type Diagnosis = {
  blocked: boolean;
  title: string;
  next: string;
  lines: { label: string; state: string; tone: "ok" | "warn" | "bad"; detail: string }[];
};

const LABEL: Record<string, string> = { PHONE_NUMBER: "Número", WABA: "Conta do WhatsApp", BUSINESS: "Portfólio da empresa", APP: "App da Meta" };
const STATE: Record<string, { state: string; tone: "ok" | "warn" | "bad" }> = {
  AVAILABLE: { state: "Liberado", tone: "ok" },
  LIMITED: { state: "Com limite", tone: "warn" },
  BLOCKED: { state: "Bloqueado", tone: "bad" },
};

/** `refused`: o último envio foi barrado pela Meta (131031 ou 368) */
export function explainReport(r: AccountReport, refused: boolean): Diagnosis {
  const lines: Diagnosis["lines"] = r.entities.map((e) => ({
    label: LABEL[e.entity] ?? (e.entity || "Conta"),
    ...(STATE[e.status] ?? { state: e.status || "Sem resposta", tone: "warn" as const }),
    detail: [...e.errors.map((x) => [x.why, x.fix, x.code ? `(código ${x.code})` : ""].filter(Boolean).join(" ")), ...e.notes].join(" "),
  }));
  if (r.review && r.review !== "APPROVED") lines.push({ label: "Análise da conta", state: r.review, tone: "warn", detail: "" });
  if (r.verification) {
    const ok = r.verification.toLowerCase() === "verified";
    lines.push({ label: "Verificação da empresa", state: ok ? "Verificada" : "Não verificada", tone: ok ? "ok" : "warn", detail: "" });
  }
  const is = (entity: string) => r.entities.some((e) => e.entity === entity && e.status === "BLOCKED");
  const done = (title: string, next: string, blocked = true): Diagnosis => ({ blocked, title, next, lines });

  if (is("BUSINESS"))
    return done(
      "A trava está no portfólio da empresa",
      "Trocar de número não resolve. Complete os dados do portfólio na Meta (nome, endereço, telefone e site) e peça a análise no Suporte para Empresas.",
    );
  if (is("APP")) return done("A trava está no app da Meta", "Abra o app em developers.facebook.com e veja o aviso no painel dele. É lá que se pede a análise.");
  if (is("WABA") || is("PHONE_NUMBER"))
    return done("A trava está só no número de teste", "O portfólio não está bloqueado. Dá para sair do número de teste e usar um chip só do Vitraa, com outra conta do WhatsApp.");
  if (!r.entities.length) return done("A Meta não informou o motivo", "Veja se há aviso no Suporte para Empresas da Meta e tente de novo daqui a pouco.", refused);
  return done(
    "A Meta diz que está liberado",
    refused
      ? "O último envio foi barrado, então confirme na prática: mande “Oi” de um celular cadastrado e espere 1 minuto."
      : "Mande “Oi” de um celular cadastrado para ver o robô responder.",
    false,
  );
}
