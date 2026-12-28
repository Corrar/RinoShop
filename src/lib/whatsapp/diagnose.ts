import type { AccountReport } from "./api";

/* O que a Meta diz da conta, em português, e o próximo passo. */

export type Diagnosis = {
  blocked: boolean;
  title: string;
  next: string;
  link?: { href: string; label: string };
  lines: { label: string; state: string; tone: "ok" | "warn" | "bad"; detail: string }[];
};

const LABEL: Record<string, string> = { PHONE_NUMBER: "Número", WABA: "Conta do WhatsApp", BUSINESS: "Portfólio da empresa", APP: "App da Meta" };
const STATE: Record<string, { state: string; tone: "ok" | "warn" | "bad" }> = {
  AVAILABLE: { state: "Liberado", tone: "ok" },
  LIMITED: { state: "Com limite", tone: "warn" },
  BLOCKED: { state: "Bloqueado", tone: "bad" },
};

type Issue = AccountReport["entities"][number]["errors"][number];

const incomplete = (x: Issue) => x.code === 131000 && /profile is incomplete/i.test(x.why ?? "");
/** ligação por voz (SIP): o robô só usa mensagens */
const VOICE = new Set([138024, 138025]);
/** sem forma de pagamento: barra só as conversas que a empresa começa */
const CARD = 141006;

function issueText(x: Issue) {
  const known = incomplete(x)
    ? "Faltam dados: nome jurídico, país e site."
    : x.code === CARD
      ? "Sem forma de pagamento válida na Meta."
      : x.code === 141010
        ? "Empresa ainda não verificada pela Meta."
        : null;
  return [...(known ? [known] : [x.why, x.fix]), x.code ? `(código ${x.code})` : ""].filter(Boolean).join(" ");
}

/** `refused`: o último envio foi barrado pela Meta (131031 ou 368) */
export function explainReport(r: AccountReport, refused: boolean): Diagnosis {
  const lines: Diagnosis["lines"] = r.entities.map((e) => ({
    label: LABEL[e.entity] ?? (e.entity || "Conta"),
    ...(STATE[e.status] ?? { state: e.status || "Sem resposta", tone: "warn" as const }),
    detail: [...e.errors.filter((x) => !VOICE.has(x.code ?? 0)).map(issueText), ...e.notes].join(" "),
  }));
  if (r.review && r.review !== "APPROVED") lines.push({ label: "Análise da conta", state: r.review, tone: "warn", detail: "" });
  if (r.verification) {
    const ok = r.verification.toLowerCase() === "verified";
    lines.push({ label: "Verificação da empresa", state: ok ? "Verificada" : "Não verificada", tone: ok ? "ok" : "warn", detail: "" });
  }
  const is = (entity: string) => r.entities.some((e) => e.entity === entity && e.status === "BLOCKED");
  const done = (title: string, next: string, blocked = true): Diagnosis => ({ blocked, title, next, lines });

  if (r.entities.some((e) => e.status === "BLOCKED" && e.errors.some(incomplete)))
    return {
      ...done(
        "Faltam dados no portfólio da empresa",
        "Na Meta, preencha os três: nome jurídico, país e site. Sem eles a Meta nem começa a análise da conta. Depois espere alguns minutos e verifique de novo.",
      ),
      link: { href: "https://business.facebook.com/latest/settings/business_info", label: "Abrir os dados da empresa na Meta" },
    };
  if (is("BUSINESS"))
    return done(
      "A trava está no portfólio da empresa",
      "Trocar de número não resolve. Complete os dados do portfólio na Meta (nome, endereço, telefone e site) e peça a análise no Suporte para Empresas.",
    );
  if (is("APP")) return done("A trava está no app da Meta", "Abra o app em developers.facebook.com e veja o aviso no painel dele. É lá que se pede a análise.");
  const stuck = r.entities.filter((e) => e.status === "BLOCKED");
  if (stuck.length && stuck.every((e) => e.entity === "WABA" && e.errors.length > 0 && e.errors.every((x) => x.code === CARD)))
    return done(
      "Pode testar: falta só o cartão",
      "Segundo a Meta, sem cartão ficam barradas as conversas que a loja começa. O robô só responde quem chama. Mande “Oi” de um celular cadastrado e espere 1 minuto.",
    );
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
