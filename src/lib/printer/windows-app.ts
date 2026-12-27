/**
 * O Vitraa Impressora: programa que a loja baixa daqui e que, no Windows, recebe os pedidos do painel e manda para a
 * impressora, sem driver do fabricante, impressora padrão nem atalho. O código dele está em tools/windows.
 */
export const WINDOWS_APP = {
  /** sobe junto com `Version` do programa quando o painel passa a precisar de algo novo: a loja vê "Atualizar" */
  version: 1,
  ports: [28371, 28372, 28373],
  file: "/programas/Vitraa-Impressora.cmd",
  /** o que cabe num envio (MaxBody no programa): umas 200 etiquetas grandes */
  maxBytes: 24 * 1024 * 1024,
} as const;

/** Endereços que a página pode chamar, para a política de conteúdo */
export const WINDOWS_APP_ORIGINS = WINDOWS_APP.ports.map((p) => `http://127.0.0.1:${p}`);

export type WindowsPrinter = {
  id: string;
  name: string;
  /** receipt: cupom ou etiqueta pelo nome · office: folha A4 · unknown: não dá para saber */
  kind: "receipt" | "office" | "unknown";
  usb: boolean;
  on: boolean;
};
export type WindowsAppState = {
  version: number;
  /** muda cada vez que o programa abre */
  run: string;
  /** abre os pedidos quando o computador liga */
  startup: boolean;
  /** a loja já disse se quer isso ou não */
  chosen: boolean;
  /** pedidos parados na fila do Windows, esperando a impressora */
  waiting: number;
  printers: WindowsPrinter[];
};

const KINDS = { cupom: "receipt", escritorio: "office" } as const;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** null = quem respondeu nessa porta não é o nosso programa */
export function readState(raw: unknown): WindowsAppState | null {
  const r = raw as { app?: unknown; versao?: unknown; inicio?: unknown; abrir?: unknown; escolheu?: unknown; esperando?: unknown; impressoras?: unknown } | null;
  if (r?.app !== "vitraa-impressora" || typeof r.versao !== "number") return null;
  const list = Array.isArray(r.impressoras) ? (r.impressoras as Record<string, unknown>[]) : [];
  return {
    version: r.versao,
    run: str(r.inicio, 60),
    startup: r.abrir === true,
    chosen: r.escolheu === true,
    waiting: typeof r.esperando === "number" ? r.esperando : 0,
    printers: list
      .filter((p) => p && typeof p.id === "string" && p.id)
      .map((p) => ({ id: str(p.id, 300), name: str(p.nome, 80) || "Impressora", kind: KINDS[p.tipo as keyof typeof KINDS] ?? "unknown", usb: p.usb === true, on: p.ligada === true })),
  };
}

/**
 * Em qual navegador o programa abre os pedidos quando o computador liga: naquele em que a loja entrou na conta. Vazio =
 * o padrão do Windows. Opera, Brave e outros também dizem "Chrome": abrir o Chrome no lugar deles pediria a senha.
 */
export function browserName(agent: string, brands: readonly { brand: string }[] | undefined): "chrome" | "edge" | "" {
  const has = (b: string) => brands?.some((x) => x.brand === b);
  if (has("Microsoft Edge") || /\bEdg\//.test(agent)) return "edge";
  if (brands ? has("Google Chrome") : /\bChrome\//.test(agent) && !/OPR|Vivaldi|YaBrowser|Whale|UCBrowser/.test(agent)) return "chrome";
  return "";
}

/** A que dá para escolher sem perguntar: a única de cupom ligada, ou a única ligada que não é de escritório */
export function onlyPrinter(list: readonly WindowsPrinter[]): WindowsPrinter | null {
  const on = list.filter((p) => p.on && p.kind !== "office");
  const receipt = on.filter((p) => p.kind === "receipt");
  const one = receipt.length ? receipt : on;
  return one.length === 1 ? one[0] : null;
}

/** Ligadas primeiro, e as de escritório no fim */
export const sortPrinters = (list: readonly WindowsPrinter[]) => {
  const rank = { receipt: 0, unknown: 1, office: 2 };
  return [...list].sort((a, b) => Number(b.on) - Number(a.on) || rank[a.kind] - rank[b.kind] || a.name.localeCompare(b.name, "pt-BR"));
};

/** O que o programa responde quando não imprime (as palavras estão em tools/windows/VitraaImpressora.cs) */
export const APP_ERRORS: Record<string, string> = {
  desligada: "A impressora não apareceu no computador. Veja se ela está ligada e com o cabo bem encaixado dos dois lados.",
  parada: "A impressora parou de receber. Veja se tem papel e se a tampa está fechada.",
  ocupada: "Outro programa está usando a impressora. Feche o outro programa e tente de novo.",
  acesso: "O Windows precisa de uma autorização sua para usar esta impressora. Faça o teste dela, na tela Impressora.",
  fila: "O Windows não aceitou o pedido na fila desta impressora. Desligue e ligue a impressora e tente de novo.",
  // a fila nova não saiu. Com o driver da marca instalado, o programa acha a fila dele sozinho
  preparo: "O Windows não conseguiu preparar esta impressora. Instale o driver do site da marca dela e faça o teste de novo: o Vitraa acha sozinho.",
  papel: "A impressora avisou que está sem papel.",
  aviso: "A impressora avisou que não está pronta. Veja o papel e a tampa.",
  recusado: "A autorização foi recusada. Tente de novo e, quando o Windows perguntar, clique em Sim.",
  interno: "O Vitraa Impressora não conseguiu imprimir. Desligue e ligue a impressora e tente de novo.",
  grande: "São etiquetas demais num pedido só. Em O que imprimir, diminua as cópias ou desligue a etiqueta por item.",
  comando: "O Vitraa Impressora não reconheceu o pedido. Atualize o programa na tela Impressora.",
  envio: "O Vitraa Impressora não reconheceu o pedido. Atualize o programa na tela Impressora.",
  pedido: "O Vitraa Impressora não reconheceu o pedido. Atualize o programa na tela Impressora.",
  caminho: "Esta versão do Vitraa Impressora é antiga. Atualize o programa na tela Impressora.",
  origem: "O Vitraa Impressora só atende o endereço vitraa.com.br. Abra o painel por ele.",
  // estes dois são do painel: o programa nem respondeu
  fechado: "O Vitraa Impressora não está aberto neste computador. Abra pelo menu Iniciar do Windows, ou instale de novo na tela Impressora.",
  permissao: "O navegador não deixa o Vitraa falar com este computador. Na tela Impressora tem o passo para liberar.",
};
/** Avisos da própria impressora: nada foi enviado, e a loja pode mandar imprimir assim mesmo */
export const isPrinterWarning = (code: string) => code === "papel" || code === "aviso";
