/** Limites do cadastro por foto ou PDF, iguais na tela e no servidor. */

/** chamadas ao modelo por pedido: cada foto é uma, e o PDF gasta uma a cada PDF_PAGES_PER_READ páginas */
export const MAX_PHOTOS = 5;
export const MAX_PDF_PAGES = 8;
/** o que cabe ler, com folga, no tempo de uma chamada */
export const PDF_PAGES_PER_READ = 2;
/** texto de página ou colado: o que cabe ler numa chamada, em letras e em linhas com preço (cada uma vira um item na resposta) */
export const TEXT_PER_READ = 6_500;
export const PRICES_PER_READ = 60;
/** corpo do pedido de leitura; a Vercel recusa acima de 4,5 MB */
export const MAX_BODY = 4_000_000;
/** na conferência vai junto o rascunho */
export const MAX_CHECK_BODY = 4_300_000;
/** rascunho que vai para a conferência, em letras: 300 itens com descrição e 40 grupos cheios dão umas 100 mil */
export const MAX_DRAFT_TEXT = 150_000;
/** pedidos por hora de cada pessoa nas duas rotas, com erro ou sem: abrir o arquivo já dá trabalho ao servidor */
export const MAX_TRIES_PER_HOUR = 60;
/** cada foto, já em texto */
export const MAX_IMAGE_TEXT = 2_000_000;
/** o PDF não dá para reduzir no navegador: pode ocupar o pedido inteiro (~2,9 MB de arquivo) */
export const MAX_PDF_TEXT = 3_950_000;
