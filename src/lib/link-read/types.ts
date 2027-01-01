/** O que o servidor acha na página do link, igual no navegador e no servidor. */

export type LinkPhoto = {
  n: number;
  url: string;
  /** texto perto da foto */
  label: string;
};

export type LinkPage = {
  /** nome do site, só o host */
  host: string;
  /** arquivos prontos para readMenu (data URL): o texto da página, PDF ou imagem de cardápio. Vazio = a página só tem fotos */
  files: string[];
  /** fotos da página, numeradas; PhotoRow.photo cita o n */
  photos: LinkPhoto[];
  /** a página tinha mais do que cabe ler de uma vez */
  cut?: boolean;
};

export type LinkFail = {
  error: string;
  /** EMPTY: a página só monta a lista no aparelho de quem abre; BLOCKED: o site não deixou; BAD: endereço não serve; DOWN: não abriu */
  code: "EMPTY" | "BLOCKED" | "BAD" | "DOWN" | "LIMIT";
};
