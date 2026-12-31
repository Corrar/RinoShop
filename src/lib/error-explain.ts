/**
 * Tradução dos erros registrados (/admin/erros) para português de gente: qual a causa provável,
 * o que significa e o que fazer. Erros diferentes com a mesma causa ficam juntos na tela.
 */
export type ErrorCause = {
  key: string;
  emoji: string;
  title: string;
  text: string;
  tip: string;
};

const CAUSES: { test: RegExp; cause: ErrorCause }[] = [
  {
    test: /Timed out fetching a new connection|P2024/,
    cause: {
      key: "db-pool",
      emoji: "🚦",
      title: "Banco ocupado",
      text: "Muitas consultas ao mesmo tempo e nenhuma conexão livre a tempo. Costuma acontecer quando o banco está acordando.",
      tip: "A conexão agora tem fila maior e espera até 30 segundos. Se voltar a aparecer com frequência, vale subir o plano do banco.",
    },
  },
  {
    test: /Can't reach database server|P1001|ECONNREFUSED|Connection terminated unexpectedly/,
    cause: {
      key: "db-down",
      emoji: "😴",
      title: "Banco não respondeu",
      text: "O banco estava dormindo (o plano gratuito pausa sem uso) ou fora do ar e não respondeu a tempo.",
      tip: "O app agora espera até 15 segundos para o banco acordar. Um caso isolado de madrugada é normal.",
    },
  },
  {
    test: /Server has closed the connection|P1017/,
    cause: {
      key: "db-closed",
      emoji: "🔌",
      title: "Conexão com o banco caiu",
      text: "O banco fechou as conexões que estavam abertas e a página não carregou naquela hora.",
      tip: "O app agora tenta até 4 vezes antes de mostrar erro. Um caso isolado é normal.",
    },
  },
  {
    test: /ChunkLoadError|Loading chunk|dynamically imported module|Importing a module script failed/,
    cause: {
      key: "chunk",
      emoji: "📦",
      title: "Versão antiga no aparelho",
      text: "A pessoa estava com o app aberto durante uma atualização e uma parte da tela não carregou.",
      tip: "Some sozinho quando a pessoa recarrega a página. Nada a fazer.",
    },
  },
  {
    test: /Minified React error #(418|423|425)|Hydration|hydrat/i,
    cause: {
      key: "hydration",
      emoji: "🧩",
      title: "Tela montou diferente",
      text: "O texto gerado no servidor e no navegador não bateu (geralmente hora ou data que muda no meio).",
      tip: "A tela se corrige sozinha. Se repetir muito na mesma página, vale olhar os detalhes técnicos.",
    },
  },
  {
    test: /Failed to fetch|NetworkError|Load failed|network error|ERR_INTERNET_DISCONNECTED/i,
    cause: {
      key: "network",
      emoji: "📶",
      title: "Internet da pessoa caiu",
      text: "O celular ou computador perdeu a conexão no meio de uma ação.",
      tip: "É da rede de quem usava o app. Nada a fazer.",
    },
  },
  {
    test: /P2025|Record to update not found|No record was found/,
    cause: {
      key: "not-found",
      emoji: "🔎",
      title: "Registro não encontrado",
      text: "Alguém tentou mexer em algo que já tinha sido apagado ou alterado (duas abas abertas, por exemplo).",
      tip: "Normal em casos isolados. Se repetir, veja a rota nos detalhes.",
    },
  },
  {
    test: /P2002|Unique constraint failed/,
    cause: {
      key: "duplicate",
      emoji: "👯",
      title: "Registro duplicado",
      text: "Uma ação tentou salvar algo que já existe (clique duplo, por exemplo).",
      tip: "Normal em casos isolados. Se repetir, veja a rota nos detalhes.",
    },
  },
];

const UNKNOWN: ErrorCause = {
  key: "other",
  emoji: "🐞",
  title: "Erro inesperado",
  text: "Algo falhou de um jeito que o app não reconhece.",
  tip: "Abra os detalhes técnicos para ver onde aconteceu.",
};

export function explainError(message: string): ErrorCause {
  return CAUSES.find((c) => c.test.test(message))?.cause ?? UNKNOWN;
}

/** "transaction.aggregate" de "Invalid `prisma.transaction.aggregate()` invocation" */
export function errorCall(message: string): string | null {
  const m = message.match(/`prisma\.(\w+\.\w+)\(\)`/);
  return m ? m[1] : null;
}

/** primeira linha útil da mensagem, sem o "Invalid `...` invocation:" do Prisma */
export function errorHeadline(message: string): string {
  const lines = message
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^Invalid `.*` invocation:?$/.test(l) && !/^PrismaClient\w*Error:?$/.test(l));
  const first = lines[0] ?? message.trim();
  return first.length > 160 ? `${first.slice(0, 157)}…` : first;
}
