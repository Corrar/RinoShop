/** O que identifica alguém num texto livre: e-mail, site, telefone, documento e CEP. Usado antes de mandar texto para a IA. Puro */
export const CONTACT: readonly RegExp[] = [
  /\S*@\S+/g,
  /\b(?:https?:|www\.)\S+/gi,
  // telefone, com ou sem DDD; CPF e CNPJ; CEP
  /(?:\+?55[\s.-]*)?\(?\b\d{2}\)?[\s.-]*9?[\s.-]*\d{4}[\s.-]*\d{4}\b/g,
  /\b9?[\s.-]?\d{4}[\s.-]?\d{4}\b/g,
  /\b\d{2,3}\.?\d{3}\.?\d{3}(?:\/?\d{4})?-?\d{2}\b/g,
  /\b\d{5}-?\d{3}\b/g,
  /\b(?:\d[\s.-]){7,}\d\b/g,
  /\b\d{8,}\b/g,
];
