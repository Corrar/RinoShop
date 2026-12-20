/**
 * Versão atual dos termos de uso e da política de privacidade. Ao mudar o texto de
 * /termos ou /privacidade, troque as duas constantes: os aceites novos passam a gravar
 * a versão nova e as páginas mostram a data certa.
 */
export const TERMS_VERSION = "2026-12-20";
export const TERMS_UPDATED = "20 de dezembro de 2026";

/** Campos do aceite para gravar em User/Store no momento em que a pessoa concorda */
export const termsAccepted = () => ({ termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION });
