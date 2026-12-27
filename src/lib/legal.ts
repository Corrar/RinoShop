/**
 * Versão atual dos termos de uso e da política de privacidade. Ao mudar o texto de
 * /termos ou /privacidade, troque as duas constantes: os aceites novos passam a gravar
 * a versão nova e as páginas mostram a data certa. Segunda mudança no mesmo dia: letra no fim ("b").
 */
export const TERMS_VERSION = "2026-12-27b";
export const TERMS_UPDATED = "27 de dezembro de 2026";

/**
 * Versão dos termos da rede de motoboys, gravada no aceite do motoboy e da loja. Anda separada da de cima:
 * só muda quando mudar o texto da rede.
 */
export const COURIER_TERMS_VERSION = "2026-12-27";

/** Consentimento do motoboy, lido antes de mandar qualquer documento. Mudou aqui, suba COURIER_TERMS_VERSION */
export const AI_CHECK_TEXT = "Um sistema de inteligência artificial (Claude, da Anthropic) lê seus documentos para conferir os dados. Se discordar do resultado, peça revisão por uma pessoa.";
/** No lugar do texto acima, quando ele já pediu uma pessoa: o agente não lê este envio (lib/courier/auto-check/state.ts) */
export const PERSON_CHECK_TEXT = "Uma pessoa do Vitraa vai conferir o que você mandar agora. O sistema de inteligência artificial não lê este envio.";

/**
 * Quanto tempo os documentos ficam: no cadastro do motoboy, em /privacidade (com o histórico do banco) e em /ajuda. O app apaga em até 5 dias
 * (lib/courier/purge.ts). O banco guarda o histórico por mais DB_HISTORY_DAYS (Neon › Settings › History retention,
 * conferido em 27/12/2026): mudou lá, mude aqui.
 */
export const DB_HISTORY_DAYS = 1;
export const DB_HISTORY_TEXT = "O histórico do banco de dados guarda uma cópia cifrada por mais 1 dia, e depois ela some.";
export const DOCS_DELETE_TEXT = "Apagamos na decisão e, no máximo, em 5 dias.";

/**
 * O que fica depois que a conta é excluída (lib/erased-marks.ts), lido antes de confirmar: Perfil › Segurança e
 * painel › Minha conta. O texto completo está em /privacidade#codigo. Mudou o prazo ou o motivo, mude aqui também.
 */
export const ERASED_BUYER_TEXT =
  "Se você já comprou pelo app, guardamos por 12 meses um código do seu e-mail, do seu WhatsApp e do usado nos pedidos, para evitar uso repetido de cupom. O código não mostra os dados.";
export const ERASED_STORE_TEXT =
  "Se a loja estiver suspensa ou recusada, guardamos também, por 12 meses, um código do CPF ou CNPJ, WhatsApp, telefone e e-mail, dela e seus, para evitar golpe.";

/** Campos do aceite para gravar em User/Store no momento em que a pessoa concorda */
export const termsAccepted = () => ({ termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION });
